import {describe, expect, test} from 'vitest';
import {at, gorge} from './gorge';
import {BLOCK, city, FLOOR, LANDS, LOT, STOREY, terraces, WALL} from './lands';
import {ridgesOf} from './ridges';

/** places spread over ten kilometres, the same on every run */
const PLACES = Array.from({length: 600}, (_, i) => [((i * 7919) % 10007) - 5000, ((i * 6101) % 9973) - 5000] as const);

describe('the gorge', () => {
  test('says how far its middle is: a step of that length leads there', () => {
    let found = 0;
    for (const [startX, startZ] of PLACES) {
      let [x, z] = [startX, startZ];
      if (Math.abs(gorge(x, z)) > 250) continue;
      for (let i = 0; i < 6; i++) {
        const off = gorge(x, z);
        x -= off * at.z;
        z += off * at.x;
      }
      if (Math.abs(gorge(x, z)) < 1) found++;
    }
    expect(found).toBeGreaterThan(50);
  });

  test('runs through all three lands at the same place, below their fields and houses', () => {
    let [x, z] = [0, 0];
    for (let i = 0; i < 6; i++) {
      const off = gorge(x, z);
      x -= off * at.z;
      z += off * at.x;
    }
    for (const land of Object.values(LANDS)) expect(land.heightAt(x, z)).toBeLessThan(1);
  });
});

describe('the lands', () => {
  test.each(Object.entries(LANDS))('%s answers the same finite height for a place, and three values of paint', (_name, land) => {
    const out = new Float32Array(4);
    for (const [x, z] of PLACES) {
      const height = land.heightAt(x, z);
      expect(Number.isFinite(height)).toBe(true);
      expect(Math.abs(height)).toBeLessThan(1500);
      expect(land.heightAt(x, z)).toBe(height);
      land.face(x, z, height, out);
      for (const value of out.subarray(0, 3)) expect(value).toBeGreaterThanOrEqual(-0.2);
      for (const value of out.subarray(0, 3)) expect(value).toBeLessThanOrEqual(1.2);
    }
  });

  test('a terrace is level but for its wall', () => {
    const out = new Float32Array(4);
    let level = 0;
    for (const [x, z] of PLACES) {
      terraces.face(x, z, 0, out);
      const storeys = terraces.bulk(x, z) / STOREY;
      const turn = storeys - Math.floor(storeys);
      if (out[2]! < 1 || turn > 1 - WALL || storeys < 2) continue;
      expect(terraces.heightAt(x, z)).toBeCloseTo(STOREY * Math.floor(storeys), 6);
      level++;
    }
    expect(level).toBeGreaterThan(50);
  });

  test('a house of the city is as high in every corner, and a whole number of floors', () => {
    for (const [x, z] of PLACES) {
      const [left, near] = [Math.floor(x / LOT) * LOT, Math.floor(z / LOT) * LOT];
      const height = city.heightAt(left, near);
      expect(height % FLOOR).toBeCloseTo(0, 6);
      expect(city.heightAt(left + LOT - 0.01, near + LOT - 0.01)).toBe(height);
    }
    expect(BLOCK % LOT).toBe(0);
  });

  test('a ridge towards the sun shades a place, open land does not', () => {
    const wall = {...terraces, bulk: (x: number) => (x < -100 ? 200 : 0)};
    const shade = ridgesOf(wall);
    expect(shade(-90, 0)).toBeGreaterThan(0.9);
    expect(shade(900, 0)).toBeLessThan(0.5);
  });
});
