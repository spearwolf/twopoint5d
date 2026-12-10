/**
 * The slots of {@link advanceSpring}: the time constant `smooth` of the spring in seconds and the
 * time of the step in seconds, then the gap of each axis — position minus goal — and its velocity:
 * `[smooth, delta, gapX, velocityX, gapY, velocityY]`. A typed array rather than arguments: V8 boxes
 * a fraction handed to a call it does not inline, and one such a call answers.
 * @internal
 */
export const springSlots = new Float64Array(6);

/**
 * The least time constant the spring takes, in seconds; a smaller `smooth` above 0 counts as this
 * one. Below it `ω = 1 / smooth`, or `ω` times a gap, may overflow, and `Infinity · 0` would write
 * `NaN`. At it `exp(−ω·dt)` is exactly 0 in a double for a step of about `7.5e-4` s or longer, so at
 * any frame rate below about 1300 Hz one step closes the gap.
 * @internal
 */
export const MIN_SPRING_SMOOTH = 1e-6;

// the spring has reached its goal where the gap falls below 1e-4 across its axes: |e|² < 1e-8
const SETTLED_SQUARED = 1e-8;

/**
 * Advances the critically damped spring in `slots` by the time of its step, on the first `axes`
 * axes, worked out exactly for a goal that stands through the step, so that it closes the gap
 * without overshooting it from rest. A step of no time moves nothing. Where the gap across the axes
 * falls below `1e-4` the spring settles: gap and velocity of each axis become 0, and it answers
 * `true`. Allocates nothing.
 * @internal
 */
export function advanceSpring(slots: Float64Array, axes: 1 | 2): boolean {
  const smooth = slots[0]!;
  const dt = slots[1]!;
  const end = 2 + 2 * axes;
  if (dt > 0) {
    // e(t) = (e + (v + ωe)·t)·exp(−ωt), v(t) = (v − ω(v + ωe)·t)·exp(−ωt), with e the gap p − q
    const omega = 1 / Math.max(smooth, MIN_SPRING_SMOOTH);
    const decay = Math.exp(-omega * dt);
    for (let i = 2; i < end; i += 2) {
      const gap = slots[i]!;
      const velocity = slots[i + 1]!;
      const t = (velocity + omega * gap) * dt;
      slots[i] = (gap + t) * decay;
      slots[i + 1] = (velocity - omega * t) * decay;
    }
  }
  let squared = 0;
  for (let i = 2; i < end; i += 2) squared += slots[i]! * slots[i]!;
  if (squared >= SETTLED_SQUARED) return false;
  for (let i = 2; i < end; i++) slots[i] = 0;
  return true;
}
