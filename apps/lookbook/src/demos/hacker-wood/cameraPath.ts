import {Vector3} from 'three/webgpu';

/**
 * The camera lane, the contract of `## hacker-wood` in `assets-src/README.md` that the generator plants
 * the wood around: `r(θ) = radius + swing · sin(lobes · θ)` about the origin, on three's (x, z) as
 * `x = r cos θ`, `z = r sin θ`; the height `height + heightSwing · sin(2θ + 0.7)`; one round in `seconds`;
 * the lane a closed polyline through `samples` points.
 */
export const PATH = {radius: 13, swing: 3, lobes: 3, seconds: 96, height: 1.7, heightSwing: 0.4, samples: 720} as const;

/** no trunk stands within this many metres of the origin, where the hacker sits */
export const CLEARING_RADIUS = 7;
/** the wood stands within this many metres of the origin */
export const WOOD_RADIUS = 95;

/** Writes the point of the lane at `theta` (radians) into `out`, the camera's height as its y, and answers `out`. */
export function pathAt(theta: number, out: Vector3): Vector3 {
  const r = PATH.radius + PATH.swing * Math.sin(PATH.lobes * theta);
  return out.set(r * Math.cos(theta), PATH.height + PATH.heightSwing * Math.sin(2 * theta + 0.7), r * Math.sin(theta));
}

/** what the camera looks at: a point above the hacker's hood, so that the trees behind loom */
export const LOOK_AT: Vector3 = new Vector3(0, 2.3, 0);

/** where on the lane the flight starts, in radians */
const START_THETA = 0.35;

/** Writes the camera's pose `seconds` into the flight — `θ = 0.35 + 2π · seconds / PATH.seconds` — into `out`. */
export function poseAt(seconds: number, out: {position: Vector3; target: Vector3}): void {
  pathAt(START_THETA + (2 * Math.PI * seconds) / PATH.seconds, out.position);
  out.target.copy(LOOK_AT);
}

// the corners of the polyline on the ground, x and z in turn
const LANE = new Float64Array(PATH.samples * 2);
for (let k = 0; k < PATH.samples; k++) {
  const theta = (2 * Math.PI * k) / PATH.samples;
  const r = PATH.radius + PATH.swing * Math.sin(PATH.lobes * theta);
  LANE[2 * k] = r * Math.cos(theta);
  LANE[2 * k + 1] = r * Math.sin(theta);
}

/**
 * The ground distance from (`x`, `z`) to the lane: the least distance to the segments of its closed
 * polyline, the distance to a segment that to the point's projection onto it, clamped to its ends.
 */
export function laneDistance(x: number, z: number): number {
  let least = Number.POSITIVE_INFINITY;
  for (let k = 0; k < PATH.samples; k++) {
    const ax = LANE[2 * k]!;
    const az = LANE[2 * k + 1]!;
    const next = (k + 1) % PATH.samples;
    const dx = LANE[2 * next]! - ax;
    const dz = LANE[2 * next + 1]! - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    least = Math.min(least, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return least;
}

/** Whether (`x`, `z`) lies on the hacker's side of the lane. */
export function insideLane(x: number, z: number): boolean {
  return Math.hypot(x, z) < PATH.radius + PATH.swing * Math.sin(PATH.lobes * Math.atan2(z, x));
}
