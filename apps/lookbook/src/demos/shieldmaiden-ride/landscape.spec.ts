import {describe, expect, it} from 'vitest';
import {FIRST_LAKE, heightAt, meadowAt, PATH_EDGE, pathAt, pathDistance, pathX, START, WATER_LEVEL} from './landscape';

/** places all over the land, far out as well */
const spots = (count: number): [number, number][] =>
  Array.from({length: count}, (_, i) => [((i * 3701) % 40000) - 20000, ((i * 9137) % 40000) - 20000]);

describe('landscape', () => {
  it('answers the same height for the same place', () => {
    expect(heightAt(12512.5, -9133.25)).toBe(heightAt(12512.5, -9133.25));
  });

  it('has no step a horse would fall over, however far one rides', () => {
    for (const [x, z] of spots(4000)) expect(Math.abs(heightAt(x + 0.5, z) - heightAt(x, z))).toBeLessThan(0.75);
  });

  it('is mostly dry, with lakes here and there', () => {
    const wet = spots(4000).filter(([x, z]) => heightAt(x, z) < WATER_LEVEL).length / 4000;
    expect(wet).toBeGreaterThan(0.02);
    expect(wet).toBeLessThan(0.25);
  });

  it('starts dry on the path, with the first lake to the north', () => {
    expect(heightAt(START.x, START.z)).toBeGreaterThan(WATER_LEVEL + 3);
    expect(pathDistance(START.x, START.z)).toBeLessThan(0.01);
    expect(heightAt(FIRST_LAKE.x + 60, FIRST_LAKE.z)).toBeLessThan(WATER_LEVEL);
  });

  it('leads a path north without an end, dry all the way', () => {
    for (let z = 0; z > -12000; z -= 25) {
      expect(pathDistance(pathX(z), z)).toBeLessThan(0.01);
      expect(heightAt(pathX(z), z)).toBeGreaterThan(WATER_LEVEL + 1);
    }
  });

  it('grows no grass on the path and full grass beside it', () => {
    expect(pathAt(START.x, START.z)).toBeGreaterThan(PATH_EDGE);
    expect(meadowAt(START.x, START.z).grass).toBeLessThan(0.1);
    expect(meadowAt(START.x + 40, START.z).grass).toBeGreaterThan(0.4);
  });

  it('keeps every share of the meadow between 0 and 1', () => {
    for (const [x, z] of spots(500)) {
      for (const share of Object.values(meadowAt(x, z))) {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
      }
    }
  });
});
