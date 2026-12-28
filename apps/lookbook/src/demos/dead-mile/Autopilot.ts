import {AABB2, type Map2DSpatialHashGrid} from '@spearwolf/twopoint5d';
import {type Contact, touches} from './crash';
import type {Drive, Pedals} from './Drive';
import {highwayAt} from './highways';
import type {Solid} from './Wasteland';

/** metres it looks ahead, and from one look to the next */
const [SIGHT, STEP] = [64, 2.2];
/** the ways it weighs, in radians aside of the one it wants, the straightest first */
const WAYS = [0, 0.07, -0.07, 0.15, -0.15, 0.25, -0.25, 0.37, -0.37, 0.52, -0.52, 0.72, -0.72, 0.95, -0.95, 1.3, -1.3, 1.7, -1.7];
/** half the width it wants free */
const WIDTH = 1.75;

const contact: Contact = {nx: 0, nz: 0, depth: 0};
const ahead = new AABB2();
const turned = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Drives when nobody does: along the highway, around what stands on it, through every crate it meets. */
export class Autopilot {
  readonly #near: Solid[] = [];
  readonly #pedals: Pedals = {throttle: 1, steer: 0, handbrake: false, boost: false};
  #stuck = 0;
  #backing = 0;
  /** how often it got stuck of late: each time it backs out farther, and turns to the other side */
  #tries = 0;
  #along = -1;

  /** Takes the wheel: on along the highway, the way the car points now. */
  resume({yaw}: Drive): void {
    this.#along = Math.cos(yaw) >= 0 ? 1 : -1;
    this.#stuck = this.#backing = this.#tries = 0;
  }

  steer(drive: Drive, solids: Map2DSpatialHashGrid<Solid>, delta: number): Pedals {
    const pedals = this.#pedals;
    pedals.boost = pedals.handbrake = false;
    if (this.#backing > 0) {
      this.#backing -= delta;
      pedals.throttle = -1;
      return pedals;
    }
    const along = this.#along;
    solids.findWithin(ahead.set(drive.x - SIGHT, drive.z - SIGHT, 2 * SIGHT, 2 * SIGHT), this.#near);
    const wanted = this.#prize(drive, along) ?? Math.atan2(highwayAt(drive.x) + along * -2.4 - drive.x, along * 30);
    let [best, bestWorth, free] = [wanted, Number.NEGATIVE_INFINITY, SIGHT];
    for (const aside of WAYS) {
      const way = wanted + aside;
      const room = this.#roomAlong(drive, way);
      const worth = room - Math.abs(aside) * 26 - Math.abs(turned(way - drive.yaw)) * 6;
      if (worth <= bestWorth) continue;
      [best, bestWorth, free] = [way, worth, room];
    }
    const off = turned(best - drive.yaw);
    pedals.steer = Math.max(-1, Math.min(1, -off * 2.6));
    const pace = Math.max(8, Math.min(40, free * 0.72)) * (1 - Math.min(0.6, Math.abs(off)));
    pedals.throttle = drive.speed < pace ? 1 : drive.speed > pace + 6 ? -1 : 0.2;

    const slow = Math.abs(drive.speed) < 2.5;
    this.#stuck = slow ? this.#stuck + delta : 0;
    if (!slow) this.#tries = Math.max(0, this.#tries - delta * 0.12);
    if (this.#stuck > 0.7) {
      this.#stuck = 0;
      this.#tries++;
      this.#backing = 0.7 + 0.35 * Math.min(6, this.#tries);
      // backwards the wheels turn it the other way
      pedals.steer = Math.round(this.#tries) % 2 === 1 ? -Math.sign(pedals.steer || 1) : Math.sign(pedals.steer || 1);
    }
    return pedals;
  }

  /** The way to the nearest crate or can that is not far aside. */
  #prize({x, z, yaw}: Drive, along: number): number | undefined {
    let [way, nearest]: [number | undefined, number] = [undefined, 46];
    for (const {thing} of this.#near) {
      if (thing.kind !== 'crate' && thing.kind !== 'fuel') continue;
      const [dx, dz] = [thing.x - x, thing.z - z];
      const away = Math.hypot(dx, dz);
      if (away > nearest || dz * along < 9 || Math.abs(turned(Math.atan2(dx, dz) - yaw)) > 0.3) continue;
      nearest = away;
      way = Math.atan2(dx, dz);
    }
    return way;
  }

  /** How far the way is free, in metres. */
  #roomAlong({x, z}: Drive, way: number): number {
    const [sin, cos] = [Math.sin(way), Math.cos(way)];
    for (let far = 3; far < SIGHT; far += STEP) {
      for (const solid of this.#near) {
        const {kind} = solid.thing;
        if (kind === 'crate' || kind === 'fuel') continue;
        const [placeX, placeZ] = [x + sin * far, z + cos * far];
        // most of them lie nowhere near: half the side of the box is the farthest any corner reaches
        if (Math.hypot(solid.x - placeX, solid.z - placeZ) > solid.aabb.width / 2 + WIDTH) continue;
        if (touches(solid, placeX, placeZ, WIDTH, contact)) return far;
      }
    }
    return SIGHT;
  }
}
