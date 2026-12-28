import {Water, type WaterLook} from '@spearwolf/twopoint5d';
import {normalWorld, positionWorld, texture, uniform, uv, vec4} from 'three/tsl';
import {Group, Mesh, MeshBasicNodeMaterial, type PerspectiveCamera, type Scene, type Texture, Vector3} from 'three/webgpu';
import type {CityLight} from './CityLight';
import {ALWAYS, cell, Kit} from './Kit';
import {LIFT} from './plan';
import type {N, TimeSweep} from './TimeSweep';

/** how high it goes, over the water of the street */
const RISE = 13.5;
/** metres a second */
const PACE = 2.6;
/** the water that stands in the trough */
const DEPTH = 2;
const RIM = 0.75;

/**
 * A boat lift: a trough of steel that carries a boat and the water it floats in over the roofs. That water is a
 * `Water` of its own with an `area`, and its `level` goes up with the trough: two waters at two levels in one picture.
 */
export class Lift {
  readonly water: Water;
  /** Whether it is on its way up or stands there. */
  raised = false;
  /** How far it has risen, 0 to 1. */
  progress = 0;
  /** The level of its water, for the light on it. */
  readonly #level = uniform(0);
  readonly #trough = new Group();
  readonly #frame: Mesh;
  readonly #shell: Mesh;
  readonly #ground: Mesh;

  constructor(scene: Scene, look: Partial<WaterLook>, wall: readonly Texture[], sweep: TimeSweep, light: CityLight) {
    const {x0, x1, z0, z1} = LIFT;
    const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
    this.water = new Water({
      ...look,
      level: 0,
      area: {x, z, width: x1 - x0, depth: z1 - z0},
      depth: DEPTH,
      foam: 0,
      stirrers: 4,
      sunAt: (xz) => light.onWater(xz, this.#level),
      // the boat fills most of it, and it is in sight for the ride alone: a third of the pixels does for its mirror
      mirror: {scale: 0.33},
    });
    this.water.visible = false;
    scene.add(this.water);

    const none = {neonAt() {}, goneAt: () => -1};
    const steel = cell(10);
    const plain = cell(8);
    const trough = new Kit(none).piece(new Vector3(x, 0, z), ALWAYS, true);
    // measured from its own water: the floor, the two long walls; the ends are open to the street while it lies there
    trough.box(x0 - 0.3, -DEPTH - 0.4, z0, x1 + 0.3, -DEPTH, z1, cell(11));
    for (const [a, b] of [
      [x0 - 0.45, x0],
      [x1, x1 + 0.45],
    ] as const) {
      trough.box(a, -DEPTH, z0, b, RIM, z1, steel);
      trough.box(a - 0.1, RIM, z0 - 0.1, b + 0.1, RIM + 0.14, z1 + 0.1, plain);
      for (let along = z0 + 1; along < z1; along += 4)
        trough.box(a - 0.25, -DEPTH - 0.4, along, b + 0.25, RIM, along + 0.35, plain);
    }
    // the gates, low enough to look over
    const gates = new Kit(none).piece(new Vector3(x, 0, z), ALWAYS, true);
    for (const end of [z0, z1 - 0.25]) gates.box(x0, -DEPTH, end, x1, 0.22, end + 0.25, steel);
    const frame = new Kit(none).piece(new Vector3(x, 0, z), ALWAYS, true);
    for (const side of [x0 - 1.5, x1 + 0.6]) {
      for (const end of [z0 + 1, z1 - 2]) {
        frame.box(side, -4, end, side + 0.9, RISE + 5, end + 1, plain);
        for (let y = -2; y < RISE + 3; y += 3) {
          frame.rod(new Vector3(side + 0.45, y, end + 0.5), new Vector3(side + 0.45, y + 3, end + 0.5), 0.22, steel);
        }
      }
      frame.box(side + 0.1, RISE + 4.4, z0 + 1, side + 0.8, RISE + 5, z1 - 1, steel);
    }

    const material = new MeshBasicNodeMaterial();
    const ages: N = sweep.weights(positionWorld).toVar();
    const [neon, dead, solar] = wall.map((sheet) => (texture(sheet, uv()) as N).rgb) as [N, N, N];
    const paint = neon.mul(ages.x).add(dead.mul(ages.y)).add(solar.mul(ages.z));
    material.colorNode = vec4(light.shade({albedo: paint, normal: normalWorld, ages}), 1);
    (material as {emissiveNode?: N}).emissiveNode = light.seam();
    this.#shell = new Mesh(trough.build(), material);
    this.#ground = new Mesh(gates.build(), material);
    this.#frame = new Mesh(frame.build(), material);
    this.#trough.add(this.#shell, this.#ground);
    scene.add(this.#trough, this.#frame);
  }

  /** Sends it up, or down again. */
  toggle(): void {
    this.raised = !this.raised;
  }

  /** Whether a boat floats in the water of the lift rather than in that of the street. */
  get carries(): boolean {
    return this.progress > 0.002;
  }

  update(street: number, seconds: number): void {
    const way = (PACE / RISE) * seconds;
    this.progress = Math.min(1, Math.max(0, this.progress + (this.raised ? way : -way)));
    const t = this.progress;
    const level = street + RISE * t * t * (3 - 2 * t);
    this.#trough.position.y = level;
    // down in the street the water of the street stands in it
    this.water.visible = this.carries;
    this.#ground.visible = this.carries;
    this.water.level = this.#level.value = level + (this.carries ? 0.02 : 0);
  }

  /** Before the draw, once the camera stands. */
  draw(camera: PerspectiveCamera, seconds: number): void {
    if (this.carries) this.water.update(camera, seconds);
  }

  dispose(): void {
    this.water.dispose();
    this.#trough.removeFromParent();
    this.#frame.removeFromParent();
    for (const mesh of [this.#shell, this.#ground, this.#frame]) mesh.geometry.dispose();
    (this.#shell.material as MeshBasicNodeMaterial).dispose();
  }
}
