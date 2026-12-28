import {describe, expect, it} from 'vitest';
import {crossroadAt, highwayAt, isCrossroad, isHighway, offRoad, POLE_EVERY, poleAt, SQUARE} from './highways';

describe('highways', () => {
  it('runs a highway through the middle of every eighth column, in both directions without an end', () => {
    expect([-8, 0, 8, 800].map(isHighway)).toEqual([true, true, true, true]);
    expect([-1, 1, 7, 9].map(isHighway)).toEqual([false, false, false, false]);
    for (const col of [-8, 0, 8]) expect(highwayAt((col + 0.3) * SQUARE)).toBe((col + 0.5) * SQUARE);
  });

  it('has the crossroads where isCrossroad() has them', () => {
    for (const row of [-18, -6, 6, 18]) {
      expect(isCrossroad(row)).toBe(true);
      expect(crossroadAt((row + 0.9) * SQUARE)).toBe((row + 0.5) * SQUARE);
    }
  });

  it('measures how far a place lies off the nearest road', () => {
    expect(offRoad(43, 0)).toBe(3);
    expect(offRoad(200, crossroadAt(500) - 4)).toBe(4);
  });
});

describe('poleAt()', () => {
  it('answers a pole by its number alone, so that both squares of a wire agree on it', () => {
    expect(poleAt(7, 40, 12)).toEqual(poleAt(7, 40, 12));
    expect(poleAt(7, 40, 12)).not.toEqual(poleAt(8, 40, 12));
    expect(poleAt(7, 40, 3).z - poleAt(7, 40, 2).z).toBe(POLE_EVERY);
  });

  it('has some of them lean hard, and none of them lie down', () => {
    const leans = Array.from({length: 400}, (_, i) => Math.abs(poleAt(7, 40, i).leanX));
    expect(Math.max(...leans)).toBeLessThan(0.26);
    expect(leans.filter((lean) => lean > 0.15).length).toBeGreaterThan(20);
  });
});
