import {HULL_BANDS, HULL_TEXELS} from '../sprites/impostor/cutHull.js';

/** The floats of one cut. */
export const FLOATS = HULL_TEXELS * 4;

/** A cut as it is read back: the lines from the top, and the rectangle. */
export const readCut = (out: Float32Array, offset = 0) => {
  const texel = (k: number) => out.subarray(offset + k * 4, offset + k * 4 + 4) as unknown as [number, number, number, number];
  const lines = Array.from({length: HULL_BANDS + 1}, (_, k) => {
    const [y, left, right, rest] = texel(k);
    return {y, left, right, rest};
  });
  const [top, left, right, bottom] = texel(HULL_BANDS + 1);
  return {lines, rectangle: {top, left, right, bottom}};
};

/** The area of the strip of a cut, as a share of the square. */
export const areaOf = ({lines}: ReturnType<typeof readCut>): number =>
  lines.slice(1).reduce((sum, b, k) => {
    const a = lines[k]!;
    return sum + ((a.right - a.left + b.right - b.left) / 2) * (a.y - b.y);
  }, 0) / 4;

/** The area of the rectangle of a cut, as a share of the square. */
export const rectangleAreaOf = ({rectangle: {top, left, right, bottom}}: ReturnType<typeof readCut>): number =>
  ((right - left) * (top - bottom)) / 4;

/** How far `(x, y)` lies outside the strip that starts at `o`, 0 inside. */
export const outside = (out: Float32Array, o: number, x: number, y: number): number => {
  let k = o;
  const last = o + (HULL_BANDS - 1) * 4;
  while (k < last && y < out[k + 4]!) k += 4;
  const [above, below] = [out[k]!, out[k + 4]!];
  const t = above > below ? Math.min(Math.max((above - y) / (above - below), 0), 1) : 0;
  const left = out[k + 1]! + (out[k + 5]! - out[k + 1]!) * t;
  const right = out[k + 2]! + (out[k + 6]! - out[k + 2]!) * t;
  return Math.max(left - x, x - right, y - out[o]!, out[o + HULL_BANDS * 4]! - y, 0);
};
