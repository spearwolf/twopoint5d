import {vec2} from 'three/tsl';
import {LinearFilter, LinearMipmapLinearFilter, RedFormat} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {ShadeMap, nearHalfFor} from './ShadeMap.js';

describe('ShadeMap', () => {
  it('a map follows on its texel grid', () => {
    const map = new ShadeMap(256, 16, 0);
    map.follow(10.3, -7.7, 16, 0);
    expect([map.centerX, map.centerZ]).toEqual([10.25, -7.75]);
    expect(map.camera.position.toArray()).toEqual([10.25, 100, -7.75]);

    const wide = new ShadeMap(256, 64, 0);
    wide.follow(10.3, -7.7, 64, 0);
    expect([wide.centerX, wide.centerZ]).toEqual([10.5, -7.5]);
  });

  it('a map moves only past its redraw distance', () => {
    const map = new ShadeMap(256, 16, 0);
    map.follow(0, 0, 16, 2);
    map.dirty = false;
    map.follow(1.9, 0, 16, 2);
    expect(map.centerX).toBe(0);
    expect(map.dirty).toBe(false);
    map.follow(2.1, 0, 16, 2);
    expect(map.centerX).toBe(2.125);
    expect(map.dirty).toBe(true);
  });

  it('the redraw distance is the camera\u2019s, not that of its place on the grid', () => {
    const map = new ShadeMap(256, 512, 0);
    map.follow(0, 0, 512, 64);
    map.dirty = false;
    // 63.9 snaps to 64 on a grid of 4, yet the camera is short of 64
    map.follow(63.9, 0, 512, 64);
    expect(map.centerX).toBe(0);
    expect(map.dirty).toBe(false);
    map.follow(64.1, 0, 512, 64);
    expect(map.centerX).toBe(64);
  });

  it('another half resizes at once and marks the map', () => {
    const map = new ShadeMap(256, 16, 0);
    map.follow(0, 0, 16, 4);
    map.dirty = false;
    map.follow(0, 0, 32, 4);
    expect(map.half).toBe(32);
    expect(map.camera.right).toBe(32);
    expect(map.camera.top).toBe(32);
    expect(map.dirty).toBe(true);
  });

  it('sees answers by the square and the reach', () => {
    const map = new ShadeMap(256, 16, 0);
    map.follow(0, 0, 16, 0);
    expect(map.sees(20, 0, 3)).toBe(false);
    expect(map.sees(18, 0, 3)).toBe(true);
    expect(map.sees(0, -19, 3)).toBe(true);
    expect(map.sees(0, -19.5, 3)).toBe(false);
  });

  it('covers answers by the part of the square read alone and the reach', () => {
    const map = new ShadeMap(256, 16, 0);
    map.follow(10, 0, 16, 0);
    // 0.7 of 16 is 11.2
    expect(map.covers(20, 0, 1)).toBe(true);
    expect(map.covers(20, 0, 1.3)).toBe(false);
    expect(map.covers(10, -10, 1)).toBe(true);
    expect(map.covers(10, -11, 1)).toBe(false);
    expect(map.covers(0, 0, 1.3)).toBe(false);
  });

  it('follow answers whether the map moved or changed its size', () => {
    const map = new ShadeMap(256, 16, 0);
    expect(map.follow(1.9, 0, 16, 2)).toBe(false);
    expect(map.follow(2.1, 0, 16, 2)).toBe(true);
    expect(map.follow(2.1, 0, 32, 2)).toBe(true);
    expect(map.follow(2.1, 0, 32, 2)).toBe(false);
  });

  it('the targets are made for their map', () => {
    const plain = new ShadeMap(64, 16, 0).target;
    expect(plain.texture.generateMipmaps).toBe(true);
    expect(plain.texture.minFilter).toBe(LinearMipmapLinearFilter);
    expect(plain.texture.format).toBe(RedFormat);
    expect(plain.depthBuffer).toBe(false);

    const multi = new ShadeMap(64, 16, 4).target;
    expect(multi.samples).toBe(4);
    expect(multi.texture.generateMipmaps).toBe(false);
    expect(multi.texture.minFilter).toBe(LinearFilter);
  });

  it('builds the nodes that read and fade the map', () => {
    const map = new ShadeMap(64, 16, 0);
    expect(map.read(vec2(1, 2)).isNode).toBe(true);
    expect(map.weight(vec2(1, 2), 0.7, 0.95).isNode).toBe(true);
  });

  it('dispose releases the target', () => {
    const map = new ShadeMap(64, 16, 0);
    const onDispose = vi.fn();
    map.target.addEventListener('dispose', onDispose);
    map.dispose();
    expect(onDispose).toHaveBeenCalledTimes(1);
  });
});

describe('nearHalfFor', () => {
  it('reaches the camera in powers of two of nearHalf', () => {
    expect(nearHalfFor(10, 16, 16, 512)).toBe(16);
    expect(nearHalfFor(17, 16, 16, 512)).toBe(32);
    expect(nearHalfFor(100, 16, 16, 512)).toBe(128);
    expect(nearHalfFor(1000, 16, 16, 512)).toBe(512);
    expect(nearHalfFor(-5, 16, 16, 512)).toBe(16);
  });

  it('a camera hovering at a step keeps the near map\u2019s size', () => {
    expect(nearHalfFor(33, 32, 16, 512)).toBe(64);
    expect(nearHalfFor(30, 64, 16, 512)).toBe(64);
    expect(nearHalfFor(27, 64, 16, 512)).toBe(32);
  });
});
