import {Sphere, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {meshDistance, NearPalms, nearMapHalf, type PalmSphere, sphereAround} from './nearPalms';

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
    // the palm at 15.5 m comes into reach 0.5 m ahead of the camera, but is not picked before 1 m
    const near = new NearPalms(
      [
        {x: 0, y: 5, z: 0, radius: 1},
        {x: 15.5, y: 5, z: 0, radius: 1},
      ],
      150,
    );
    near.update({x: 0, y: 5, z: 0}, 15);
    expect(near.update({x: 0.9, y: 5, z: 0}, 15)).toBe(false);
    expect([...near.near]).toEqual([0]);
    expect(near.update({x: 1.1, y: 5, z: 0}, 15)).toBe(true);
    expect([...near.near].sort()).toEqual([0, 1]);
  });

  it('lets a mesh palm go only beyond 1.1 times the reach, so that it does not flicker at the hand-over', () => {
    const near = new NearPalms(
      [
        {x: 10, y: 5, z: 0, radius: 1},
        {x: -10.6, y: 5, z: 0, radius: 1},
      ],
      150,
    );
    near.update({x: 1, y: 5, z: 0}, 10);
    expect([...near.near]).toEqual([0]);
    // 10.5 m off: within 1.1 times the reach it stays; the other palm, 10.1 m off, beyond the reach, does not come
    expect(near.update({x: -0.5, y: 5, z: 0}, 10)).toBe(false);
    expect([...near.near]).toEqual([0]);
    // 12 m off it goes, and the other, 8.6 m off, comes
    near.update({x: -2, y: 5, z: 0}, 10);
    expect([...near.near]).toEqual([1]);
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

describe('nearMapHalf', () => {
  it('is 32 m near the sand', () => {
    expect(nearMapHalf(2, 32, 600)).toBe(32);
  });

  it('grows to the next power of two as soon as the camera rises past a step, by several steps at once', () => {
    expect(nearMapHalf(32, 32, 600)).toBe(32);
    expect(nearMapHalf(33, 32, 600)).toBe(64);
    expect(nearMapHalf(100, 32, 600)).toBe(128);
  });

  it('shrinks only once the camera has sunk 15 % below the step, so that it does not flip at the step', () => {
    expect(nearMapHalf(30, 64, 600)).toBe(64);
    expect(nearMapHalf(27.3, 64, 600)).toBe(64);
    expect(nearMapHalf(27.1, 64, 600)).toBe(32);
    expect(nearMapHalf(60, 128, 600)).toBe(128);
    expect(nearMapHalf(54, 128, 600)).toBe(64);
    expect(nearMapHalf(20, 128, 600)).toBe(32);
  });

  it('is never wider than the far map', () => {
    expect(nearMapHalf(2000, 32, 600)).toBe(600);
    expect(nearMapHalf(500, 600, 600)).toBe(600);
    expect(nearMapHalf(430, 600, 600)).toBe(512);
  });
});

describe('sphereAround()', () => {
  it('answers the one sphere for one palm', () => {
    const s = sphereAround([{x: 3, y: 4, z: 5, radius: 2}], [0], new Sphere());
    expect(s.center.toArray()).toEqual([3, 4, 5]);
    expect(s.radius).toBe(2);
  });

  it('encloses every palm named, whole', () => {
    const palms = [
      {x: 0, y: 0, z: 0, radius: 1},
      {x: 10, y: 0, z: 0, radius: 1},
      {x: 50, y: 0, z: 50, radius: 9}, // not named
    ];
    const s = sphereAround(palms, [0, 1], new Sphere());
    expect(s.center.toArray()).toEqual([5, 0, 0]);
    expect(s.radius).toBeCloseTo(6);
  });

  it('is empty for no palm, whatever the target held', () => {
    const target = new Sphere(new Vector3(1, 1, 1), 4);
    expect(sphereAround([{x: 0, y: 0, z: 0, radius: 1}], [], target).isEmpty()).toBe(true);
  });
});
