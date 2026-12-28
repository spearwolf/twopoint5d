import {float, step, texture, uniform, vec2, vec3, vec4} from 'three/tsl';
import {
  DepthTexture,
  type Material,
  Matrix4,
  type Mesh,
  NearestFilter,
  OrthographicCamera,
  RenderTarget,
  Scene,
  UnsignedIntType,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {SUN} from './ages';
import type {N} from './TimeSweep';

const SIZE = 3072;
/** the middle of the part of the city that is seen from the water, and how much of it the sun looks at */
const MIDDLE = new Vector3(-6, 14, -44);
const HALF = [66, 78] as const;
const AWAY = 260;

/** the four texels beside the middle one, whose verdicts soften the edge */
const TAPS = [
  [-0.7, -0.3],
  [0.3, -0.7],
  [0.7, 0.3],
  [-0.3, 0.7],
];

/** What throws a shadow: a mesh, and the material that draws nothing but its outline. */
export interface Caster {
  readonly mesh: Mesh;
  readonly outline: Material;
}

/**
 * The city as the low sun sees it: how far each ray gets. The towers stand still, so it is drawn while time travels, once
 * after that, and never again; walls, water and wrecks all read the one picture.
 */
export class SunMap {
  readonly #camera = new OrthographicCamera(-HALF[0], HALF[0], HALF[1], -HALF[1], 1, AWAY * 2);
  readonly #target: RenderTarget;
  readonly #scene = new Scene();
  readonly #matrix = uniform(new Matrix4());
  #stale = true;

  constructor() {
    const depthTexture = new DepthTexture(SIZE, SIZE, UnsignedIntType);
    depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
    this.#target = new RenderTarget(SIZE, SIZE, {depthTexture, generateMipmaps: false});
    this.#camera.position.copy(MIDDLE).addScaledVector(SUN, AWAY);
    this.#camera.lookAt(MIDDLE);
    this.#camera.updateMatrixWorld();
  }

  /** The city has changed. */
  touch(): void {
    this.#stale = true;
  }

  update(renderer: WebGPURenderer, casters: readonly Caster[]): void {
    if (!this.#stale) return;
    this.#stale = false;
    const homes = casters.map(({mesh, outline}) => {
      const {parent, material} = mesh;
      mesh.material = outline;
      this.#scene.add(mesh);
      return {mesh, parent, material};
    });
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.#target);
    renderer.clear();
    renderer.render(this.#scene, this.#camera);
    renderer.setRenderTarget(before);
    // the draw has fitted the projection to the depth range of the backend
    this.#matrix.value.multiplyMatrices(this.#camera.projectionMatrix, this.#camera.matrixWorldInverse);
    for (const {mesh, parent, material} of homes) {
      mesh.material = material;
      parent?.add(mesh);
    }
  }

  /** 1 where the sun reaches a point of the world, 0 where something stands before it. */
  litAt(position: N): N {
    const seen: N = (this.#matrix as N).mul(vec4(position, 1)).xyz.toVar();
    const uv: N = vec2(seen.x.mul(0.5).add(0.5), seen.y.mul(-0.5).add(0.5)).toVar();
    // measured from the camera in both backends, whatever range their depth has
    const depth: N = this.#depthOf(position).sub(0.0016).toVar();
    const lit = TAPS.reduce(
      (sum: N, [x, y]) => sum.add(step(depth, texture(this.#target.depthTexture!, uv.add(vec2(x!, y!).div(SIZE / 1.5))).r)),
      float(0),
    ).mul(0.25);
    const off = vec3(uv.sub(0.5).abs().mul(2), 0);
    return lit.max(step(1, off.x)).max(step(1, off.y));
  }

  dispose(): void {
    this.#target.depthTexture?.dispose();
    this.#target.dispose();
  }

  /** How far a point lies between the near and the far plane, 0 to 1, as the depth buffer holds it. */
  #depthOf(position: N): N {
    const {position: eye, near, far} = this.#camera;
    return position
      .sub(vec3(eye.x, eye.y, eye.z))
      .dot(vec3(-SUN.x, -SUN.y, -SUN.z))
      .sub(near)
      .div(far - near);
  }
}
