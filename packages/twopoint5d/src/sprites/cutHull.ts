import {describeValue} from '../utils/describeValue.js';
import {gridBase} from './GridBase.js';
import type {SpriteBase} from './SpriteBase.js';

/** The bands of a strip, one above the other. @internal */
export const HULL_BANDS = 8;

/** The texels of a cut: the lines between, above and below the bands, then the rectangle. @internal */
export const HULL_TEXELS = HULL_BANDS + 2;

/**
 * The part of a `checkKind` that every feature cutting a sprite to a strip shares, so that all refuse
 * another base in the same words: throws unless `base` is `gridBase({columns: 1, rows: 8})`, whose nine
 * lines the strip moves. @internal
 */
export function checkHullBase(base: SpriteBase | undefined): void {
  if (base === gridBase({columns: 1, rows: HULL_BANDS})) return;
  throw new Error(
    `needs the base gridBase({columns: 1, rows: ${HULL_BANDS}}), not ${describeValue(base?.name)} — build the kind on it: defineSprite({base: gridBase({columns: 1, rows: ${HULL_BANDS}}), features})`,
  );
}

// how many rows a line between two bands is tried away from where it lies, up and down
const FARTHEST_MOVE = 3;

/**
 * The least area `bands` rectangles one above the other need to cover every row from `top` to
 * `bottom`, by dynamic programming. Answers the lines between them, the first above `top`, the last
 * below `bottom`.
 */
function linesOfRectangles(
  left: Int32Array,
  right: Int32Array,
  size: number,
  top: number,
  bottom: number,
  bands: number,
): Int32Array {
  const stride = bottom - top + 1;
  // the area of the best `k` rectangles down to row `j`, and the row the last of them starts at
  const areas = new Float64Array((bands + 1) * stride).fill(Infinity);
  const starts = new Int32Array((bands + 1) * stride);
  areas[0] = 0;
  for (let j = 1; j < stride; j++) {
    let leftGap = size;
    let rightGap = size;
    for (let i = j - 1; i >= 0; i--) {
      leftGap = Math.min(leftGap, left[top + i]!);
      rightGap = Math.min(rightGap, right[top + i]!);
      const area = Math.max(size - leftGap - rightGap, 0) * (j - i);
      for (let k = 1; k <= bands; k++) {
        const sum = areas[(k - 1) * stride + i]! + area;
        if (sum < areas[k * stride + j]!) {
          areas[k * stride + j] = sum;
          starts[k * stride + j] = i;
        }
      }
    }
  }
  const lines = new Int32Array(bands + 1);
  for (let k = bands, j = bottom - top; k >= 0; k--) {
    lines[k] = top + j;
    j = starts[k * stride + j]!;
  }
  return lines;
}

/**
 * How far in the end of a line at row `at` may lie, so that the edge from there to the end `gap` of the
 * line `from` crosses no content: the edge passes every row edge between the two outside of it.
 *
 * ```
 *   from  ──●               gap
 *            \ ┌────
 *             \│ content     the corner that holds the edge back
 *   at   ──────●───────      the answer
 * ```
 */
function farthestEnd(gaps: Int32Array, from: number, gap: number, at: number): number {
  const step = Math.sign(at - from);
  let farthest = gaps[at]!;
  for (let row = from + step; row !== at; row += step) {
    farthest = Math.min(farthest, gap + ((gaps[row]! - gap) * (at - from)) / (row - from));
  }
  return farthest;
}

/**
 * The ends of `lines` on one side of the strip, as gaps to that side of the mask: as far in as they go
 * with all content of the bands left uncut. `gaps` holds the room at each edge between two rows.
 */
function placeEnds(gaps: Int32Array, lines: Int32Array, ends: Float64Array): void {
  const last = lines.length - 1;
  // upright at first, outside of every row of the two bands
  for (let k = 0; k <= last; k++) {
    let end = gaps[lines[k]!]!;
    for (let row = lines[Math.max(k - 1, 0)]! + 1; row < lines[Math.min(k + 1, last)]!; row++) end = Math.min(end, gaps[row]!);
    ends[k] = end;
  }
  // then each goes in as far as its neighbours allow, where they are
  for (let k = 0; k <= last; k++) {
    let end = Infinity;
    if (k > 0) end = farthestEnd(gaps, lines[k - 1]!, ends[k - 1]!, lines[k]!);
    if (k < last) end = Math.min(end, farthestEnd(gaps, lines[k + 1]!, ends[k + 1]!, lines[k]!));
    ends[k] = end;
  }
}

