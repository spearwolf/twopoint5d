import {color, float, fract, positionLocal, sin, smoothstep, uniform, uv, vec4} from 'three/tsl';
import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  RingGeometry,
  Vector3,
} from 'three/webgpu';
import {MAGENTA, type N} from './daylight';
import type {GroundBelow} from './Flight';
import {at, gorge} from './gorge';

const HEIGHT = 520;
/** how near the glider has to pass the light, and how low, in metres */
const NEAR = 20;
const LOW = 60;

/** The next delivery: a column of light on the ground. Fly through it low, and the next one stands up down the gorge. */
export class Deliveries {
  readonly root = new Group();
  readonly target = new Vector3();
  count = 0;
  /** the visitor set the light: nobody moves it before it is reached */
  chosen = false;
  readonly #column: Mesh<CylinderGeometry, MeshBasicNodeMaterial>;
  readonly #ring: Mesh<RingGeometry, MeshBasicNodeMaterial>;
  readonly #grown = uniform(0);

  constructor(time: N) {
    const light = {transparent: true, depthWrite: false, side: DoubleSide, fog: false, blending: AdditiveBlending} as const;
    const column = new MeshBasicNodeMaterial(light);
    const up: N = (positionLocal as N).y.div(HEIGHT);
    const rising = smoothstep(0.42, 0.5, fract((positionLocal as N).y.div(26).sub(time.mul(1.5)))).mul(0.35);
    const flutes = sin((uv() as N).x.mul(Math.PI * 24).add(time.mul(2)))
      .mul(0.12)
      .add(0.88);
    const fade = smoothstep(this.#grown, this.#grown.mul(0.1), up).mul(smoothstep(0, 0.006, up).mul(0.5).add(0.5));
    column.colorNode = vec4((color(MAGENTA) as N).mul(1.5), fade.mul(flutes).mul(rising.add(0.55)));
    this.#column = new Mesh(new CylinderGeometry(3.2, 3.2, HEIGHT, 24, 1, true).translate(0, HEIGHT / 2, 0), column);
    const ring = new MeshBasicNodeMaterial({...light, depthTest: false});
    const around: N = (uv() as N).sub(0.5).length().mul(2);
    ring.colorNode = vec4(
      (color(MAGENTA) as N).mul(1.6),
      smoothstep(0.1, 0, fract(around.mul(3).sub(time)).sub(0.12)).mul(float(1).sub(around)),
    );
    this.#ring = new Mesh(new RingGeometry(0.1, NEAR, 48).rotateX(-Math.PI / 2), ring);
    this.root.add(this.#column, this.#ring);
    this.root.renderOrder = 5;
  }

  /** Stands the light up at a place on the ground. */
  place(x: number, z: number, ground: GroundBelow, chosen = false): void {
    this.target.set(x, ground.height(x, z), z);
    this.root.position.copy(this.target);
    this.#grown.value = 0;
    this.chosen = chosen;
  }

  /** The next one: down the gorge from a place, on one of its slopes; `wide` is a factor on how far beside the river. */
  next(x: number, z: number, yaw: number, ground: GroundBelow, wide: number): void {
    gorge(x, z);
    const down = at.x * Math.sin(yaw) + at.z * Math.cos(yaw) < 0 ? -1 : 1;
    let [px, pz] = [x, z];
    for (let i = 0; i < 18; i++) {
      const off = gorge(px, pz);
      px += at.x * down * 55 - off * at.z * 0.3;
      pz += at.z * down * 55 + off * at.x * 0.3;
    }
    const beside = [130, -120, 60, -170, 210][this.count % 5]! * wide;
    gorge(px, pz);
    this.place(px + at.z * beside, pz - at.x * beside, ground);
  }

  /** Whether the glider flew through the light in this frame. */
  update(seconds: number, x: number, y: number, z: number, ground: GroundBelow): boolean {
    this.#grown.value += (1 - this.#grown.value) * (1 - Math.exp(-seconds * 3));
    // the land under it may have come nearer and finer
    this.target.y = ground.height(this.target.x, this.target.z);
    this.root.position.y = this.target.y;
    if (Math.hypot(x - this.target.x, z - this.target.z) > NEAR || y - this.target.y > LOW) return false;
    this.count++;
    return true;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const mesh of [this.#column, this.#ring]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
