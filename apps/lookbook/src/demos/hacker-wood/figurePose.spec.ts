import {describe, expect, it} from 'vitest';
import {followYaw, headYaw, LIFT, liftAt} from './figurePose';

describe('figurePose', () => {
  it('followYaw closes 1 − e^(−dt/lag) of the gap', () => {
    for (const [current, target, dt, lag] of [
      [0, 1, 0.1, 2.5],
      [0.5, -1, 1 / 60, 2.5],
      [-1, 1.5, 0.5, 1],
    ] as const) {
      const closed = 1 - Math.exp(-dt / lag);
      expect(followYaw(current, target, dt, lag)).toBeCloseTo(current + (target - current) * closed, 12);
    }
    // lag 2.5 s by default
    expect(followYaw(0, 1, 2.5)).toBeCloseTo(1 - Math.exp(-1), 12);
    expect(followYaw(0.3, 0.3, 1)).toBe(0.3);
  });

  it('followYaw goes the shorter way across ±π', () => {
    // the gap from 3 to −3 is 2π − 6 ≈ 0.283 upwards, past π, not 6 downwards
    const closed = 1 - Math.exp(-1);
    const rising = 3 + (2 * Math.PI - 6) * closed;
    const answer = followYaw(3, -3, 2.5);
    expect(rising).toBeGreaterThan(Math.PI);
    expect(answer).toBeCloseTo(rising - 2 * Math.PI, 12);
    expect(answer).toBeGreaterThan(-Math.PI);
    expect(answer).toBeLessThanOrEqual(Math.PI);
    // and the other way round
    expect(followYaw(-3, 3, 2.5)).toBeCloseTo(-rising + 2 * Math.PI, 12);
    // a long frame lands on the target, in (−π, π]
    expect(followYaw(3, -3, 1000)).toBeCloseTo(-3, 9);
    expect(followYaw(0, Math.PI, 1000)).toBeCloseTo(Math.PI, 9);
  });

  it('headYaw stays within ±1.1 of the body', () => {
    for (let b = 0; b < 24; b++) {
      const body = -Math.PI + (2 * Math.PI * (b + 0.5)) / 24;
      for (let a = 0; a < 48; a++) {
        const azimuth = -Math.PI + (2 * Math.PI * (a + 0.5)) / 48;
        const head = headYaw(body, azimuth);
        const fromBody = Math.atan2(Math.sin(head - body), Math.cos(head - body));
        const wanted = Math.atan2(Math.sin(azimuth - body), Math.cos(azimuth - body));
        expect(Math.abs(fromBody)).toBeLessThanOrEqual(1.1 + 1e-12);
        expect(head).toBeGreaterThan(-Math.PI);
        expect(head).toBeLessThanOrEqual(Math.PI);
        // within its limit the head looks right at the camera
        if (Math.abs(wanted) <= 1.1) expect(fromBody).toBeCloseTo(wanted, 12);
        else expect(fromBody).toBeCloseTo(Math.sign(wanted) * 1.1, 12);
      }
    }
    expect(Math.abs(headYaw(0, 3, 0.5))).toBeCloseTo(0.5, 12);
  });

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
