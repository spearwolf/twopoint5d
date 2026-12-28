import {CatmullRomCurve3, Vector3} from 'three/webgpu';
import {type Course, headway, TOP_SPEED, type Wish} from './drive';
import {LAP} from './plan';

/** how many places of the lap are looked through for the nearest one */
const PLACES = 400;

/** Steers along the lap: it looks some metres ahead on it and turns the bow there. */
export class Autopilot {
  readonly #places: Vector3[];

  constructor() {
    const lap = new CatmullRomCurve3(
      LAP.map(([x, z]) => new Vector3(x, 0, z)),
      true,
      'centripetal',
    );
    this.#places = lap.getSpacedPoints(PLACES);
  }

  /** What it does at a place; `calm` is the share of the full speed it goes at. */
  steer(course: Course, calm: number): Wish {
    const {x, z, yaw} = course;
    let nearest = 0;
    let least = Number.POSITIVE_INFINITY;
    this.#places.forEach((place, i) => {
      const away = (place.x - x) ** 2 + (place.z - z) ** 2;
      if (away < least) {
        least = away;
        nearest = i;
      }
    });
    const speed = headway(course);
    const goal = this.#places[(nearest + Math.round(5 + Math.max(0, speed) * 0.55)) % PLACES]!;
    const bearing = Math.atan2(-(goal.x - x), -(goal.z - z));
    const off = Math.atan2(Math.sin(bearing - yaw), Math.cos(bearing - yaw));
    // slower into a bend
    const gas = calm * Math.max(0.35, 1 - Math.abs(off) * 0.9);
    return {gas: speed > gas * TOP_SPEED ? 0 : gas, turn: Math.max(-1, Math.min(1, -off * 2.2))};
  }
}
