/** the pull on an arrow, a little stronger than on earth: a high arc that still comes down within sight */
export const ARROW_GRAVITY = 13;

export interface ArrowStart {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** the speed of an arrow for how far the bow is drawn, 0 to 1 */
export const speedOfDraw = (draw: number): number => 14 + 24 * draw ** 1.3;

/** How steeply an arrow leaves the bow for the pitch the camera looks at: always lofted, higher as she looks up. */
export const loftOf = (pitch: number): number => Math.min(1.25, Math.max(0.12, 0.5 + pitch * 1.15));

/** Where an arrow is `t` seconds after its start. */
export const arrowAt = (start: ArrowStart, t: number): {x: number; y: number; z: number; vy: number} => ({
  x: start.x + start.vx * t,
  y: start.y + start.vy * t - 0.5 * ARROW_GRAVITY * t * t,
  z: start.z + start.vz * t,
  vy: start.vy - ARROW_GRAVITY * t,
});

/** The seconds until an arrow meets the ground, found in steps and then halved; `limit` where it never does. */
export function landingTime(start: ArrowStart, groundAt: (x: number, z: number) => number, limit = 12): number {
  const above = (t: number): number => {
    const {x, y, z} = arrowAt(start, t);
    return y - groundAt(x, z);
  };
  const step = 0.05;
  for (let t = step; t < limit; t += step) {
    if (above(t) > 0) continue;
    let low = t - step;
    let high = t;
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (above(middle) > 0) low = middle;
      else high = middle;
    }
    return high;
  }
  return limit;
}
