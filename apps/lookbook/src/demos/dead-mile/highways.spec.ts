import {ObjectSquares} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';
import {crossroadAt, highwayAt, isCrossroad, isHighway, offRoad, POLE_EVERY, polesOf, SQUARE} from './highways';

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

describe('polesOf()', () => {
  const things = new ObjectSquares(() => {}, {seed: 7});

  it('goes on evenly from square to square, and answers the same poles whoever asks', () => {
    const asked = (row: number) => polesOf(40, row, things.randomOf(0, row));
    const line = [...asked(-1), ...asked(0), ...asked(1)];
    line.slice(1).forEach(({z}, i) => expect(z - line[i]!.z).toBe(POLE_EVERY));
    expect(asked(1)).toEqual(line.slice(4));
    expect(asked(1)[0]!.leanX).not.toBe(asked(0)[0]!.leanX);
  });

  it('has some of them lean hard, and none of them lie down', () => {
    const leans = Array.from({length: 200}, (_, row) => polesOf(40, row, things.randomOf(0, row)))
      .flat()
      .map(({leanX}) => Math.abs(leanX));
    expect(Math.max(...leans)).toBeLessThan(0.26);
    expect(leans.filter((lean) => lean > 0.15).length).toBeGreaterThan(20);
  });
});
