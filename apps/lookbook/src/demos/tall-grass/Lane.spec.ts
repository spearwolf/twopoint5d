import {describe, expect, it} from 'vitest';
import {Lane} from './Lane';

describe('Lane', () => {
  it('leaves a point a step, not one a frame', () => {
    const lane = new Lane();
    for (let i = 0; i <= 100; i++) lane.tread(i * 0.1, 0, i);
    expect(lane.last).toBeGreaterThan(9);
    expect(lane.last).toBeLessThan(14);
  });

  it('is found by whoever crosses it, at its freshest point, and not once it is cold', () => {
    const lane = new Lane();
    for (let i = 0; i < 20; i++) lane.tread(i, 0, i);
    expect(lane.find(5, 1, 1.5, 0)).toBe(6);
    expect(lane.find(5, 4, 1.5, 0)).toBe(-1);
    expect(lane.find(5, 1, 1.5, 9)).toBe(-1);
  });

  it('forgets its oldest points and keeps the numbers of the others', () => {
    const lane = new Lane();
    for (let i = 0; i < 1000; i++) lane.tread(i, 0, i);
    expect(lane.at(10)).toBeUndefined();
    expect(lane.at(999)).toMatchObject({x: 999});
    lane.clear();
    expect(lane.at(999)).toBeUndefined();
    expect(lane.find(999, 0, 5, 0)).toBe(-1);
  });
});
