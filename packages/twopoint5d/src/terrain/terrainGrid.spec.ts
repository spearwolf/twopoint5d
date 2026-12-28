import {describe, expect, test} from 'vitest';

import {gridAttributes, maxIndices, writeGrid} from './terrainGrid.js';

const never = () => false;

/** The triangles of a grid as their signed areas from above and their number, ground and skirts apart. */
const measure = (cells: number, stride: number, covered: (i: number, j: number) => boolean, blocks = 1) => {
  const {position} = gridAttributes(cells, 10);
  const index = new Uint32Array(maxIndices(cells / stride, blocks));
  const count = writeGrid(index, cells, stride, covered);
  let area = 0;
  let skirts = 0;
  const outwards: [x: number, z: number, nx: number, nz: number][] = [];
  for (let k = 0; k < count; k += 3) {
    const [a, b, c] = [0, 1, 2].map((i) => {
      const v = index[k + i]!;
      return [position.getX(v), position.getY(v), position.getZ(v)] as const;
    }) as unknown as [readonly number[], readonly number[], readonly number[]];
    const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!] as const;
    const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!] as const;
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as const;
    if (normal[1] !== 0) area += normal[1] / 2;
    else {
      skirts++;
      outwards.push([(a[0]! + b[0]! + c[0]!) / 3, (a[2]! + b[2]! + c[2]!) / 3, normal[0], normal[2]]);
    }
  }
  return {count, area, skirts, outwards};
};

describe('writeGrid()', () => {
  test.each([
    [8, 1],
    [8, 4],
  ])('covers a tile of %i cells drawn every %i, face up, with a skirt around it', (cells, stride) => {
    const {count, area, skirts, outwards} = measure(cells, stride, never);
    expect(area).toBeCloseTo(100, 4);
    expect(skirts).toBe(4 * (cells / stride) * 2);
    expect(count).toBe(maxIndices(cells / stride, 1));
    // the skirts face away from the middle
    for (const [x, z, nx, nz] of outwards) expect((x - 5) * nx + (z - 5) * nz).toBeGreaterThan(0);
  });

  test('leaves the cells covered out, with a skirt around the hole that faces into it', () => {
    const {area, skirts, outwards} = measure(8, 1, (i, j) => i >= 2 && i < 4 && j >= 2 && j < 4, 4);
    expect(area).toBeCloseTo(100 - 6.25, 4);
    expect(skirts).toBe((4 * 8 + 4 * 2) * 2);
    const hole = outwards.filter(([x, z]) => x > 0.1 && x < 9.9 && z > 0.1 && z < 9.9);
    expect(hole).toHaveLength(16);
    for (const [x, z, nx, nz] of hole) expect((3.75 - x) * nx + (3.75 - z) * nz).toBeGreaterThan(0);
  });

  test('a chequerboard of blocks fits the room maxIndices() names', () => {
    const {count} = measure(8, 1, (i, j) => ((i >> 1) + (j >> 1)) % 2 === 0, 4);
    expect(count).toBeLessThanOrEqual(maxIndices(8, 4));
  });
});
