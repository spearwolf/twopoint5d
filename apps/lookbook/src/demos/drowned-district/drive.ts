import {bedAt, keepOffWalls} from './plan';

/** What the hand on the bar asks for: −1 to 1 each; a turn above 0 is to the right. */
export interface Wish {
  readonly gas: number;
  readonly turn: number;
}

export interface Course {
  x: number;
  z: number;
  /** 0 looks north, along −z; it grows to the left, as `rotation.y` does. */
  yaw: number;
  /** Metres a second along x and z. */
  vx: number;
  vz: number;
  /** How fast it turns, radians a second. */
  spin: number;
}

export const TOP_SPEED = 17;
/** the room the hull needs, as a circle */
const RADIUS = 1.7;
/** the water the hull needs under it */
const DRAUGHT = 0.5;

const approach = (value: number, to: number, rate: number, seconds: number): number =>
  to + (value - to) * Math.exp(-rate * seconds);

/** How fast the boat goes ahead, below 0 astern. */
export const headway = ({vx, vz, yaw}: Course): number => -vx * Math.sin(yaw) - vz * Math.cos(yaw);

/**
 * Drives the flat hull on by `seconds`: it slides through its turns, gets nowhere against a wall and runs aground on the
 * beach. Answers how hard it struck something, in metres a second.
 */
export function drive(
  course: Course,
  {gas, turn}: Wish,
  level: number,
  seconds: number,
  within?: (x: number, z: number) => [number, number],
): number {
  const ahead = headway(course);
  // a rudder needs water that runs past it, and a boat that is at rest still turns on its fans
  const grip = Math.min(1, 0.45 + Math.abs(ahead) / 9) * (ahead < -0.5 ? -1 : 1);
  course.spin = approach(course.spin, -turn * 1.5 * grip, 3.2, seconds);
  course.yaw += course.spin * seconds;
  const [sin, cos] = [Math.sin(course.yaw), Math.cos(course.yaw)];
  let along = -course.vx * sin - course.vz * cos;
  let aside = course.vx * cos - course.vz * sin;
  along = approach(along, gas >= 0 ? gas * TOP_SPEED : gas * 6, gas === 0 ? 0.55 : 0.9, seconds);
  aside = approach(aside, 0, 1.7, seconds);
  course.vx = -along * sin + aside * cos;
  course.vz = -along * cos - aside * sin;

  const [wantX, wantZ] = [course.x + course.vx * seconds, course.z + course.vz * seconds];
  let [x, z] = within?.(wantX, wantZ) ?? keepOffWalls(wantX, wantZ, RADIUS);
  if (bedAt(x, z) > level - DRAUGHT && bedAt(x, z) > bedAt(course.x, course.z)) [x, z] = [course.x, course.z];
  const [lostX, lostZ] = [wantX - x, wantZ - z];
  const lost = Math.hypot(lostX, lostZ);
  let struck = 0;
  if (lost > 1e-4) {
    // what went into the wall is gone, and a little of it comes back
    const [nx, nz] = [lostX / lost, lostZ / lost];
    struck = Math.max(0, course.vx * nx + course.vz * nz);
    course.vx -= nx * struck * 1.25;
    course.vz -= nz * struck * 1.25;
  }
  course.x = x;
  course.z = z;
  return struck;
}
