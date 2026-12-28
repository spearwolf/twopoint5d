import {describe, expect, it} from 'vitest';
import {FAR_PROPS, LINES, NEIGHBOURS, pointOnLine, PROPS, roofAt, ROOFS, streetBetween} from './plan';

describe('the place', () => {
  it('has a roof under everything that stands', () => {
    for (const {what, x, z} of PROPS) expect(roofAt(x, z), `${what} at ${x}`).toBeDefined();
    for (const {what, x, z} of FAR_PROPS) expect(roofAt(x, z, NEIGHBOURS), `${what} at ${x}, ${z}`).toBeDefined();
  });

  it('has a street between the two roofs of the fight', () => {
    const [near, far] = ROOFS;
    expect(roofAt((near.right + far.left) / 2)).toBeUndefined();
    expect(streetBetween(0, 8)).toBe(true);
    expect(streetBetween(8, 0)).toBe(true);
    expect(streetBetween(-3, 2)).toBe(false);
    expect(streetBetween(8, 12)).toBe(false);
  });
});

describe('pointOnLine()', () => {
  it('begins and ends where the line is tied and hangs lowest in between', () => {
    for (const line of LINES) {
      expect(pointOnLine(line, 0)).toEqual([...line.from]);
      expect(pointOnLine(line, 1)[0]).toBeCloseTo(line.to[0]);
      expect(pointOnLine(line, 0.5)[1]).toBeCloseTo((line.from[1] + line.to[1]) / 2 - line.sag);
    }
  });
});
