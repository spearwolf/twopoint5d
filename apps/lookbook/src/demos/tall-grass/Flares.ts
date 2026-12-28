import {color, positionWorld, smoothstep} from 'three/tsl';
import {CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, type Node} from 'three/webgpu';
import {FLARE, type Light, type N} from './light';
import {doorstep, STOPS} from './plan';

/** how high over the ground the scavenger nails them up, and how near one has to come for it */
const [HIGH, NEAR] = [1.75, 2.6];

/** The flares: one at the steps of every house the scavenger got to. They light the grass around them. */
export class Flares {
  readonly figure = new Group();
  readonly #light: Light;
  readonly #geometry = new CylinderGeometry(0.03, 0.03, 0.34, 7).translate(0, HIGH, 0);
  readonly #post = new CylinderGeometry(0.035, 0.045, HIGH + 0.3, 5).translate(0, HIGH / 2 - 0.25, 0);
  readonly #glow = new MeshBasicNodeMaterial() as MeshBasicNodeMaterial & {emissiveNode: Node | null};
  readonly #wood = new MeshBasicNodeMaterial();
  readonly #places: readonly {x: number; z: number; mesh: Mesh}[];
  readonly #age: number[] = STOPS.map(() => -1);

  constructor(light: Light) {
    this.#light = light;
    this.#glow.colorNode = color('#ffd0d8');
    this.#glow.emissiveNode = color(FLARE).mul(7);
    const at: N = positionWorld;
    this.#wood.colorNode = light.finish(color('#2a1c18').mul(smoothstep(-0.2, 0.4, at.y.mul(9).sin()).mul(0.5).add(0.6)), at);
    this.#places = STOPS.map((house, i) => {
      const {x, z} = doorstep(house, 5.9);
      const mesh = new Mesh(this.#geometry, this.#glow);
      const post = new Mesh(this.#post, this.#wood);
      for (const part of [mesh, post])
        part.position.set(x + 0.9 * Math.cos(house.yaw), house.floor, z - 0.9 * Math.sin(house.yaw));
      this.figure.add(mesh, post);
      mesh.visible = false;
      light.flares[i]!.set(mesh.position.x, house.floor + HIGH + 0.2, mesh.position.z, 0);
      return {x, z, mesh};
    });
  }

  /** how many burn */
  get lit(): number {
    return this.#age.filter((age) => age >= 0).length;
  }

  /** Lights the one whose steps somebody stands at. Answers its number, or −1. */
  reach(x: number, z: number): number {
    const i = this.#places.findIndex((place, k) => this.#age[k]! < 0 && Math.hypot(place.x - x, place.z - z) < NEAR);
    if (i >= 0) this.light(i);
    return i;
  }

  light(i: number): void {
    this.#age[i] = 0;
    this.#places[i]!.mesh.visible = true;
  }

  /** `calm` leaves out the flicker. */
  update(seconds: number, time: number, calm: boolean): void {
    this.#age.forEach((age, i) => {
      const lit = age >= 0;
      if (lit) this.#age[i] = age + seconds;
      const flicker = calm ? 0.9 : 0.86 + 0.09 * Math.sin(time * 23 + i * 5) + 0.08 * Math.sin(time * 37.7 + i);
      this.#light.flares[i]!.w = lit ? Math.min(1, age * 2.5) * flicker : 0;
    });
  }

  dispose(): void {
    for (const part of [this.#geometry, this.#post, this.#glow, this.#wood]) part.dispose();
  }
}
