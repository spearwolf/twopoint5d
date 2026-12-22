import {add, fog, mul, normalize, positionLocal, smoothstep, texture, uniform, vec4} from 'three/tsl';
import {
  AdditiveBlending,
  BackSide,
  Mesh,
  MeshBasicNodeMaterial,
  type Node,
  PlaneGeometry,
  type Scene,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  type Vector3,
} from 'three/webgpu';
import {MOON_DISC, mistAt, skyAt} from './nightLight';

/** the radius of the dome around the camera, and the disc's distance and width: about 15° across */
const DOME = 300;
const DISC = {distance: 280, width: 74} as const;

type FogScene = Scene & {fogNode: Node | null};

/** The night over the wood: a dome of the sky's colours, the painted moon on it, and the mist, which is the sky's own colour. */
export class Sky {
  readonly #scene: Scene;
  readonly #time = uniform(0);
  readonly #dome: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  readonly #disc: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;

  /** `moon` is `moon.webp`; it stays the caller's. */
  constructor(scene: Scene, {moon}: {moon: Texture}) {
    this.#scene = scene;
    const dome = new MeshBasicNodeMaterial({side: BackSide, depthWrite: false, fog: false});
    dome.colorNode = vec4(skyAt(normalize(positionLocal) as unknown as Node<'vec3'>), 1);
    this.#dome = new Mesh(new SphereGeometry(DOME, 48, 24), dome);
    this.#dome.renderOrder = -2;

    moon.colorSpace = SRGBColorSpace;
    const disc = new MeshBasicNodeMaterial({transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false});
    const texel = texture(moon);
    // the mist along the horizon swallows the foot of the disc
    const height = add(positionLocal.y, DISC.width / 2).div(DISC.width);
    disc.colorNode = vec4(mul(texel.rgb, smoothstep(-0.2, 0.7, height)), mul(texel.a, 0.9));
    this.#disc = new Mesh(new PlaneGeometry(DISC.width, DISC.width), disc);
    this.#disc.renderOrder = -1;
    scene.add(this.#dome, this.#disc);

    const mist = mistAt(this.#time as unknown as Node<'float'>);
    // three's typings know no fogNode on a scene, which the WebGPU renderer draws with
    (scene as FogScene).fogNode = fog(mist.color, mist.factor);
  }

  /** Keeps the sky around the camera at `eye` and drifts the mist; `now` in seconds. */
  update(now: number, eye: Readonly<Vector3>): void {
    this.#time.value = now;
    this.#dome.position.copy(eye);
    this.#disc.position.copy(MOON_DISC).multiplyScalar(DISC.distance).add(eye);
    this.#disc.lookAt(eye);
  }

  /** Releases the dome and the disc and takes the mist out of the scene; the moon's texture stays the caller's. */
  dispose(): void {
    (this.#scene as FogScene).fogNode = null;
    for (const mesh of [this.#dome, this.#disc]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
