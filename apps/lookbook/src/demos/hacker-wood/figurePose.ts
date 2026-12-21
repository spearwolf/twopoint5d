/**
 * The poses of the figure, pure math. A yaw here is a turn about +y as three.js counts it: 0 faces +z, and
 * the yaw that faces a point at (x, z) from the origin is `atan2(x, z)` — not the lane's θ, `atan2(z, x)`.
 */

/** the call, in seconds from its start: the head lifts over `up`, fires at `fireAt`, lowers from `downAt` over `down` */
export const LIFT = {up: 0.6, fireAt: 1.4, downAt: 2.9, down: 0.6} as const;

/** Brings `angle` (radians) into (−π, π]. */
function wrap(angle: number): number {
  const wrapped = angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

/**
 * The yaw `deltaTime` seconds on from `current` towards `target`: `1 − e^(−deltaTime / lag)` of the gap
 * closed, the gap taken the shorter way round; answers in (−π, π].
 */
export function followYaw(current: number, target: number, deltaTime: number, lag = 2.5): number {
  const gap = wrap(target - current);
  return wrap(current + gap * (1 - Math.exp(-deltaTime / lag)));
}

/**
 * The yaw of the head of a body at `bodyYaw` that looks towards `azimuth` — the yaw that faces the camera —
 * as far as it turns: at most `limit` radians from the body. Answers in (−π, π].
 */
export function headYaw(bodyYaw: number, azimuth: number, limit = 1.1): number {
  const turn = wrap(azimuth - bodyYaw);
  return wrap(bodyYaw + Math.min(limit, Math.max(-limit, turn)));
}

/** `smoothstep(0, 1, x)` */
function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** How far the head is lifted `seconds` into a call: 0 typing, 1 looking at the camera, by {@link LIFT}. */
export function liftAt(seconds: number): number {
  if (seconds < LIFT.downAt) return ease(seconds / LIFT.up);
  return 1 - ease((seconds - LIFT.downAt) / LIFT.down);
}
