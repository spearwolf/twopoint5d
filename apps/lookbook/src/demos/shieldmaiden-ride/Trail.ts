import {
  attribute,
  float,
  max,
  mix,
  positionGeometry,
  smoothstep,
  uniform,
  vec2,
  vec4,
  texture,
  length,
  normalize,
} from 'three/tsl';
import {
  AddEquation,
  Color,
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NodeMaterial,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  Vector2,
  type WebGPURenderer,
} from 'three/webgpu';
import type {Atmosphere, N} from './atmosphere';

/** the side of the square around the rider whose tracks are kept, in metres */
const TRAIL_SIZE = 110;
const TRAIL_TEXELS = 2048;
/** how many prints lie in the grass at a time; the oldest makes room */
const PRINTS = 1600;
/** the first places of the ring belong to what presses the grass down right now */
const PRESSERS = 24;

/** What a print does to the meadow. */
export interface Print {
  x: number;
  z: number;
  /** the way it points, in radians about the up axis */
  yaw: number;
  /** half its width, in metres */
  radius: number;
  /** how far the grass around leans away from it, 0 to 1 */
  push: number;
  /** how much of the grass it treads down, 0 to 1 */
  crush: number;
  /** how deep it goes into the soil: a hoof print, 0 none to 1 */
  soil: number;
  /** the seconds until the grass stands again */
  life: number;
}

/**
 * The tracks in the grass, drawn from straight above into a map around the rider: which way the blades are
 * pushed (red, green), how much they are trodden down (blue) and the prints in the soil (alpha). Every
 * print is one square of a ring that fades with its age, so nothing is read back and nothing piles up.
 */
export class Trail {
  readonly #target = new RenderTarget(TRAIL_TEXELS, TRAIL_TEXELS, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  readonly #scene = new Scene();
  readonly #camera = new OrthographicCamera(-TRAIL_SIZE / 2, TRAIL_SIZE / 2, TRAIL_SIZE / 2, -TRAIL_SIZE / 2, 0.1, 10);
  readonly #center = uniform(new Vector2());
  readonly #time: Atmosphere['time'];
  readonly #geometry = new InstancedBufferGeometry();
  readonly #material = new NodeMaterial();
  readonly #place = new InstancedBufferAttribute(new Float32Array(PRINTS * 4), 4);
  readonly #effect = new InstancedBufferAttribute(new Float32Array(PRINTS * 4), 4);
  readonly #age = new InstancedBufferAttribute(new Float32Array(PRINTS * 2), 2);
  readonly #clear = new Color();
  #next = PRESSERS;

  constructor({time}: Atmosphere) {
    this.#time = time;
    const quad = new PlaneGeometry(2, 2);
    this.#geometry.index = quad.index;
    this.#geometry.setAttribute('position', quad.getAttribute('position'));
    this.#geometry.setAttribute('printPlace', this.#place);
    this.#geometry.setAttribute('printEffect', this.#effect);
    this.#geometry.setAttribute('printAge', this.#age);
    this.#geometry.instanceCount = PRINTS;

    const place: N = attribute('printPlace', 'vec4');
    const effect: N = attribute('printEffect', 'vec4');
    const age: N = attribute('printAge', 'vec2');
    const corner: N = positionGeometry.xy;
    const cos = place.z.cos();
    const sin = place.z.sin();
    // the push reaches three times as far as the print itself
    const reach = place.w.mul(3);
    // x across the print, y ahead of it, as a figure of this yaw faces +z
    const turned: N = vec2(corner.x.mul(cos).add(corner.y.mul(sin)), corner.y.mul(cos).sub(corner.x.mul(sin)));
    const at: N = place.xy.add(turned.mul(reach)).sub(this.#center);
    // north up: +z of the world runs down the picture, as a texture's v does
    this.#material.vertexNode = vec4(at.x.div(TRAIL_SIZE / 2), at.y.div(TRAIL_SIZE / 2).negate(), 0.5, 1);

    const p = corner.toVarying();
    const lasting: N = (float(1).sub(smoothstep(age.y.mul(0.35), age.y, (time as N).sub(age.x))) as N).toVarying();
    const share = effect.toVarying();
    const out: N = length(p);
    const away: N = normalize(turned.toVarying().add(vec2(1e-5, 0)));
    const push: N = smoothstep(1, 0.15, out).mul(share.x).mul(lasting);
    const inner = out.mul(3);
    const crush: N = smoothstep(1.35, 0.55, inner).mul(share.y).mul(lasting);
    // the hoof: a horseshoe, open at its heel
    const hoof = p.mul(3);
    const shoe = smoothstep(1, 0.86, inner).mul(max(smoothstep(0.42, 0.56, inner), 0.45));
    const heel = smoothstep(-0.9, -0.45, hoof.y);
    const soil: N = shoe
      .mul(mix(0.25, 1, heel))
      .mul(share.z)
      .mul(lasting);
    this.#material.fragmentNode = vec4(away.x.mul(push), away.y.mul(push), crush, soil);
    this.#material.blending = CustomBlending;
    this.#material.blendEquation = AddEquation;
    this.#material.blendSrc = this.#material.blendDst = OneFactor;
    this.#material.blendSrcAlpha = this.#material.blendDstAlpha = OneFactor;
    this.#material.depthTest = this.#material.depthWrite = false;
    this.#material.side = DoubleSide;
    this.#material.transparent = true;

    const prints = new Mesh(this.#geometry, this.#material);
    prints.frustumCulled = false;
    this.#scene.add(prints);
  }

  /** What the tracks do at a place of the ground: push x, push z, crush, soil. */
  at = (xz: N): N => {
    const uv = xz.sub(this.#center).div(TRAIL_SIZE).add(0.5);
    const inside = smoothstep(0.5, 0.47, max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs()));
    return texture(this.#target.texture, uv).level(float(0)).mul(inside);
  };

  /** Leaves a print that fades over its life. */
  leave(print: Print): void {
    this.#write(this.#next, print, this.#time.value);
    this.#next = this.#next + 1 < PRINTS ? this.#next + 1 : PRESSERS;
  }

  /** What stands in the grass at this moment, `slot` 0 to 23: a leg, an arrow's shock. It lasts until it is written again. */
  press(slot: number, print: Print): void {
    this.#write(slot, print, this.#time.value);
  }

  #write(i: number, {x, z, yaw, radius, push, crush, soil, life}: Print, born: number): void {
    this.#place.setXYZW(i, x, z, yaw, radius);
    this.#effect.setXYZW(i, push, crush, soil, 0);
    this.#age.setXY(i, born, life);
    for (const part of [this.#place, this.#effect, this.#age]) part.needsUpdate = true;
  }

  /** Draws the map around `(x, z)`. Called before every frame. */
  render(renderer: WebGPURenderer, x: number, z: number): void {
    // on the grid of the texels, or the tracks would swim
    const texel = TRAIL_SIZE / TRAIL_TEXELS;
    this.#center.value.set(Math.round(x / texel) * texel, Math.round(z / texel) * texel);
    const target = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.#clear as never);
    renderer.setRenderTarget(this.#target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.#clear, alpha);
  }

  dispose(): void {
    this.#target.dispose();
    this.#geometry.dispose();
    this.#material.dispose();
  }
}
