import {describe, expect, it} from 'vitest';
import {ARROW_GRAVITY, arrowAt, landingTime, loftOf, speedOfDraw} from './flight';

const start = {x: 0, y: 2, z: 0, vx: 0, vy: 20, vz: 30};

describe('the flight of an arrow', () => {
  it('rises, turns at the top and comes down', () => {
    const top = 20 / ARROW_GRAVITY;
    expect(arrowAt(start, top).vy).toBeCloseTo(0);
    expect(arrowAt(start, top).y).toBeGreaterThan(arrowAt(start, top - 0.4).y);
    expect(arrowAt(start, top).y).toBeGreaterThan(arrowAt(start, top + 0.4).y);
  });

  it('lands on the ground, on a hill earlier than on the flat', () => {
    const flat = landingTime(start, () => 0);
    expect(arrowAt(start, flat).y).toBeCloseTo(0, 2);
    expect(landingTime(start, () => 8)).toBeLessThan(flat);
  });

  it('gives up where there is no ground', () => {
    expect(landingTime(start, () => -1e6, 5)).toBe(5);
  });

  it('flies faster the farther the bow is drawn, and always in an arc', () => {
    expect(speedOfDraw(1)).toBeGreaterThan(speedOfDraw(0.3));
    expect(loftOf(-1)).toBeGreaterThan(0);
    expect(loftOf(0.3)).toBeGreaterThan(loftOf(0));
  });
});
