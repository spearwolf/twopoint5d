import {describe, expect, it} from 'vitest';
import {LIFT, liftAt} from './hackerPose';

describe('hackerPose', () => {
  it('liftAt is 0 at 0, 1 from 0.6 to 2.9, 0 from 3.5, monotone in between', () => {
    expect(liftAt(0)).toBe(0);
    expect(liftAt(-1)).toBe(0);
    for (const t of [LIFT.up, 1, LIFT.fireAt, 2, LIFT.downAt]) expect(liftAt(t)).toBe(1);
    for (const t of [LIFT.downAt + LIFT.down, 4, 100]) expect(liftAt(t)).toBe(0);
    let before = 0;
    for (let k = 1; k <= 60; k++) {
      const now = liftAt((LIFT.up * k) / 60);
      expect(now).toBeGreaterThanOrEqual(before);
      before = now;
    }
    before = 1;
    for (let k = 1; k <= 60; k++) {
      const now = liftAt(LIFT.downAt + (LIFT.down * k) / 60);
      expect(now).toBeLessThanOrEqual(before);
      before = now;
    }
  });
});
