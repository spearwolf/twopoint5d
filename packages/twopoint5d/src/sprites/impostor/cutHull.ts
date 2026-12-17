import {Vector3} from 'three/webgpu';
import {PICTURE_SHARE} from './impostorNodes.js';
import {cellDirection, decodeView, triangleIndex, viewBasis} from './octahedron.js';

/** The bands of a strip, one above the other. @internal */
export const HULL_BANDS = 8;

/** The texels of a cut: the lines between, above and below the bands, then the rectangle. @internal */
export const HULL_TEXELS = HULL_BANDS + 2;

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

// The cells along each side of the raster a picture is shrunk to, and of the one a cut is made from
const RASTER = 64;

// The nearest the camera comes, in radii from the centre of the object. The pictures are orthographic:
// what stands out towards a near camera lies farther from the middle of the sprite than they show it
const NEAREST_EYE = 6;

/** Weights of the corners of a triangle for points spread evenly over it, `steps` along each edge. */
function spreadOver(steps: number): [number, number, number][] {
  const weights: [number, number, number][] = [];
  for (let a = 0; a <= steps; a++) {
    for (let b = 0; b <= steps - a; b++) weights.push([a / steps, b / steps, (steps - a - b) / steps]);
  }
  return weights;
}

/**
 * The content of picture `(i, j)` as points in the space of the object, in radii from its centre, x, y
 * and z in turn. The picture is shrunk to the raster, a cell set when any of its texels is, and each
 * cell gives two points: at the least and at the greatest height of its texels over the plane of the
 * picture.
 */
