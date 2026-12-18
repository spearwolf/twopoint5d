import {describe, expect, it} from 'vitest';
import {meshDistance, NearPalms, type PalmSphere} from './nearPalms';

describe('meshDistance', () => {
  it('is where a texel of a cell of 128 covers 1.5 device pixels, for a palm of radius 5', () => {
    expect(meshDistance({radius: 5, cellSize: 128, fov: 40, height: 1080, zoom: 1.5})).toBeCloseTo(82.4, 0);
    expect(Math.abs(meshDistance({radius: 5, cellSize: 128, fov: 40, height: 1080, zoom: 1.5}) - 82.4)).toBeLessThan(0.2);
  });

  it('halves with twice the cell and doubles with twice the radius', () => {
    const at = {radius: 5, cellSize: 128, fov: 40, height: 1080, zoom: 1.5};
    expect(meshDistance({...at, cellSize: 256})).toBeCloseTo(meshDistance(at) / 2, 6);
    expect(meshDistance({...at, radius: 10})).toBeCloseTo(meshDistance(at) * 2, 6);
  });

  it('never lies nearer than 6 radii', () => {
    expect(meshDistance({radius: 5, cellSize: 512, fov: 90, height: 200, zoom: 2})).toBe(30);
  });
});

const row = (count: number, apart: number): PalmSphere[] =>
  Array.from({length: count}, (_, i) => ({x: i * apart, y: 5, z: 0, radius: 1}));

describe('NearPalms', () => {
  it('picks the palms whose middle lies nearer than reach × radius', () => {
    const near = new NearPalms([...row(5, 10), {x: 25, y: 5, z: 0, radius: 2}], 150);
    expect(near.update({x: 0, y: 5, z: 0}, 15)).toBe(true);
    // 0 and 10 by their radius of 1; 25 by its radius of 2
    expect([...near.near].sort()).toEqual([0, 1, 5]);
  });

  it('picks again only once the camera has moved 1 m', () => {
    const near = new NearPalms(row(5, 10), 150);
    near.update({x: 0, y: 5, z: 0}, 15);
    expect(near.update({x: 0.9, y: 5, z: 0}, 15)).toBe(false);
    expect([...near.near].sort()).toEqual([0, 1]);
    expect(near.update({x: 6, y: 5, z: 0}, 15)).toBe(true);
    expect([...near.near].sort()).toEqual([0, 1, 2]);
  });

  it('picks again at once when the reach changes, a resize or another zoom', () => {
    const near = new NearPalms(row(5, 10), 150);
    near.update({x: 0, y: 5, z: 0}, 15);
    expect(near.update({x: 0, y: 5, z: 0}, 25)).toBe(true);
    expect([...near.near].sort()).toEqual([0, 1, 2]);
  });

  it('says which palms came near and which went off with the last change', () => {
    const near = new NearPalms(row(5, 10), 150);
    near.update({x: 0, y: 5, z: 0}, 15);
    expect([...near.entered].sort()).toEqual([0, 1]);
    expect(near.left).toEqual([]);
    near.update({x: 20, y: 5, z: 0}, 15);
    expect([...near.entered].sort()).toEqual([2, 3]);
    expect(near.left).toEqual([0]);
  });

  it('answers false and changes nothing when a new pick finds the same palms', () => {
    const near = new NearPalms(row(5, 10), 150);
    near.update({x: 0, y: 5, z: 0}, 15);
    expect(near.update({x: 2, y: 5, z: 0}, 15)).toBe(false);
    expect([...near.entered].sort()).toEqual([0, 1]);
  });

  it('keeps to its limit, the nearest first', () => {
    const near = new NearPalms(row(10, 1), 3);
    near.update({x: 4.2, y: 5, z: 0}, 100);
    expect([...near.near].sort()).toEqual([3, 4, 5]);
  });
});
