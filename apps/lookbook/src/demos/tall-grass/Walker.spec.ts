import {describe, expect, it} from 'vitest';
import {plotAt} from './plan';
import {HANDLE, turnBetween, Walker} from './Walker';

const still = {x: 0, z: 0, run: false, crouch: false};
const go = (walker: Walker, wish: Partial<typeof still>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) walker.update({...still, ...wish}, 1 / 60);
};

describe('Walker', () => {
  it('walks, runs and creeps at a pace of its own, and stops', () => {
    const walker = new Walker(0, 40);
    go(walker, {z: -1}, 1);
    expect(walker.stance).toBe('walk');
    const walked = walker.speed;
    go(walker, {z: -1, run: true}, 1);
    expect(walker.stance).toBe('run');
    expect(walker.speed).toBeGreaterThan(walked * 2);
    go(walker, {z: -1, crouch: true}, 1);
    expect(walker.stance).toBe('creep');
    expect(walker.speed).toBeLessThan(walked);
    go(walker, {crouch: true}, 1);
    expect(walker.stance).toBe('crouch');
  });

  it('goes around a wagon, not through it', () => {
    const wagon = plotAt(0, -2).wagons[0]!;
    const walker = new Walker(wagon.x + 0.3, wagon.z + 8);
    for (let t = 0; t < 8; t += 1 / 60) {
      walker.update({...still, z: -1}, 1 / 60);
      expect(Math.hypot(walker.x - wagon.x, walker.z - wagon.z)).toBeGreaterThan(1.1);
    }
  });

  it('takes the mower when it stands beside it, and pushes it ahead', () => {
    const walker = new Walker(0, 40);
    Object.assign(walker.mower, {x: 9, z: 40});
    walker.handle();
    expect(walker.mower.held).toBe(false);
    Object.assign(walker.mower, {x: 1, z: 39, yaw: Math.PI});
    walker.handle();
    go(walker, {z: -1}, 2);
    expect(walker.stance).toBe('push');
    expect(Math.hypot(walker.mower.x - walker.x, walker.mower.z - walker.z)).toBeCloseTo(HANDLE);
    expect(walker.mower.z).toBeLessThan(walker.z);
    walker.handle();
    expect(walker.mower.held).toBe(false);
  });

  it('lies where it was pulled down until it is placed anew', () => {
    const walker = new Walker(0, 40);
    walker.down = 0;
    go(walker, {z: -1}, 1);
    expect(walker.isDown).toBe(true);
    expect(walker.z).toBe(40);
    walker.place(1, 2, 0);
    expect(walker.isDown).toBe(false);
  });

  it('turns the short way round', () => {
    expect(turnBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(turnBetween(0.2, 0.1)).toBeCloseTo(-0.1);
  });
});
