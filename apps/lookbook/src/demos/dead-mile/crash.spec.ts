import {describe, expect, it} from 'vitest';
import {type Contact, reachOf, touches} from './crash';

const out: Contact = {nx: 0, nz: 0, depth: 0};
const block = {x: 10, z: 20, yaw: 0, halfX: 1, halfZ: 3};

describe('touches()', () => {
  it('answers false for a circle that does not reach the block', () => {
    expect(touches(block, 12.1, 20, 1, out)).toBe(false);
  });

  it('pushes a circle at a side straight out of it', () => {
    expect(touches(block, 11.5, 21, 1, out)).toBe(true);
    expect(out.nx).toBeCloseTo(1);
    expect(out.nz).toBeCloseTo(0);
    expect(out.depth).toBeCloseTo(0.5);
  });

  it('turns with the block, as `rotation.y` turns it', () => {
    // a quarter turn: its long side lies along x now
    const turned = {...block, yaw: Math.PI / 2};
    expect(touches(turned, 12.5, 20, 0.4, out)).toBe(true);
    expect(touches(turned, 10, 22, 0.4, out)).toBe(false);
    expect(touches(turned, 10, 21.2, 0.4, out)).toBe(true);
    expect(out.nx).toBeCloseTo(0);
    expect(out.nz).toBeCloseTo(1);
  });

  it('lets a circle whose middle is inside leave through the nearest side', () => {
    expect(touches(block, 9.2, 20, 1, out)).toBe(true);
    expect(out.nx).toBeCloseTo(-1);
    expect(out.depth).toBeCloseTo(1.2);
    expect(touches(block, 9.2 - out.depth, 20, 1, {...out})).toBe(false);
  });

  it('holds the block in a circle of reachOf(), whatever way it is turned', () => {
    expect(reachOf({halfX: 3, halfZ: 4})).toBe(5);
  });
});
