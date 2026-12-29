import {color} from 'three/tsl';
import {CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, type Node} from 'three/webgpu';
import {FLARE, type Light} from './light';
import {doorstep, type House, houseNear} from './plan';

/** how high over the ground the scavenger nails them up, and how near one has to come for it */
export const HIGH = 1.75;
const NEAR = 2.6;
/** as many are drawn, the nearest ones; from the next one on they are more than ten lots away */
const DRAWN = 24;

interface Lit {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** the seconds it burns */
  age: number;
  away: number;
}

/** Where the post for the flare of a house stands. */
export const flareOf = (house: House): {x: number; y: number; z: number} => {
  const {x, z} = doorstep(house, 5.9);
  return {x: x + 0.9 * Math.cos(house.yaw), y: house.floor, z: z - 0.9 * Math.sin(house.yaw)};
};

/** The flares: one at the steps of every house the scavenger got to. The nearest light the grass around them. */
export class Flares {
  readonly figure = new Group();
  readonly #light: Light;
  readonly #geometry = new CylinderGeometry(0.03, 0.03, 0.34, 7).translate(0, HIGH, 0);
  readonly #glow = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};
  readonly #meshes: readonly Mesh[];
  /** by the `id` of the house: the houses come and go, what was done to them stays */
  readonly #houses = new Set<string>();
  readonly #lit: Lit[] = [];

  constructor(light: Light) {
    this.#light = light;
    this.#glow.colorNode = color('#ffd0d8');
    this.#glow.emissiveNode = color(FLARE).mul(7);
    this.#meshes = Array.from({length: DRAWN}, () => new Mesh(this.#geometry, this.#glow));
    for (const mesh of this.#meshes) mesh.visible = false;
    this.figure.add(...this.#meshes);
  }

  /** how many burn */
  get lit(): number {
    return this.#houses.size;
  }

  /** Lights the one of the house whose steps somebody stands at, unless it burns. */
  reach(x: number, z: number): void {
    const house = houseNear(x, z);
    const step = doorstep(house, 5.9);
    if (this.#houses.has(house.id) || Math.hypot(step.x - x, step.z - z) > NEAR) return;
    this.#houses.add(house.id);
    this.#lit.push({...flareOf(house), age: 0, away: 0});
  }

  /** `x` and `z` is where the scavenger is; `calm` leaves out the flicker. */
  update(x: number, z: number, seconds: number, time: number, calm: boolean): void {
    for (const flare of this.#lit) {
      flare.age += seconds;
      flare.away = Math.hypot(flare.x - x, flare.z - z);
    }
    this.#lit.sort((a, b) => a.away - b.away);
    this.#meshes.forEach((mesh, i) => {
      const flare = this.#lit[i];
      mesh.visible = flare !== undefined;
      if (flare) mesh.position.set(flare.x, flare.y, flare.z);
    });
    this.#light.flares.forEach((light, i) => {
      const flare = this.#lit[i];
      if (!flare) return;
      const flicker = calm ? 0.9 : 0.86 + 0.09 * Math.sin(time * 23 + flare.z) + 0.08 * Math.sin(time * 37.7 + flare.z);
      light.set(flare.x, flare.y + HIGH + 0.2, flare.z, Math.min(1, flare.age * 2.5) * flicker);
    });
  }

  dispose(): void {
    this.#geometry.dispose();
    this.#glow.dispose();
  }
}
