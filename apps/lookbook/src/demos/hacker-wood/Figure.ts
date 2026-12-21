import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {
  add,
  div,
  dot,
  floor,
  fract,
  hash,
  length,
  max,
  mix,
  mul,
  normalWorld,
  positionWorld,
  step,
  sub,
  uniform,
  uv,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import {type Camera, Mesh, MeshBasicNodeMaterial, type Node, type Object3D, Vector3} from 'three/webgpu';
import {followYaw, headYaw, LIFT, liftAt} from './figurePose';
import {hackerShade, MOON} from './hackerShade';
import {NeonWash} from './NeonWash';

/** the parts of the figure that are lit, every one but the screen (`## hacker-wood` in `assets-src/README.md`) */
const LIT_PARTS = ['figure_body', 'figure_head', 'figure_hand_l', 'figure_hand_r', 'laptop'] as const;

/** the head pitches this far down to the laptop while the figure types, in radians (three's +x turns the face down) */
const TYPING_PITCH = 0.45;
/** the hands bob this far up from the keys, alternately, this often, while the figure types */
const BOB = {height: 0.015, hertz: 7} as const;
/** the burst leaves the dark of the hood this far in front of the head's origin, in metres */
const HOOD_DEPTH = 0.15;
/** the screen's magenta on what faces it: its strength and the distance at which it is half, in metres */
const SCREEN_LIGHT = {strength: 1.2, radius: 0.35} as const;
/** the scrolling bars of the screen: rows over its height, rows a second, and the glow as a multiple of the colour */
const BARS = {rows: 11, speed: 1.4, glow: 1.6} as const;

/**
 * The hooded figure on its laptop in the clearing, the `figure` node of `hacker-wood.glb`: its body swivels
 * after the camera with a lag of 2.5 s, its head turns towards it within ±1.1 rad of the body and pitches
 * down to the laptop while it types, its hands bob on the keys; a call lifts the head to the camera, fires
 * from the dark of the hood at {@link LIFT}`.fireAt` and lowers it again. Its parts are lit by `hackerShade`
 * and by the screen's magenta on what faces it; the screen scrolls magenta bars and glows under the bloom.
 */
export class Figure {
  /** the screen's world position, kept up to date by {@link update}; a node reading it follows the figure's turn */
  readonly lamp = new Vector3();

  readonly #node: Object3D;
  readonly #head: Object3D;
  readonly #hands: readonly [Object3D, Object3D];
  readonly #handsAt: readonly [number, number];
  readonly #screen: Object3D;
  readonly #lit: MeshBasicNodeMaterial;
  readonly #glow: MeshBasicNodeMaterial;
  readonly #time = uniform(0);
  readonly #headAt = new Vector3();
  readonly #origin = new Vector3();
  #bodyYaw = Number.NaN;
  #callStart = Number.NaN;
  #fired = false;

  /**
   * Takes the `figure` node of `gltf` over into `scene`, the materials of its parts replaced by its own.
   *
   * @throws an `Error` for a node or part the file lacks
   */
  constructor(gltf: GLTF, scene: Object3D) {
    const node = gltf.scene.getObjectByName('figure');
    if (node === undefined) throw new Error('hacker-wood.glb has no node named figure');
    const part = (name: string): Mesh => {
      const found = node.getObjectByName(name);
      if (!(found instanceof Mesh)) throw new Error(`hacker-wood.glb has no figure part named ${name}`);
      return found;
    };
    const parts = LIT_PARTS.map(part);
    const screen = part('laptop_screen');

    const [r, g, b] = NeonWash.uniforms!['neonColor'] as readonly number[];
    const neon = vec3(r!, g!, b!);

    // lit as the trees, and the screen's magenta on what faces it, per fragment: a plain mesh has no impostor
    // whose light it has to match
    this.#lit = new MeshBasicNodeMaterial();
    const albedo = vertexColor().rgb as unknown as Node<'vec3'>;
    const toScreen = sub(uniform(this.lamp), positionWorld);
    const d = length(toScreen);
    const facing = max(dot(normalWorld, div(toScreen, d)), 0);
    const near = div(d, SCREEN_LIGHT.radius);
    const screenLight = mul(neon, mul(facing, div(SCREEN_LIGHT.strength, add(1, mul(near, near)))));
    const moonLit = hackerShade(albedo, normalWorld as unknown as Node<'vec3'>, vec3(MOON.x, MOON.y, MOON.z));
    this.#lit.colorNode = vec4(add(moonLit, mul(albedo, screenLight)), 1);

    // rows of bars of code scrolling up the screen; uv v runs down from its top edge
    // three reads the emissiveNode of every node material; @types/three declares it on the lit ones only
    const glow = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};
    const y = add(mul(uv().y, BARS.rows), mul(this.#time, BARS.speed));
    const row = floor(y);
    const inRow = fract(y);
    const u = div(sub(uv().x, 0.07), 0.86);
    const indent = div(floor(mul(hash(row), 4)), 10);
    const end = add(indent, add(0.15, mul(hash(add(row, 17.3)), 0.6)));
    const bar = mul(
      mul(step(0.3, inRow), step(inRow, 0.72)),
      mul(mul(step(indent, u), step(u, end)), step(0.18, hash(add(row, 41.9)))),
    );
    const screenColor = mix(vec3(0.08, 0.0, 0.06), mul(neon, 1.1), bar);
    glow.colorNode = vec4(screenColor, 1);
    glow.emissiveNode = mul(screenColor, BARS.glow);
    this.#glow = glow;

    for (const mesh of parts) mesh.material = this.#lit;
    screen.material = glow;

    const handL = part('figure_hand_l');
    const handR = part('figure_hand_r');
    this.#node = node;
    this.#head = part('figure_head');
    this.#head.rotation.order = 'YXZ';
    this.#hands = [handL, handR];
    this.#handsAt = [handL.position.y, handR.position.y];
    this.#screen = screen;
    scene.add(node);
    node.updateMatrixWorld(true);
    screen.getWorldPosition(this.lamp);
  }

  /** whether a call runs */
  get lifting(): boolean {
    return !Number.isNaN(this.#callStart);
  }

  /** Starts a call at `now` (seconds, the clock of {@link update}) and answers `true`; `false` while one runs. */
  call(now: number): boolean {
    if (this.lifting) return false;
    this.#callStart = now;
    this.#fired = false;
    return true;
  }

  /**
   * Poses the figure for `camera` at `now`, `deltaTime` seconds after the last frame; before every frame.
   * Calls `onFire` once per call, at {@link LIFT}`.fireAt` — or in the first frame past it — with the place
   * in the dark of the hood the burst leaves from, a vector of the figure's: copy it to keep it.
   */
  update(now: number, deltaTime: number, camera: Camera, onFire: (origin: Vector3, now: number) => void): void {
    const node = this.#node;
    const dx = camera.position.x - node.position.x;
    const dz = camera.position.z - node.position.z;
    // the yaw that faces the camera: the figure faces +z at yaw 0
    const towards = Math.atan2(dx, dz);
    this.#bodyYaw = Number.isNaN(this.#bodyYaw) ? towards : followYaw(this.#bodyYaw, towards, deltaTime);
    node.rotation.y = this.#bodyYaw;

    const seconds = now - this.#callStart;
    const lift = this.lifting ? liftAt(seconds) : 0;
    const head = this.#head;
    head.getWorldPosition(this.#headAt);
    const up = Math.atan2(camera.position.y - this.#headAt.y, Math.hypot(dx, dz));
    head.rotation.set(TYPING_PITCH + (-up - TYPING_PITCH) * lift, headYaw(this.#bodyYaw, towards) - this.#bodyYaw, 0);

    const typing = 1 - lift;
    for (let k = 0; k < 2; k++) {
      const bob = 0.5 + 0.5 * Math.sin(2 * Math.PI * BOB.hertz * now + k * Math.PI);
      this.#hands[k]!.position.y = this.#handsAt[k]! + typing * BOB.height * bob;
    }

    this.#time.value = now;
    node.updateMatrixWorld(true);
    this.#screen.getWorldPosition(this.lamp);

    if (!this.lifting) return;
    if (!this.#fired && seconds >= LIFT.fireAt) {
      this.#fired = true;
      onFire(head.localToWorld(this.#origin.set(0, 0, HOOD_DEPTH)), now);
    }
    if (seconds >= LIFT.downAt + LIFT.down) this.#callStart = Number.NaN;
  }

  /** Takes the figure out of its scene and releases its own materials; the gltf's geometries and materials stay the page's. */
  dispose(): void {
    this.#node.removeFromParent();
    this.#lit.dispose();
    this.#glow.dispose();
  }
}
