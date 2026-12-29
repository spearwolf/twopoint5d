import {describe, expect, it} from 'vitest';
import {
  doorstep,
  type House,
  heightAt,
  houseAt,
  houseNear,
  insideHouse,
  inTheWay,
  isBlocked,
  keepOut,
  nextStop,
  plotAt,
  SQUARE,
  STREETS,
} from './plan';

/** pieces of the land far apart: where one begins, and streets nobody has walked to yet */
const PLACES = [
  [0, 0],
  [40, -300],
  [-7, 911],
  [-1200, 4000],
] as const;
const housesOf = (street: number, row: number): House[] =>
  Array.from({length: 12}, (_, i) => houseAt(street, i % 2 ? 1 : -1, row + (i >> 1)));

describe('the plan of the suburb', () => {
  it('levels the ground under every house', () => {
    for (const house of PLACES.flatMap(([street, row]) => housesOf(street, row))) {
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

  it('has no step in the ground, on and between the streets', () => {
    let steepest = 0;
    for (const [street, row] of PLACES) {
      const [left, top] = [(street - 0.5) * STREETS, row * SQUARE];
      for (let x = left; x < left + 1.5 * STREETS; x += 1.7)
        for (let z = top; z < top + 4 * SQUARE; z += 1.7)
          steepest = Math.max(
            steepest,
            Math.abs(heightAt(x + 0.1, z) - heightAt(x, z)),
            Math.abs(heightAt(x, z + 0.1) - heightAt(x, z)),
          );
    }
    expect(steepest).toBeLessThan(0.08);
  });

  it('is the same on every visit, and another one everywhere', () => {
    const before = JSON.stringify(plotAt(4, 9));
    // farther than it remembers
    for (let row = 0; row < 5000; row++) plotAt(100, row);
    expect(JSON.stringify(plotAt(4, 9))).toBe(before);
    const kinds = new Set(Array.from({length: 40}, (_, row) => JSON.stringify(plotAt(3, 50 + row).trees.length)));
    expect(kinds.size).toBeGreaterThan(1);
  });

  it('finds the house of a lot from any place in it', () => {
    for (const house of PLACES.flatMap(([street, row]) => housesOf(street, row))) {
      expect(houseNear(house.x, house.z).id).toBe(house.id);
      const {x, z} = doorstep(house, 6.4);
      expect(houseNear(x, z).id).toBe(house.id);
    }
  });

  it('puts whoever stands in a wall outside of it, on the nearest side', () => {
    for (const house of PLACES.flatMap(([street, row]) => housesOf(street, row))) {
      const at = {x: house.x + 1.5, z: house.z + 3};
      expect(insideHouse(at.x, at.z).depth).toBeGreaterThan(0);
      expect(keepOut(at, 0.4)).toBe(true);
      expect(insideHouse(at.x, at.z, 0.4).depth).toBeLessThan(1e-9);
    }
  });

  it('keeps the steps of every house clear', () => {
    for (const [street, row] of PLACES)
      for (let i = 0; i < 120; i++) {
        const {x, z} = doorstep(houseAt(street, i % 2 ? 1 : -1, row - i), 6.4);
        expect(isBlocked(x, z, 0.5)).toBe(false);
      }
  });

  it('goes over the street from each stop to the next, always farther up', () => {
    let stop = houseAt(0, 1, 0);
    for (let i = 0; i < 200; i++) {
      const next = nextStop(stop);
      expect(next.side).toBe(-stop.side);
      const way = stop.z - next.z;
      expect(way).toBeGreaterThan(8);
      expect(way).toBeLessThan(50);
      stop = next;
    }
  });

  it('sees what stands between two places', () => {
    const wagon = plotAt(-1, 0).wagons[0]!;
    expect(inTheWay(wagon.x - 5, wagon.z, wagon.x + 5, wagon.z)).toBe(true);
    expect(inTheWay(0, 30, 0.5, 26)).toBe(false);
  });
});
