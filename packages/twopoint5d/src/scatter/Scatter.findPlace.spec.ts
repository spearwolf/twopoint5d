import {describe, expect, it} from 'vitest';
import {Scatter} from './Scatter.js';

const meadow = new Scatter({seed: 3, spacing: [2, 2], species: {grass: 1}});
const forest = new Scatter({
  seed: 7,
  density: {scale: 180, octaves: 3, clearings: 0.3},
  groves: {size: 60, mix: 8, species: {oak: 3, fir: 2, birch: 1}},
  spacing: [3, 9],
  scale: {range: [0.7, 1.3], byAge: true},
});
const distance = (a: {x: number; z: number}, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

describe('Scatter#findPlace', () => {
  it('answers a free place within radius', () => {
    const place = meadow.findPlace(10, 20, 12, (x, z) => Math.hypot(x - 10, z - 20) > 5);

    expect(place).toBeDefined();
    expect(distance(place!, 10, 20)).toBeGreaterThan(5);
    expect(distance(place!, 10, 20)).toBeLessThanOrEqual(12);
    expect(meadow.densityAt(place!.x, place!.z)).toBeGreaterThan(0);
  });

  it('tries the nearest candidate first and builds the place the job builds', () => {
    const tried: number[] = [];
    meadow.findPlace(10, 20, 12, (x, z) => {
      tried.push(Math.hypot(x - 10, z - 20));
      return tried.length === 6;
    });
    const first = meadow.findPlace(10, 20, 12, () => true)!;
    const [near] = meadow.placesWithin(first.x - 0.01, first.z - 0.01, first.x + 0.01, first.z + 0.01);

    expect(tried).toEqual([...tried].sort((a, b) => a - b));
    expect(tried.length).toBe(6);
    // the candidate is the job's one; thinning may drop it, never alter it
    if (near) expect(near).toEqual(first);
  });

  it('answers the same place twice', () => {
    const isFree = (x: number, z: number) => Math.hypot(x - 10, z - 20) > 5;

    expect(meadow.findPlace(10, 20, 12, isFree)).toEqual(meadow.findPlace(10, 20, 12, isFree));
    expect(forest.findPlace(300, -40, 25, () => true)).toEqual(forest.findPlace(300, -40, 25, () => true));
  });

  it('answers undefined when nothing is free, and isFree got the candidate and its spacing', () => {
    const seen: {x: number; z: number; spacing: number}[] = [];
    const place = forest.findPlace(300, -40, 40, (x, z, spacing) => {
      seen.push({x, z, spacing});
      return false;
    });

    expect(place).toBeUndefined();
    expect(seen.length).toBeGreaterThan(0);
    for (const {x, z, spacing} of seen) {
      expect(spacing).toBe(forest.spacingAt(x, z));
      expect(distance({x, z}, 300, -40)).toBeLessThanOrEqual(40);
    }
  });

  it('answers undefined inside a clearing wider than radius', () => {
    const cleared = new Scatter({
      seed: 3,
      density: {fn: (x, z) => (Math.hypot(x, z) < 100 ? 0 : 1)},
      spacing: [2, 2],
      species: {grass: 1},
    });

    expect(cleared.findPlace(0, 0, 20, () => true)).toBeUndefined();
    expect(cleared.findPlace(300, 0, 20, () => true)).toBeDefined();
  });

  it('refuses a radius that is not positive and finite, and coordinates that are not finite', () => {
    const free = () => true;

    for (const radius of [0, -1, Number.NaN, Infinity]) {
      expect(() => meadow.findPlace(0, 0, radius, free)).toThrow(/^Scatter#findPlace\(\): radius must be a finite number/);
    }
    expect(() => meadow.findPlace(Number.NaN, 0, 5, free)).toThrow(/^Scatter#findPlace\(\): x must be a finite number/);
    expect(() => meadow.findPlace(0, Infinity, 5, free)).toThrow(/^Scatter#findPlace\(\): z must be a finite number/);
    expect(() => meadow.findPlace(0, 0, 5, undefined as never)).toThrow(/^Scatter#findPlace\(\): isFree must be a function/);
  });
});