/**
 * Cuts the content of a mask into a strip of {@link HULL_BANDS} bands that covers every set cell and
 * little else, and writes it as {@link HULL_TEXELS} texels:
 *
 * ```
 *            left     right
 *   line 0     ┌───────┐        (y, left, right, 0), nine of them from the top down
 *             /  band 0 \
 *   line 1   ├───────────┤      two bands share both ends of the line between them
 *             \  band 1 /
 *   line 2     ├───────┤
 *   …
 *   last texel                  (top, left, right, bottom), the tight rectangle
 * ```
 *
 * Content of fewer rows than bands leaves the last lines lying on each other. An empty mask gives
 * zeros.
 *
 * @param mask `size × size` cells, the top row first, not 0 where there is content
 * @param out takes the cut from the float `offset` on: in [−1, 1] over the mask, y up
 * @internal
 */
export function cutHull(mask: Uint8Array, size: number, out: Float32Array, offset: number): void {
  // The gaps between the sides of the mask and the content, in cells: so both sides are one problem, more
  // is farther in, and a row without content has a gap as wide as the mask. First per row, then for the
  // edges between the rows, where the narrower of the two rows counts
  const left = new Int32Array(size).fill(size);
  const right = new Int32Array(size).fill(size);
  const leftEdges = new Int32Array(size + 1).fill(size);
  const rightEdges = new Int32Array(size + 1).fill(size);
  let top = size;
  let bottom = 0;
  let leftmost = size;
  let rightmost = size;
  for (let y = 0; y < size; y++) {
    let first = 0;
    while (first < size && mask[y * size + first] === 0) first++;
    if (first === size) continue;
    let last = size - 1;
    while (mask[y * size + last] === 0) last--;
    const rest = size - 1 - last;
    left[y] = first;
    right[y] = rest;
    leftEdges[y] = Math.min(leftEdges[y]!, first);
    rightEdges[y] = Math.min(rightEdges[y]!, rest);
    leftEdges[y + 1] = first;
    rightEdges[y + 1] = rest;
    leftmost = Math.min(leftmost, first);
    rightmost = Math.min(rightmost, rest);
    top = Math.min(top, y);
    bottom = y + 1;
  }

  out.fill(0, offset, offset + HULL_TEXELS * 4);
  if (bottom === 0) return;

  // a line among rows without content may have its ends pass each other, yet not leave the rectangle
  for (let row = top; row <= bottom; row++) {
    leftEdges[row] = Math.min(leftEdges[row]!, size - rightmost);
    rightEdges[row] = Math.min(rightEdges[row]!, size - leftmost);
  }

  const bands = Math.min(HULL_BANDS, bottom - top);
  const lines = linesOfRectangles(left, right, size, top, bottom, bands);
  const leftEnds = new Float64Array(bands + 1);
  const rightEnds = new Float64Array(bands + 1);
  // places the ends and answers twice the area of the strip
  const measure = (): number => {
    placeEnds(leftEdges, lines, leftEnds);
    placeEnds(rightEdges, lines, rightEnds);
    let area = 0;
    let above = 0;
    for (let k = 0; k <= bands; k++) {
      const width = Math.max(size - leftEnds[k]! - rightEnds[k]!, 0);
      if (k > 0) area += (above + width) * (lines[k]! - lines[k - 1]!);
      above = width;
    }
    return area;
  };

  // The lines are best for rectangles, and the strip has slopes: a line stays where it makes it smaller
  let least = measure();
  for (let moved = true; moved; ) {
    moved = false;
    for (let k = 1; k < bands; k++) {
      for (let move = -FARTHEST_MOVE; move <= FARTHEST_MOVE; move++) {
        const line = lines[k]!;
        if (line + move <= lines[k - 1]! || line + move >= lines[k + 1]!) continue;
        lines[k] = line + move;
        const area = measure();
        if (area < least) {
          least = area;
          moved = true;
        } else {
          lines[k] = line;
        }
      }
    }
  }
  measure();

  const scale = 2 / size;
  for (let k = 0; k <= HULL_BANDS; k++) {
    const line = Math.min(k, bands);
    const start = leftEnds[line]!;
    const end = size - rightEnds[line]!;
    // ends that have passed each other meet halfway: the line is a point
    const middle = (start + end) / 2;
    out[offset + k * 4] = 1 - lines[line]! * scale;
    out[offset + k * 4 + 1] = Math.min(start, middle) * scale - 1;
    out[offset + k * 4 + 2] = Math.max(end, middle) * scale - 1;
  }
  const rectangle = offset + (HULL_BANDS + 1) * 4;
  out[rectangle] = 1 - top * scale;
  out[rectangle + 1] = leftmost * scale - 1;
  out[rectangle + 2] = (size - rightmost) * scale - 1;
  out[rectangle + 3] = 1 - bottom * scale;
}
