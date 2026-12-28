import {describe, expect, it} from 'vitest';
import {BOUNDS, doorstep, HOUSES, heightAt, insideHouse, inTheWay, keepOut, POSTS, STOPS, WAGONS} from './plan';

describe('the plan of the suburb', () => {
  it('levels the ground under every house', () => {
    for (const house of HOUSES) {
      for (const [dx, dz] of [
        [0, 0],
        [6, 0],
        [0, -6],
        [-4, 4],
      ] as const) {
        expect(heightAt(house.x + dx, house.z + dz)).toBeCloseTo(house.floor, 6);
      }
    }
  });

  it('has no step in the ground', () => {
    let steepest = 0;
    for (let x = BOUNDS.left; x < BOUNDS.right; x += 1.7)
      for (let z = BOUNDS.far; z < BOUNDS.near; z += 1.7)
        steepest = Math.max(
          steepest,
          Math.abs(heightAt(x + 0.1, z) - heightAt(x, z)),
          Math.abs(heightAt(x, z + 0.1) - heightAt(x, z)),
        );
    expect(steepest).toBeLessThan(0.07);
  });

  it('puts whoever stands in a wall outside of it, on the nearest side', () => {
    for (const house of HOUSES.slice(0, 24)) {
      const at = {x: house.x + 1.5, z: house.z + 3};
      expect(insideHouse(at.x, at.z).depth).toBeGreaterThan(0);
      expect(keepOut(at, 0.4)).toBe(true);
      expect(insideHouse(at.x, at.z, 0.4).depth).toBeLessThan(1e-9);
    }
  });

  it('keeps the steps of the houses to get to clear, and lets one get there', () => {
    for (const house of STOPS) {
      const {x, z} = doorstep(house, 6.4);
      expect(x).toBeGreaterThan(BOUNDS.left);
      expect(z).toBeGreaterThan(BOUNDS.far);
      expect(insideHouse(x, z, 0.4).depth).toBeLessThan(0);
      for (const post of POSTS) expect(Math.hypot(x - post.x, z - post.z)).toBeGreaterThan(post.radius + 0.5);
    }
  });

  it('goes over the street from each stop to the next', () => {
    for (let i = 1; i < STOPS.length; i++) expect(Math.sign(STOPS[i]!.x)).toBe(-Math.sign(STOPS[i - 1]!.x));
  });

  it('sees what stands between two places', () => {
    const [wagon] = WAGONS;
    expect(inTheWay(wagon!.x - 5, wagon!.z, wagon!.x + 5, wagon!.z)).toBe(true);
    expect(inTheWay(0, 30, 0.5, 26)).toBe(false);
  });
});
