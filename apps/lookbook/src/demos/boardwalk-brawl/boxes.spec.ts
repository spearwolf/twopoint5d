import type {FrameBasedAnimationInfo} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';
import {bodyBox, boxesMeet, keyFrameOf, reachBox} from './boxes';

type Frame = FrameBasedAnimationInfo['frames'][number];

// a canvas of 100 × 100, the feet on the bottom left corner of the pixel (40, 89)
const frame = {
  data: {
    frame: {x: 0, y: 0, w: 70, h: 60},
    spriteSourceSize: {x: 20, y: 30, w: 70, h: 60},
    sourceSize: {w: 100, h: 100},
    duration: 90,
    index: 0,
    slices: {
      pivot: {bounds: {x: 40, y: 89, w: 1, h: 1}, pivot: {x: 0, y: 0}},
      body: {bounds: {x: 30, y: 40, w: 24, h: 50}},
    },
  },
} as unknown as Frame;

describe('boxes', () => {
  it('reads the body off its slice, seen from the pivot', () => {
    expect(bodyBox(frame, 2, false)).toEqual({left: -20, right: 28, bottom: 0, top: 100});
  });

  it('mirrors the body with the facing', () => {
    expect(bodyBox(frame, 2, true)).toEqual({left: -28, right: 20, bottom: 0, top: 100});
  });

  it('reads the reach off the trim: from the pivot to the end of the fist, in the upper half, on the side it faces', () => {
    expect(reachBox(frame, 1, false)).toEqual({left: 0, right: 50, bottom: 30, top: 60});
    expect(reachBox(frame, 1, true)).toEqual({left: -50, right: 0, bottom: 30, top: 60});
  });

  it('refuses a frame of another packer, and one without the slices', () => {
    expect(() => bodyBox({data: {frame: {}}} as unknown as Frame, 1, false)).toThrow('Aseprite');
    expect(() => bodyBox(undefined, 1, false)).toThrow('Aseprite');
  });

  it('takes the frame held longest for the key frame', () => {
    expect(keyFrameOf({durations: [0.05, 0.05, 0.16, 0.08]})).toBe(2);
    expect(keyFrameOf({durations: undefined})).toBe(0);
  });

  it('tells whether two boxes meet where they stand', () => {
    const box = {left: -10, right: 10, bottom: 0, top: 50};
    expect(boxesMeet(box, 0, 0, box, 19, 0)).toBe(true);
    expect(boxesMeet(box, 0, 0, box, 20, 0)).toBe(false);
    expect(boxesMeet(box, 0, 0, box, 0, 51)).toBe(false);
  });
});
