import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {BOO_LIDS, BOO_MOUTH, IDLE_LIDS, IDLE_MOUTH} from './beastMood.js';
import {BOO_SECONDS, gazeAt, secondsOf, wanderingGaze} from './creatureMood.js';
import {BOO_JAWS, IDLE_JAWS} from './gulperMood.js';

const cellsOf = (creature: string) =>
  JSON.parse(readFileSync(new URL(`../../public/assets/${creature}/face.json`, import.meta.url), 'utf8')).frames;

describe('the beats of a face', () => {
  it('last as long as the clip of a boo', () => {
    for (const beats of [BOO_LIDS, BOO_MOUTH, BOO_JAWS]) expect(secondsOf(beats)).toBeCloseTo(BOO_SECONDS, 6);
  });

  it('keep the lids and the mouth of the beast in step', () => {
    expect(secondsOf(IDLE_MOUTH)).toBeCloseTo(secondsOf(IDLE_LIDS), 6);
  });

  it.each([
    ['beast', [IDLE_LIDS, IDLE_MOUTH, BOO_LIDS, BOO_MOUTH]],
    ['gulper', [IDLE_JAWS, BOO_JAWS]],
  ])('show cells the sheet of the %s has, each for some time', (creature, beats) => {
    const cells = cellsOf(creature);
    for (const [cell, seconds] of beats.flat()) {
      expect(cells).toHaveProperty(cell);
      expect(seconds, cell).toBeGreaterThan(0);
    }
  });
});

describe('the gaze', () => {
  it('wanders within its circle, the same way every time, and comes back to the viewer', () => {
    let atViewer = 0;
    for (let t = 0; t < 60; t += 0.5) {
      const {x, y} = wanderingGaze(t, {x: 9, y: 9});
      expect(Math.hypot(x, y)).toBeLessThanOrEqual(1);
      expect(wanderingGaze(t, {x: 0, y: 0})).toEqual({x, y});
      if (x === 0 && y === 0) atViewer++;
    }
    expect(atViewer).toBeGreaterThan(10);
  });

  it('follows a place near by in proportion, and one far off to the rim', () => {
    expect(gazeAt(50, 0, 100, {x: 0, y: 0})).toEqual({x: 0.5, y: 0});
    expect(gazeAt(0, 0, 100, {x: 1, y: 1})).toEqual({x: 0, y: 0});
    const far = gazeAt(-300, 400, 100, {x: 0, y: 0});
    expect(far.x).toBeCloseTo(-0.6, 9);
    expect(far.y).toBeCloseTo(0.8, 9);
  });
});
