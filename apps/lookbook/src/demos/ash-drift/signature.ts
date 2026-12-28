import {CatmullRomCurve3, MathUtils, Vector3} from 'three/webgpu';
import {GRAVITY} from './Bike';

type Point = readonly [u: number, v: number];

/**
 * "2.5", written with one wheel and seen from above, u to the right and v up, in metres. Between two strokes the bike is
 * in the air: a jump is how it lifts its pen.
 */
export const STROKES: readonly (readonly Point[])[] = [
  // the 2, with a small loop where a pen would turn on the spot
  // biome-ignore format: a table of points
  [[-5, 24], [-1, 32], [8, 38], [18, 36], [22, 28], [18, 19], [9, 10], [1, 3], [-4, -1], [-6, -5], [-2, -7], [3, -4], [9, -1.5], [18, -2], [25, -3]],
  // the point: a donut
  donut(36, 0, 2.7, 2.35, -2.2),
  // the 5: over the roof, down the wall, around the belly, and out under all of it as the line below
  // biome-ignore format: a table of points
  [[76, 33], [80.5, 37], [78, 41], [70, 40.5], [58, 39], [50, 37], [47.5, 31], [48, 24.5], [54, 23], [62, 22.5], [69, 17.5], [70, 8], [64, 0], [54, -5], [42, -9], [24, -12.5], [4, -14], [-10, -15], [-16, -19], [-11, -23.5], [4, -23], [30, -20], [56, -17], [78, -12]],
];

/** The circle of a donut, `turns` around, from the angle `from` on. */
function donut(u: number, v: number, radius: number, turns: number, from: number): Point[] {
  const count = Math.round(turns * 9);
  return Array.from({length: count + 1}, (_, i) => {
    const angle = from + (i / count) * turns * Math.PI * 2;
    return [u + Math.cos(angle) * radius, v + Math.sin(angle) * radius] as const;
  });
}

/** What the signature spans, seen from above: its middle and half its size. */
export const SPREAD = {u: 32, v: 8.5, halfU: 50, halfV: 33} as const;

/** One place on the way. */
export interface WayPoint {
  x: number;
  y: number;
  z: number;
  /** the way it goes, as an angle about the up axis: 0 along +z */
  yaw: number;
  /** radians the way turns per metre, positive to the left */
  bend: number;
  speed: number;
  /** the seconds from the start of the way until here */
  time: number;
}

const STEP = 0.4;
const [SLOW, FAST] = [8, 25];
/** how fast it flies from one stroke to the next */
const LEAP = 33;
/** the sideways pull the tyres stand, and how hard the bike speeds up and brakes, in units a second² */
const [SIDEWAYS, HURRY, BRAKE] = [34, 13, 20];

/**
 * The way of the signature on the ground, its u = v = 0 at `(x, z)`, u along +x and v along −z, led in from where the bike is:
 * points at even steps, each with the speed the bend allows and the time it is reached.
 */
