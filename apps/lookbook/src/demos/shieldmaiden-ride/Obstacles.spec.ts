import {describe, expect, it} from 'vitest';
import {Obstacles} from './Obstacles';

describe('Obstacles', () => {
  const obstacles = new Obstacles();
  obstacles.add(15.5, 0, 1);

  it('leaves a free place alone', () => {
    const place = {x: 0, z: 0};
    expect(obstacles.pushOut(place, 0.5)).toBe(false);
    expect(place).toEqual({x: 0, z: 0});
  });

  it('pushes a place out to the rim, across the border of a cell as well', () => {
    const place = {x: 16.4, z: 0};
    expect(obstacles.pushOut(place, 0.5)).toBe(true);
    expect(place.x).toBeCloseTo(17);
  });

  it('finds a way out of the very middle', () => {
    const place = {x: 15.5, z: 0};
    obstacles.pushOut(place, 0.5);
    expect(Math.hypot(place.x - 15.5, place.z)).toBeCloseTo(1.5);
  });

  it('forgets a circle once its square is gone', () => {
    const wood = new Obstacles();
    const felled = wood.add(3, 3, 1);
    wood.add(5, 3, 1);
    wood.remove(felled);
    expect(wood.pushOut({x: 3, z: 2.9}, 0.5)).toBe(false);
    expect(wood.pushOut({x: 5, z: 2.9}, 0.5)).toBe(true);
  });
});
