/** The call of the hacker, pure math: the eyes open over `up`, the serpents leave at `fireAt`, the eyes close from `downAt` over `down`; seconds from its start. */
export const LIFT = {up: 0.6, fireAt: 1.4, downAt: 2.9, down: 0.6} as const;

/** `smoothstep(0, 1, x)` */
function ease(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** How far the eyes are open `seconds` into a call: 0 typing, 1 looking at the visitor, by {@link LIFT}. */
export function liftAt(seconds: number): number {
  if (seconds < LIFT.downAt) return ease(seconds / LIFT.up);
  return 1 - ease((seconds - LIFT.downAt) / LIFT.down);
}
