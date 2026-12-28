import {describe, expect, it} from 'vitest';
import {AGES} from './ages';
import {BED, bedAt, CANALS, FLOOR, inside, keepOffWalls, LAP, LIFT, SIGNS, TOWERS} from './plan';

const overlap = (a: (typeof CANALS)[number], b: (typeof CANALS)[number]): boolean =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

describe('the plan', () => {
  it('has no tower in a canal or in another tower', () => {
    TOWERS.forEach((tower, i) => {
      for (const canal of CANALS) expect(overlap(tower, canal), `tower ${i} in a canal`).toBe(false);
      TOWERS.forEach((other, j) => {
        if (j > i) expect(overlap(tower, other), `towers ${i} and ${j}`).toBe(false);
      });
    });
  });

  it('builds every tower of whole bays', () => {
    for (const {x0, x1, z0, z1} of TOWERS) {
      expect((x1 - x0) % FLOOR).toBe(0);
      expect((z1 - z0) % FLOOR).toBe(0);
    }
  });

  it('hangs every sign into the open', () => {
    for (const {x, z} of SIGNS) expect(TOWERS.some((tower) => inside(tower, x, z))).toBe(false);
  });

  it('leads the lap over open water, and through the lift', () => {
    for (const [x, z] of LAP) expect(keepOffWalls(x, z, 1.7)).toEqual([x, z]);
    expect(LAP.some(([x, z]) => inside(LIFT, x, z))).toBe(true);
  });
});

describe('bedAt', () => {
  it('lies deep in the streets and rises to a beach in the square', () => {
    expect(bedAt(0, 0)).toBeCloseTo(BED, 0);
    expect(bedAt(47, -53)).toBeGreaterThan(0.8);
  });

  it('has a shore in every age', () => {
    for (const {level} of AGES) {
      expect(bedAt(12, -53)).toBeLessThan(level);
      expect(bedAt(47, -53)).toBeGreaterThan(level);
    }
  });
});

describe('keepOffWalls', () => {
  it('leaves what floats free where it is', () => {
    expect(keepOffWalls(0, 0, 1.7)).toEqual([0, 0]);
  });

  it('brings back what has run into a wall, by the shortest way', () => {
    expect(keepOffWalls(12, 0, 1.7)).toEqual([7.3, 0]);
    expect(keepOffWalls(-60, 10, 2)).toEqual([-52, 10]);
  });

  it('lets a boat pass from the avenue into the square', () => {
    for (let x = 0; x < 30; x += 0.5) expect(keepOffWalls(x, -50, 1.7)).toEqual([x, -50]);
  });
});
