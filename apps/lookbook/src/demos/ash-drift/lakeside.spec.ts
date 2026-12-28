import {describe, expect, it} from 'vitest';
import {BARGE_SQUARE, bargeIn, bargesAround, clearing, deckAt, REED_SQUARE, reedsAt, reedsOf} from './lakeside';

describe('the lake bed', () => {
  it('lays a barge into most squares, always the same one, and none at the start', () => {
    let count = 0;
    for (let row = -5; row < 5; row++) {
      for (let col = -5; col < 5; col++) {
        const barge = bargeIn(col, row);
        expect(barge).toEqual(bargeIn(col, row));
        if (!barge) continue;
        count++;
        expect(Math.floor(barge.x / BARGE_SQUARE)).toBe(col);
        expect(Math.floor(barge.z / BARGE_SQUARE)).toBe(row);
      }
    }
    expect(count).toBeGreaterThan(65);
    expect(bargesAround(0, 0).every(({x, z}) => Math.hypot(x, z) > 40)).toBe(true);
  });

  it('climbs along the deck from the ground to the bow', () => {
    const barge = {x: 100, z: 50, yaw: Math.PI / 2};
    expect(deckAt([barge], 100 - 7.4, 50)).toBeLessThan(0.05);
    expect(deckAt([barge], 100 + 7.4, 50)).toBeGreaterThan(3.4);
    expect(deckAt([barge], 100, 53)).toBe(0);
    expect(deckAt([barge], 109, 50)).toBe(0);
  });

  it('finds room for the signature', () => {
    for (const [x, z] of [
      [0, 0],
      [300, -90],
      [-777, 412],
    ] as const) {
      const at = clearing(x, z, 50, 33);
      for (const barge of bargesAround(at.x, at.z, 2)) {
        expect(Math.abs(barge.x - at.x) > 50 || Math.abs(barge.z - at.z) > 33).toBe(true);
      }
    }
  });

  it('grows reeds in belts, with open ground between them', () => {
    const shares = Array.from({length: 900}, (_, i) => reedsAt((i % 30) * 13 - 200, Math.floor(i / 30) * 13 - 200));
    const thick = shares.filter((share) => share > 0.5).length / shares.length;
    expect(thick).toBeGreaterThan(0.08);
    expect(thick).toBeLessThan(0.45);
    const square = reedsOf(3, -2);
    expect(square).toEqual(reedsOf(3, -2));
    for (const {x, z, height} of square) {
      expect(x).toBeGreaterThanOrEqual(3 * REED_SQUARE);
      expect(x).toBeLessThan(4 * REED_SQUARE);
      expect(z).toBeLessThan(-1 * REED_SQUARE);
      expect(height).toBeGreaterThan(0.6);
    }
  });
});
