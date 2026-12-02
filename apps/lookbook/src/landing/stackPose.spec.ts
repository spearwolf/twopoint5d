import {describe, expect, it} from 'vitest';
import {LAYERS, poseFromPointer, swayAt, swayTakesOver, swipeTurns} from './stackPose.js';

describe('the pose of the layer stack under the pointer', () => {
  it('turns the stack furthest away at the top left of the box', () => {
    expect(poseFromPointer(0, 0)).toEqual({ry: -85, rx: 28});
  });

  it('turns it towards the visitor at the bottom right of the box', () => {
    expect(poseFromPointer(1, 1)).toEqual({ry: 10, rx: -12});
  });

  it('runs linearly in between', () => {
    const pose = poseFromPointer(0.5, 0.5);
    expect(pose.ry).toBeCloseTo(-37.5, 10);
    expect(pose.rx).toBeCloseTo(8, 10);
  });
});

describe('the sway of the layer stack', () => {
  it('starts at its middle pose', () => {
    expect(swayAt(0)).toEqual({ry: -38, rx: 8});
  });

  it('swings ry by 24 degrees and rx by 6 at their peaks', () => {
    expect(swayAt(Math.PI / 2 / 0.7).ry).toBeCloseTo(-14, 10);
    expect(swayAt(Math.PI / 2 / 0.45).rx).toBeCloseTo(14, 10);
  });
});

describe('a swipe that turns the stack', () => {
  it('turns once it runs more than 8 pixels across and more across than down', () => {
    expect(swipeTurns(20, 5)).toBe(true);
    expect(swipeTurns(-20, 5)).toBe(true);
  });

  it('leaves a swipe down to the scroll of the page', () => {
    expect(swipeTurns(5, 20)).toBe(false);
  });

  it('waits until it has run more than 8 pixels across', () => {
    expect(swipeTurns(6, 0)).toBe(false);
    expect(swipeTurns(8, 0)).toBe(false);
  });
});

describe('the layers of the stack', () => {
  it('names the four planes and their depths, back to front', () => {
    expect(LAYERS).toEqual([
      {file: 'sky.png', z: -210},
      {file: 'city-far.png', z: -120},
      {file: 'city-near.png', z: -30},
      {file: 'critter.aseprite', z: 70},
    ]);
  });

  it('lists them strictly back to front', () => {
    for (let i = 1; i < LAYERS.length; i++) expect(LAYERS[i]!.z).toBeGreaterThan(LAYERS[i - 1]!.z);
  });
});

describe('when the sway takes over', () => {
  it('waits for the idle time after the last input', () => {
    expect(swayTakesOver(11.9, 10, false, 2)).toBe(false);
    expect(swayTakesOver(12, 10, false, 2)).toBe(true);
  });

  it('never takes over while a mouse hovers the canvas, however long it rests', () => {
    expect(swayTakesOver(1000, 10, true, 2)).toBe(false);
  });

  it('starts swaying at once when nothing was ever touched', () => {
    expect(swayTakesOver(0, Number.NEGATIVE_INFINITY, false, 2)).toBe(true);
  });
});
