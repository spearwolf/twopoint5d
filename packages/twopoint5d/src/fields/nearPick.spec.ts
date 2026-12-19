import {describe, expect, test} from 'vitest';

import {NearPick, reachOf} from './nearPick.js';

// objects on the x axis, radius 1 each unless given, every reach the same
const row = (xs: readonly number[], reach = 10, radius = 1) => {
  const count = xs.length;
  return {
    count,
    cx: Float32Array.from(xs),
    cy: new Float32Array(count),
    cz: new Float32Array(count),
    radius: new Float32Array(count).fill(radius),
    reach: new Float32Array(count).fill(reach),
    hidden: new Uint8Array(count),
  };
};

type Row = ReturnType<typeof row>;

const pickAt = (pick: NearPick, x: number, objects: Row, step = 1) => {
  pick.step = step;
  return pick.pick(
    {x, y: 0, z: 0},
    objects.count,
    objects.cx,
    objects.cy,
    objects.cz,
    objects.radius,
    objects.reach,
    objects.hidden,
  );
};

const nearOf = (pick: NearPick, count: number) => Array.from({length: count}, (_, i) => i).filter((i) => pick.near[i] === 1);
const enteredOf = (pick: NearPick) => Array.from(pick.entered.subarray(0, pick.enteredCount)).sort();
const leftOf = (pick: NearPick) => Array.from(pick.left.subarray(0, pick.leftCount)).sort();

describe('reachOf()', () => {
  test('reachOf() is meshDistance() over the radius, never below 6', () => {
    // meshDistance() of palm-grove/nearPalms.ts: (2r / (cellSize · 15/16)) · (height / 2 / tan(fov / 2)) / zoom, over r
    expect(reachOf(256, 50, 1080, 1)).toBeCloseTo(9.65, 2);
    expect(reachOf(256, 50, 1080, 4)).toBe(6);
  });
});

describe('NearPick', () => {
  test('near within reach, off beyond 1.1 times it', () => {
    const pick = new NearPick(4);
    const objects = row([5, 20]);
    const pickAtStep = (x: number) => pickAt(pick, x, objects, 0.5);

    expect(pickAtStep(0)).toBe(true);
    expect(nearOf(pick, 2)).toEqual([0]);
    expect(enteredOf(pick)).toEqual([0]);

    // object 0 at 10.5 = 1.05 · reach · radius: near already, it stays
    expect(pickAtStep(-5.5)).toBe(false);
    expect(nearOf(pick, 2)).toEqual([0]);
    // at 11.2 it leaves
    expect(pickAtStep(-6.2)).toBe(true);
    expect(nearOf(pick, 2)).toEqual([]);
    expect(leftOf(pick)).toEqual([0]);
    // on the way back, 10.5 is too far for an object that is off
    expect(pickAtStep(-5.5)).toBe(false);
    expect(nearOf(pick, 2)).toEqual([]);
  });

  test('the nearest limit win', () => {
    const pick = new NearPick(2);
    const objects = row([7, 1, 5, 3, 9]);

    expect(pickAt(pick, 0, objects)).toBe(true);
    expect(nearOf(pick, 5)).toEqual([1, 3]);

    expect(pickAt(pick, 8, objects)).toBe(true);
    expect(nearOf(pick, 5)).toEqual([0, 4]);
    expect(enteredOf(pick)).toEqual([0, 4]);
    expect(leftOf(pick)).toEqual([1, 3]);
  });

  test('a still camera picks nothing until it moved step or was invalidated', () => {
    const pick = new NearPick(4);
    const objects = row([5]);
    expect(pickAt(pick, 0, objects, 1)).toBe(true);

    // the object comes within reach, but the camera stands
    objects.cx[0] = 20;
    expect(pickAt(pick, 0, objects, 1)).toBe(false);
    expect(nearOf(pick, 1)).toEqual([0]);
    pick.invalidate();
    expect(pickAt(pick, 0, objects, 1)).toBe(true);
    expect(nearOf(pick, 1)).toEqual([]);

    objects.cx[0] = 9.5;
    // 0.9 is short of the step, 1 is not
    expect(pickAt(pick, 0.9, objects, 1)).toBe(false);
    expect(nearOf(pick, 1)).toEqual([]);
    expect(pickAt(pick, 1, objects, 1)).toBe(true);
    expect(nearOf(pick, 1)).toEqual([0]);
  });

  test('a hidden object is never near', () => {
    const pick = new NearPick(4);
    const objects = row([1, 2]);
    objects.hidden[0] = 1;
    expect(pickAt(pick, 0, objects)).toBe(true);
    expect(nearOf(pick, 2)).toEqual([1]);

    objects.hidden[1] = 1;
    pick.invalidate();
    expect(pickAt(pick, 0, objects)).toBe(true);
    expect(leftOf(pick)).toEqual([1]);
    expect(nearOf(pick, 2)).toEqual([]);
  });

  test('moveIndex() carries the flag', () => {
    const pick = new NearPick(4);
    const objects = row([1, 50, 2]);
    pickAt(pick, 0, objects);
    expect(nearOf(pick, 3)).toEqual([0, 2]);

    // object 0 is freed: object 2 takes its slot
    pick.moveIndex(2, 0);
    expect(nearOf(pick, 3)).toEqual([0]);
    // the last object freed in its own slot: its flag goes
    pick.moveIndex(0, 0);
    expect(nearOf(pick, 3)).toEqual([]);
    // an index the pick never reached is off
    pick.moveIndex(1000, 1);
    expect(pick.near[1]).toBe(0);
  });

  test('the arrays grow with count and the reach of each object counts', () => {
    const pick = new NearPick(100);
    const xs = Array.from({length: 40}, (_, i) => i);
    const objects = row(xs, 10);
    // only the first half reaches 20 radii
    objects.reach.fill(20, 0, 20);
    expect(pickAt(pick, 15, objects)).toBe(true);
    expect(pick.near.length).toBeGreaterThanOrEqual(40);
    // reach 20 for 0..19: every one of them; reach 10 for 20..39: those nearer than 10, 20..24
    expect(nearOf(pick, 40)).toEqual(Array.from({length: 25}, (_, i) => i));
  });
});
