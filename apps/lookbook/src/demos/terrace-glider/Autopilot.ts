import type {Flight, GroundBelow, Stick} from './Flight';
import {at, gorge} from './gorge';

/**
 * The line the glider flies by itself, as metres beside the river and seconds: along the fields, across the water low
 * over it, up to a ridge and down again on the other side.
 */
const LINE = [
  [95, 9],
  [150, 8],
  [12, 7],
  [-110, 9],
  [-230, 8],
  [-70, 7],
  [0, 8],
  [180, 9],
  [330, 9],
] as const;
/** the climb, in radians, from which on it looks for a way round */
const STEEP = 0.35;
const clamp = (value: number): number => Math.min(1, Math.max(-1, value));

/** Flies the glider along the gorges when nobody does: it asks the land for its height ahead, as the pilot's eyes would. */
export class Autopilot {
  readonly stick: Stick = {roll: 0, pitch: 0, boost: false};
  /** the metres it keeps between itself and the ground */
  close = 2;
  /** a factor on how far beside the river the line runs */
  wide = 1;
  #part = 0;
  #since = 0;

  /** how far beside the river it wants to be, for a flight that starts anew */
  start(part = 0): void {
    this.#part = part % LINE.length;
    this.#since = 0;
  }

  /** `swerve` is what stands in the way: below 0 the way out is to the left. */
  steer(seconds: number, flight: Flight, ground: GroundBelow, goal?: {x: number; z: number}, swerve = 0): Stick {
    this.#since += seconds;
    if (this.#since > LINE[this.#part]![1]) this.start(this.#part + 1);
    const {x, z, yaw, speed, stick} = {...flight, stick: this.stick};

    // along the river, and as far to its side as the line says
    const ahead = 55;
    const off = gorge(x + Math.sin(yaw) * ahead, z + Math.cos(yaw) * ahead);
    const down = at.x * Math.sin(yaw) + at.z * Math.cos(yaw) < 0 ? -1 : 1;
    const beside = Math.min(1.1, Math.max(-1.1, (LINE[this.#part]![0] * this.wide - off) / 110));
    let wantX = at.x * down + at.z * beside;
    let wantZ = at.z * down - at.x * beside;
    // a delivery ahead is worth a detour
    if (goal) {
      const [toX, toZ] = [goal.x - x, goal.z - z];
      const away = Math.hypot(toX, toZ);
      if (away < 900 && (toX * Math.sin(yaw) + toZ * Math.cos(yaw)) / away > 0.35) [wantX, wantZ] = [toX, toZ];
    }
    let turn = Math.atan2(wantX, wantZ) - yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    // as low as the ground of the next seconds allows, and round what is too steep to climb
    let climb = this.#climb(flight, turn, ground);
    if (climb > STEEP) {
      const straight = turn;
      for (const aside of [-0.5, 0.5, -1, 1]) {
        const other = this.#climb(flight, straight + aside, ground) + 0.1 * Math.abs(aside);
        if (other < climb) [climb, turn] = [other, straight + aside];
      }
    }
    stick.roll = clamp(-turn * 1.9 * (1 - Math.abs(swerve)) + swerve * 1.2);
    stick.pitch = clamp((climb - flight.pitch) * 4.5);
    stick.boost = speed < 40 || climb > 0.45;
    return stick;
  }

  /** How steeply it has to climb to clear the ground on a way that bends by `turn`. */
  #climb({x, y, z, yaw, speed}: Flight, turn: number, ground: GroundBelow): number {
    let climb = -0.75;
    for (let way = 0.25; way < 2.3; way += 0.25) {
      const reach = way * Math.max(speed, 30);
      const bend = yaw + turn * Math.min(1, way * 0.45);
      const [sin, cos] = [Math.sin(bend), Math.cos(bend)];
      // under both wingtips, so that no corner of a house comes in from the side
      const [left, right] = [6, -6].map((side) => ground.height(x + sin * reach + cos * side, z + cos * reach - sin * side));
      const top = Math.max(left!, right!) + this.close + way * 0.7;
      climb = Math.max(climb, Math.atan2(top - y, reach));
    }
    return climb;
  }
}