export function signatureWay(x: number, z: number, from: {x: number; z: number; yaw: number; speed: number}): WayPoint[] {
  const world = ([u, v]: Point) => new Vector3(x + u, 0, z - v);
  const way: WayPoint[] = [];
  const add = (points: readonly Vector3[]) => {
    for (const p of points) way.push({x: p.x, y: p.y, z: p.z, yaw: 0, bend: 0, speed: FAST, time: 0});
  };
  const spaced = (points: readonly Vector3[]) => {
    const curve = new CatmullRomCurve3([...points], false, 'centripetal');
    curve.arcLengthDivisions = points.length * 40;
    return curve.getSpacedPoints(Math.max(2, Math.round(curve.getLength() / STEP)));
  };

  // the lead-in: out of the way the bike goes now, into the first stroke
  const first = spaced(STROKES[0]!.map(world));
  const start = new Vector3(from.x, 0, from.z);
  const into = first[2]!.clone().sub(first[0]!).normalize();
  const reach = MathUtils.clamp(start.distanceTo(first[0]!) * 0.4, 6, 30);
  const ahead = new Vector3(Math.sin(from.yaw), 0, Math.cos(from.yaw)).multiplyScalar(reach).add(start);
  add(spaced([start, ahead, first[0]!.clone().addScaledVector(into, -reach), first[0]!]).slice(0, -1));

  STROKES.forEach((stroke, i) => {
    const points = i === 0 ? first : spaced(stroke.map(world));
    const before = way.at(-1);
    if (i > 0 && before) {
      // the jump: straight on over the gap, as high as the time it takes
      const gap = new Vector3(before.x, 0, before.z).distanceTo(points[0]!);
      const seconds = gap / LEAP;
      const count = Math.max(2, Math.round(gap / STEP));
      const hop: Vector3[] = [];
      for (let k = 1; k < count; k++) {
        const t = k / count;
        hop.push(new Vector3(before.x, 0, before.z).lerp(points[0]!, t).setY((GRAVITY / 2) * seconds * seconds * t * (1 - t)));
      }
      add(hop);
    }
    add(points);
  });
  timed(way, from.speed);
  return way;
}

/** Works out where each point leads, how fast the bike may be there and when it gets there. */
function timed(way: WayPoint[], startSpeed: number): void {
  const at = (i: number) => way[MathUtils.clamp(i, 0, way.length - 1)]!;
  way.forEach((point, i) => {
    const [a, b] = [at(i - 2), at(i + 2)];
    point.yaw = Math.atan2(b.x - a.x, b.z - a.z);
  });
  way.forEach((point, i) => {
    const [a, b] = [at(i - 3), at(i + 3)];
    point.bend = turnBetween(a.yaw, b.yaw) / Math.max(Math.hypot(b.x - a.x, b.z - a.z), STEP);
    point.speed = MathUtils.clamp(Math.sqrt(SIDEWAYS / Math.max(Math.abs(point.bend), 1e-4)), SLOW, FAST);
  });
  way[0]!.speed = MathUtils.clamp(startSpeed, 4, 40);
  // no faster than it can speed up from the point before, nor than it can brake for the one after
  const limit = (point: WayPoint, beside: WayPoint, change: number) => {
    if (point.y > 0) point.speed = LEAP;
    else if (beside.y === 0) point.speed = Math.min(point.speed, Math.sqrt(beside.speed ** 2 + 2 * change * STEP));
  };
  for (let i = 1; i < way.length; i++) limit(at(i), at(i - 1), HURRY);
  for (let i = way.length - 2; i > 0; i--) limit(at(i), at(i + 1), BRAKE);
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [at(i - 1), at(i)];
    b.time = a.time + Math.hypot(b.x - a.x, b.z - a.z) / ((a.speed + b.speed) / 2);
  }
}

/** The shortest turn from one angle to another, in radians. */
export const turnBetween = (from: number, to: number): number =>
  MathUtils.euclideanModulo(to - from + Math.PI, 2 * Math.PI) - Math.PI;

/** Where the way is `time` seconds after its start, written into `into`; past its end the last point. */
export function wayAt(way: readonly WayPoint[], time: number, into: WayPoint): WayPoint {
  let [low, high] = [0, way.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (way[middle]!.time <= time) low = middle;
    else high = middle;
  }
  const [a, b] = [way[low]!, way[high]!];
  const t = MathUtils.clamp((time - a.time) / Math.max(b.time - a.time, 1e-6), 0, 1);
  into.x = MathUtils.lerp(a.x, b.x, t);
  into.y = MathUtils.lerp(a.y, b.y, t);
  into.z = MathUtils.lerp(a.z, b.z, t);
  into.yaw = a.yaw + turnBetween(a.yaw, b.yaw) * t;
  into.bend = MathUtils.lerp(a.bend, b.bend, t);
  into.speed = MathUtils.lerp(a.speed, b.speed, t);
  into.time = time;
  return into;
}
