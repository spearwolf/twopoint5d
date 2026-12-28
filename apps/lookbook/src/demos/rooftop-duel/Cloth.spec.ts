import {describe, expect, it} from 'vitest';
import {Cloth} from './Cloth';

const STILL = (_x: number, _z: number, air: {x: number; y: number; z: number}) => {
  air.x = air.y = air.z = 0;
};

const banner = (options = {}) => {
  const cloth = new Cloth({columns: 3, rows: 10, width: [0.1, 0.3], length: 2, drag: 3, ...options});
  cloth.hold(-0.05, 3, 0, 0.05, 3, 0);
  cloth.drop();
  return cloth;
};

/** the middle of the lowest row */
const end = ({points, columns, rows}: Cloth) => {
  const at = ((rows - 1) * columns + (columns >> 1)) * 3;
  return {x: points[at] ?? 0, y: points[at + 1] ?? 0, z: points[at + 2] ?? 0};
};

const run = (cloth: Cloth, seconds: number, air = STILL) => {
  for (let t = 0; t < seconds; t += 1 / 60) cloth.update(1 / 60, air);
};

describe('Cloth', () => {
  it('hangs down from its upper edge in still air', () => {
    const cloth = banner();
    run(cloth, 6);
    expect(end(cloth).x).toBeCloseTo(0, 1);
    expect(end(cloth).y).toBeGreaterThan(0.85);
    expect(end(cloth).y).toBeLessThan(1.3);
  });

  it('of one column is a rope: it hangs to its full length and streams to it', () => {
    const rope = banner({columns: 1});
    run(rope, 6);
    expect(end(rope).x).toBeCloseTo(-0.05, 1);
    expect(end(rope).y).toBeCloseTo(1, 1);
    run(rope, 4, (_x, _z, air) => {
      air.x = 18;
      air.y = air.z = 0;
    });
    expect(end(rope).x).toBeGreaterThan(1.7);
    expect(Math.hypot(end(rope).x, end(rope).y - 3)).toBeLessThan(2.15);
  });

  it('streams with the wind and grows no longer in it', () => {
    const cloth = banner();
    run(cloth, 4, (_x, _z, air) => {
      air.x = 18;
      air.y = air.z = 0;
    });
    const {x, y} = end(cloth);
    expect(x).toBeGreaterThan(1.6);
    expect(Math.hypot(x, y - 3)).toBeLessThan(2.3);
  });

  it('is held where it is tied, whatever blows', () => {
    const cloth = banner();
    run(cloth, 1, (_x, _z, air) => {
      air.x = 30;
      air.y = 10;
      air.z = 0;
    });
    expect([...cloth.points.subarray(0, 3)]).toEqual([-0.05, 3, 0].map(Math.fround));
  });

  it('falls through no floor', () => {
    const cloth = banner({floor: 2});
    run(cloth, 2);
    for (let i = 1; i < cloth.points.length; i += 3) expect(cloth.points[i]).toBeGreaterThan(1.9);
  });

  it('takes a long frame in few steps and stays in one piece', () => {
    const cloth = banner();
    cloth.update(5, STILL);
    run(cloth, 4);
    for (const value of cloth.points) expect(Number.isFinite(value)).toBe(true);
    expect(end(cloth).y).toBeGreaterThan(0.85);
  });
});
