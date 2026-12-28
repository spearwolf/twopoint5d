import {describe, expect, it} from 'vitest';
import {forceOf, reachOfJump} from './moves';
import {ROOFS} from './plan';

const KITE = {speed: 3.5, jump: 6.5, gravity: 17.5, sail: 14};
const street = ROOFS[1].left - ROOFS[0].right;

describe('forceOf()', () => {
  it('is 1 in still air, nearly twice as much with a storm and half against it', () => {
    expect(forceOf(0)).toBe(1);
    expect(forceOf(1)).toBeCloseTo(1.9);
    expect(forceOf(-1)).toBeCloseTo(0.5);
  });
});

describe('reachOfJump()', () => {
  it('falls short of the street in still air', () => {
    expect(reachOfJump(KITE, 0)).toBeLessThan(street);
  });

  it('carries over the street with a gust from behind', () => {
    expect(reachOfJump(KITE, 0.6)).toBeGreaterThan(street);
  });

  it('comes to nothing against a storm', () => {
    expect(reachOfJump(KITE, -0.8)).toBeLessThan(0.1);
  });
});
