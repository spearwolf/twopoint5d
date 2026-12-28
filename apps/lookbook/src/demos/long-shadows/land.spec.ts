import {describe, expect, it} from 'vitest';
import {fromRoad, heightAt, nearest, places, roadZ, WORLD} from './land';

const samples = Array.from({length: 400}, (_, i) => [(i * 173.31) % WORLD, (i * 91.7) % WORLD] as const);

describe('the land of long-shadows', () => {
  it('comes again after a world, both ways', () => {
    for (const [x, z] of samples) {
      expect(heightAt(x + WORLD, z)).toBeCloseTo(heightAt(x, z), 6);
      expect(heightAt(x, z - WORLD)).toBeCloseTo(heightAt(x, z), 6);
    }
  });

  it('has hills, and none steeper than a sun of the last hour can climb', () => {
    const heights = samples.map(([x, z]) => heightAt(x, z));
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(12);
    const steep = samples.filter(
      ([x, z]) =>
        Math.hypot(heightAt(x + 1, z) - heightAt(x, z), heightAt(x, z + 1) - heightAt(x, z)) > Math.tan((20 * Math.PI) / 180),
    );
    expect(steep.length / samples.length).toBeLessThan(0.05);
  });

  it('cuts the road level into them', () => {
    for (let x = 0; x < WORLD; x += 37) {
      const z = roadZ(x);
      expect(heightAt(x, z + 3)).toBeCloseTo(heightAt(x, z), 6);
      expect(heightAt(x, z - 3)).toBeCloseTo(heightAt(x, z), 6);
      expect(fromRoad(x, z + 2 + WORLD)).toBeCloseTo(2, 6);
    }
  });

  it('answers the copy of a place nearest to the walker', () => {
    expect(nearest(10, 0)).toBe(10);
    expect(nearest(WORLD - 10, 0)).toBe(-10);
    expect(nearest(10, 5 * WORLD - 20)).toBe(5 * WORLD + 10);
  });

  it('sets everything down within one world, the same every time', () => {
    const all = places();
    expect(all).toEqual(places());
    for (const {x, z} of all) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(WORLD);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThan(WORLD);
    }
  });

  it('leaves the road to the wrecks', () => {
    for (const {kind, x, z} of places()) {
      if (kind !== 'car') expect(fromRoad(x, z), kind).toBeGreaterThan(5);
    }
  });
});
