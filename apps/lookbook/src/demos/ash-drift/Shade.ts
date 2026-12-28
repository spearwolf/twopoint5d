import {dot, float, max, positionWorld, smoothstep, texture, uniform, vec2, vec4} from 'three/tsl';
import {
  Color,
  DoubleSide,
  HalfFloatType,
  NearestFilter,
  NodeMaterial,
  type Object3D,
  OrthographicCamera,
  RenderTarget,
  type Scene,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import type {N} from './light';

/** where the shadows fall from: the way of the glow, a little higher, or they would be as long as a street */
const FROM = new Vector3(-0.4, 0.95, -0.85).normalize();
/** half the side of the square around the bike that is seen from there, in metres */
const HALF = 17;
const TEXELS = 2048;
const LAYER = 6;
/** below every height along the light a figure can have */
const NOTHING = -100;

/** The shadows of the bike, its rider and the hunters: they are seen from the light, each texel holding how far up they are. */
export class Shade {
  readonly #target = new RenderTarget(TEXELS, TEXELS, {type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter});
  readonly #camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 120);
  readonly #material = new NodeMaterial();
  readonly #middle = uniform(new Vector3());
  readonly #right = uniform(new Vector3().crossVectors(new Vector3(0, 1, 0), FROM).normalize());
  readonly #up = uniform(new Vector3().crossVectors(FROM, this.#right.value).normalize());
  readonly #clear = new Color();
  readonly #nothing = new Color(NOTHING, 0, 0);

  constructor() {
    this.#camera.layers.set(LAYER);
    this.#material.side = DoubleSide;
    this.#material.fragmentNode = vec4(dot(positionWorld.sub(this.#middle), uniform(FROM)), 0, 0, 1);
  }

  /** Has every mesh of `figure` throw a shadow. */
  add(figure: Object3D): void {
    figure.traverse((object) => object.layers.enable(LAYER));
  }

  /** How much shadow lies on a point of the world, 0 to 1. */
  at = (position: N): N => {
    const from: N = position.sub(this.#middle);
    const own: N = dot(from, uniform(FROM));
    const uv: N = vec2(dot(from, this.#right), dot(from, this.#up).negate())
      .div(HALF * 2)
      .add(0.5);
    const tap = (x: number, y: number): N =>
      smoothstep(0.04, 0.09, (texture(this.#target.texture, uv.add(vec2(x, y).div(TEXELS))).level(float(0)) as N).r.sub(own));
    const soft: N = tap(-0.7, -0.3).add(tap(0.3, -0.7)).add(tap(0.7, 0.3)).add(tap(-0.3, 0.7)).mul(0.25);
    return soft.mul(smoothstep(0.5, 0.45, max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs())));
  };

  /** Draws the figures around `(x, z)`, once they are posed and before the scene is drawn. */
  render(renderer: WebGPURenderer, scene: Scene, x: number, z: number): void {
    const middle = this.#middle.value.set(x, 0, z);
    this.#camera.position.copy(middle).addScaledVector(FROM, 60);
    this.#camera.lookAt(middle);
    this.#camera.updateMatrixWorld();
    const target = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.#clear as never);
    const {overrideMaterial} = scene;
    scene.overrideMaterial = this.#material;
    renderer.setRenderTarget(this.#target);
    renderer.setClearColor(this.#nothing, 1);
    renderer.clear();
    renderer.render(scene, this.#camera);
    scene.overrideMaterial = overrideMaterial;
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.#clear, alpha);
  }

  dispose(): void {
    this.#target.dispose();
    this.#material.dispose();
  }
}