function pointsOf(surface: Uint8Array, views: number, cellSize: number, i: number, j: number): Float32Array {
  const points = new Float32Array(RASTER * RASTER * 6);
  let count = 0;
  const [direction, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  viewBasis(cellDirection(views, i, j, direction), right, up);
  // below 1 for a picture smaller than the raster, whose texels take several cells then
  const step = cellSize / RASTER;
  const toRadii = 2 / (RASTER * PICTURE_SHARE);
  const put = (a: number, b: number, height: number) => {
    points[count++] = a * right.x + b * up.x + height * direction.x;
    points[count++] = a * right.y + b * up.y + height * direction.y;
    points[count++] = a * right.z + b * up.z + height * direction.z;
  };
  for (let row = 0; row < RASTER; row++) {
    for (let column = 0; column < RASTER; column++) {
      let least = Infinity;
      let greatest = -Infinity;
      for (let y = Math.floor(row * step); y < (row + 1) * step; y++) {
        for (let x = Math.floor(column * step); x < (column + 1) * step; x++) {
          const texel = ((j * cellSize + y) * views * cellSize + i * cellSize + x) * 4;
          const coverage = surface[texel + 3]!;
          if (coverage === 0) continue;
          const height = (2 * surface[texel + 2]!) / coverage - 1;
          least = Math.min(least, height);
          greatest = Math.max(greatest, height);
        }
      }
      if (least > greatest) continue;
      const a = (column + 0.5 - RASTER / 2) * toRadii;
      const b = (RASTER / 2 - row - 0.5) * toRadii;
      put(a, b, least);
      put(a, b, greatest);
    }
  }
  return points.slice(0, count);
}

/**
 * Marks in `mask` where `points` lie on the quad `right`, `up` of a sprite seen from `view`, for a
 * camera far away and for one at {@link NEAREST_EYE}. Beyond the quad nothing is drawn, so what lies
 * there is left out.
 */
function markPoints(points: Float32Array, view: Vector3, right: Vector3, up: Vector3, mask: Uint8Array): void {
  const half = RASTER / 2;
  const [rightX, rightY, rightZ] = [right.x * half, right.y * half, right.z * half];
  const [downX, downY, downZ] = [-up.x * half, -up.y * half, -up.z * half];
  const [nearX, nearY, nearZ] = [view.x / NEAREST_EYE, view.y / NEAREST_EYE, view.z / NEAREST_EYE];
  for (let p = 0; p < points.length; p += 3) {
    const x = points[p]!;
    const y = points[p + 1]!;
    const z = points[p + 2]!;
    const across = x * rightX + y * rightY + z * rightZ;
    const down = x * downX + y * downY + z * downZ;
    const nearer = 1 / (1 - (x * nearX + y * nearY + z * nearZ));
    const column = (half + across) | 0;
    const row = (half + down) | 0;
    if (((column | row) & -RASTER) === 0) mask[row * RASTER + column] = 1;
    const nearColumn = (half + across * nearer) | 0;
    const nearRow = (half + down * nearer) | 0;
    if (((nearColumn | nearRow) & -RASTER) === 0) mask[nearRow * RASTER + nearColumn] = 1;
  }
}

/** Sets in `grown` every set cell of `mask` and its eight neighbours. */
function growByOne(mask: Uint8Array, grown: Uint8Array): void {
  grown.fill(0);
  for (let row = 0; row < RASTER; row++) {
    for (let column = 0; column < RASTER; column++) {
      if (mask[row * RASTER + column] === 0) continue;
      for (let y = Math.max(row - 1, 0); y <= Math.min(row + 1, RASTER - 1); y++) {
        for (let x = Math.max(column - 1, 0); x <= Math.min(column + 1, RASTER - 1); x++) grown[y * RASTER + x] = 1;
      }
    }
  }
}

/**
 * The cuts of an impostor: one per triangle of neighbouring pictures, in the order of
 * {@link triangleIndex}, {@link HULL_TEXELS} texels each, as {@link cutHull} writes them, in radii on
 * the quad. A cut covers what the three pictures show from every direction in their triangle, from 6
 * radii on.
 *
 * The content is carried as points in space, not as outlines: the shader draws each part where its
 * depth says it stands.
 *
 * @param surface the RGBA texels of the surface texture, the top row first: the blue channel the depth
 *   times the coverage, the alpha the coverage
 * @internal
 */
export function cutImpostorHulls(surface: Uint8Array, views: number, cellSize: number): Float32Array<ArrayBuffer> {
  const pictures: Float32Array[] = [];
  for (let j = 0; j < views; j++) {
    for (let i = 0; i < views; i++) pictures.push(pointsOf(surface, views, cellSize, i, j));
  }

  // The directions a triangle is seen from, as weights of its corners. Between two of them a thin tip must
  // not move by more than the grown cell: the corners, the middles of the edges and the centre do for the
  // triangles of 12 pictures a side, wider ones take 15
  const few = views < 12 ? spreadOver(4) : [...spreadOver(2), [1 / 3, 1 / 3, 1 / 3] as const];
  const many = spreadOver(8);
  const squares = views - 1;
  const [view, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  const hulls = new Float32Array(HULL_TEXELS * 4 * 2 * squares * squares);
  const mask = new Uint8Array(RASTER * RASTER);
  const grown = new Uint8Array(RASTER * RASTER);
  for (let j = 0; j < squares; j++) {
    for (let i = 0; i < squares; i++) {
      // around the zenith the pictures roll against each other, the faster the closer to it
      const middle = (squares - 1) / 2;
      const atZenith = Math.abs(i - middle) < 2 && Math.abs(j - middle) < 2;
      for (const upper of [0, 1] as const) {
        mask.fill(0);
        for (const [a, b, c] of atZenith ? many : few) {
          const x = i + (upper ? a + b : b);
          const y = j + (upper ? a + c : c);
          viewBasis(decodeView((2 * x) / squares - 1, (2 * y) / squares - 1, view), right, up);
          markPoints(pictures[(j + upper) * views + i + upper]!, view, right, up, mask);
          markPoints(pictures[j * views + i + 1]!, view, right, up, mask);
          markPoints(pictures[(j + 1) * views + i]!, view, right, up, mask);
        }
        growByOne(mask, grown);
        cutHull(grown, RASTER, hulls, triangleIndex(views, i, j, upper) * HULL_TEXELS * 4);
      }
    }
  }
  return hulls;
}
