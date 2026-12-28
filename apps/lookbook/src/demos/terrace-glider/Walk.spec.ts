import {beforeEach, describe, expect, test} from 'vitest';
import {Walk} from './Walk';

const ground = (height: (x: number, z: number) => number, level = 1) => ({height, level: () => level});
const flat = ground(() => 0);

describe('Walk', () => {
  let walk: Walk;
  const go = (seconds: number, towards: number | undefined, land = flat) => {
    for (let t = 0; t < seconds; t += 1 / 60) walk.step(1 / 60, towards, land);
  };

  beforeEach(() => {
    walk = new Walk();
  });

  test('falls out of the air, tells how hard it landed and stands', () => {
    const landings: number[] = [];
    walk.onLand = (speed) => landings.push(speed);
    walk.drop(0, 20, 0, 0, 0, 0);
    go(3, undefined);
    expect(walk.standing).toBe(true);
    expect(walk.y).toBe(0);
    expect(landings).toHaveLength(1);
    expect(landings[0]).toBeGreaterThan(20);
  });

  test('runs where it is sent, and stays on a slope that falls away', () => {
    const slope = ground((_x, z) => -z * 0.4);
    go(3, 0, slope);
    expect(walk.z).toBeGreaterThan(15);
    expect(walk.standing).toBe(true);
    expect(walk.y).toBeCloseTo(-walk.z * 0.4, 5);
  });

  test('is stopped by the wall of a terrace and slides along it', () => {
    const wall = ground((_x, z) => (z > 5 ? 6 : 0));
    go(4, Math.PI / 4, wall);
    expect(walk.z).toBeLessThanOrEqual(5);
    expect(walk.x).toBeGreaterThan(10);
  });

  test('gets no hold where the ground is too steep to climb', () => {
    go(
      2,
      0,
      ground((_x, z) => z * 2, 0.45),
    );
    expect(walk.z).toBe(0);
  });

  test('jumps from its feet only', () => {
    walk.jump();
    go(0.2, undefined);
    const rise = walk.rise;
    walk.jump();
    expect(walk.rise).toBe(rise);
    expect(walk.y).toBeGreaterThan(1);
  });
});
