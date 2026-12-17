import {describe, expect, test} from 'vitest';

import {areaOf, FLOATS, outside, readCut, rectangleAreaOf} from '../../testing/hullFixtures.js';
import {seeded} from '../../testing/impostorFixtures.js';
import {cutHull} from './cutHull.js';

const cut = (mask: Uint8Array, size: number) => {
  const out = new Float32Array(FLOATS).fill(NaN);
  cutHull(mask, size, out, 0);
  return out;
};

const maskOf = (size: number, isSet: (x: number, y: number) => boolean): Uint8Array =>
  Uint8Array.from({length: size * size}, (_, n) => (isSet(n % size, Math.floor(n / size)) ? 255 : 0));

/** One to five discs, which may touch, overlap or leave rows empty between them. */
const makeBlob = (seed: number, size: number): Uint8Array => {
  const random = seeded(seed);
  const discs = Array.from({length: 1 + Math.floor(random() * 5)}, () => [
    random() * size,
    random() * size,
    (0.01 + random() * random() * 0.3) * size,
  ]) as [number, number, number][];
  return maskOf(size, (x, y) => discs.some(([cx, cy, r]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= Math.max(r, 1)));
};

const trunkWithCrown = maskOf(
  64,
  (x, y) => (y >= 4 && y < 20 && Math.abs(x - 32) < 28 - y) || (y >= 20 && y < 60 && x >= 30 && x < 34),
);

const MASKS: [string, Uint8Array, number][] = [
  ...Array.from({length: 200}, (_, k): [string, Uint8Array, number] => {
    const size = [64, 64, 40, 100][k % 4]!;
    return [`blob ${k} in ${size} rows`, makeBlob(k + 1, size), size];
  }),
  ['a diagonal one cell wide', maskOf(64, (x, y) => x === y), 64],
  ['a full mask', maskOf(64, () => true), 64],
  ['a single cell', maskOf(64, (x, y) => x === 20 && y === 41), 64],
  ['a single cell in the last corner', maskOf(64, (x, y) => x === 63 && y === 63), 64],
  ['fewer rows than bands', maskOf(64, (x, y) => y >= 30 && y < 35 && Math.abs(x - 2 * y) < 5), 64],
  ['two rows far apart', maskOf(64, (x, y) => (y === 3 && x < 5) || (y === 60 && x > 50)), 64],
  ['a cross', maskOf(64, (x, y) => Math.abs(x - 32) < 2 || Math.abs(y - 32) < 2), 64],
  ['a trunk with a crown', trunkWithCrown, 64],
];

describe('cutHull()', () => {
  test('covers every set cell', () => {
    for (const [name, mask, size] of MASKS) {
      const out = cut(mask, size);
      let worst = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (mask[y * size + x] === 0) continue;
          // the ends run straight and the edges of a cell upright, so its corners speak for all of it
          for (const row of [y, y + 1]) {
            for (const column of [x, x + 1]) {
              worst = Math.max(worst, outside(out, 0, (2 * column) / size - 1, 1 - (2 * row) / size));
            }
          }
        }
      }
      expect(worst, name).toBeLessThan(1e-6);
    }
  });

  test('is never larger than the tight rectangle, which it hands out too', () => {
    for (const [name, mask, size] of MASKS) {
      const result = readCut(cut(mask, size));
      const cells = Array.from(mask.keys()).filter((n) => mask[n] !== 0);
      const columns = cells.map((n) => n % size);
      const rows = cells.map((n) => Math.floor(n / size));
      const {rectangle} = result;
      expect(rectangle.top, name).toBeCloseTo(1 - (2 * Math.min(...rows)) / size, 6);
      expect(rectangle.bottom, name).toBeCloseTo(1 - (2 * (Math.max(...rows) + 1)) / size, 6);
      expect(rectangle.left, name).toBeCloseTo((2 * Math.min(...columns)) / size - 1, 6);
      expect(rectangle.right, name).toBeCloseTo((2 * (Math.max(...columns) + 1)) / size - 1, 6);
      expect(areaOf(result), name).toBeLessThanOrEqual(rectangleAreaOf(result) + 1e-6);
      for (const {left, right} of result.lines) {
        expect(left, name).toBeGreaterThanOrEqual(rectangle.left);
        expect(right, name).toBeLessThanOrEqual(rectangle.right);
        expect(left, name).toBeLessThanOrEqual(right);
      }
    }
  });

  test('the lines run from the top to the bottom, never back', () => {
    for (const [name, mask, size] of MASKS) {
      const {lines, rectangle} = readCut(cut(mask, size));
      expect(lines[0]!.y, name).toBe(rectangle.top);
      expect(lines.at(-1)!.y, name).toBe(rectangle.bottom);
      lines.slice(1).forEach(({y}, k) => {
        expect(y, name).toBeLessThanOrEqual(lines[k]!.y);
      });
      for (const {rest} of lines) expect(rest).toBe(0);
    }
  });

  test('an empty mask gives a strip without area and no NaN', () => {
    expect(cut(new Uint8Array(64 * 64), 64)).toEqual(new Float32Array(FLOATS));
  });

  test('leaves little beside the content of a trunk with a crown', () => {
    const content = trunkWithCrown.filter((v) => v !== 0).length / 64 ** 2;
    const result = readCut(cut(trunkWithCrown, 64));
    expect(areaOf(result)).toBeLessThan(content * 1.08);
    expect(rectangleAreaOf(result)).toBeGreaterThan(content * 3);
  });

  test('moves the lines to where the strip is smallest, not its rectangles', () => {
    // A diamond: eight rectangles leave a step at each line, the strip follows the slopes with few of them
    const diamond = maskOf(64, (x, y) => Math.abs(x - 31.5) + Math.abs(y - 31.5) < 30);
    const content = diamond.filter((v) => v !== 0).length / 64 ** 2;
    expect(areaOf(readCut(cut(diamond, 64)))).toBeLessThan(content * 1.05);
  });

  test('writes its own texels and no other', () => {
    const out = new Float32Array(FLOATS * 3).fill(7);
    cutHull(trunkWithCrown, 64, out, FLOATS);
    expect(out.subarray(FLOATS, 2 * FLOATS)).toEqual(cut(trunkWithCrown, 64));
    expect(out.filter((_, n) => n < FLOATS || n >= 2 * FLOATS)).toEqual(new Float32Array(2 * FLOATS).fill(7));
  });
});
