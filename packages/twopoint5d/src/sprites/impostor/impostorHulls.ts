import {Vector3} from 'three/webgpu';
import {cutHull, HULL_TEXELS} from '../cutHull.js';
import {PICTURE_SHARE} from './impostorNodes.js';
import {decodeView, triangleIndex, viewBasis} from './octahedron.js';

// The cells along each side of the raster a picture is shrunk to, and of the one a cut is made from
const RASTER = 64;

// The nearest the camera comes, in radii from the centre of the object. The pictures are orthographic:
// what stands out towards a near camera lies farther from the middle of the sprite than they show it
const NEAREST_EYE = 6;

// Heights in a cell that lie no farther apart than this, a cell of the raster in radii, count as one, the
// middle between them. That is off by half a cell at most, along the view of the picture; the views of a
// triangle differ by 25° at most with 12 pictures a side, which leaves a fifth of a cell on the quad
const ONE_HEIGHT = 2 / RASTER;

// How far a point at the rim of the object, 1 radius from its centre, may move on the quad from one
// direction a triangle is seen from to the next, in cells of the raster, along the straight way between two
// corners. Halfway between two directions it is one cell from either then, and one cell is what the raster
// is grown by. The way is not straight everywhere: at the folds of the octahedron and close to the zenith
// single steps are up to twice as long. The room a strip has beside its content makes up for that. Only with
// 4 pictures a side, the fewest, a lone thin part seen from within 3° of the zenith misses it by up to 0.7 cells
const FARTHEST_STEP = 2;

// With an odd number of pictures a side the zenith is a picture itself, and a corner of six triangles. The
// roll jumps there, and even steps sample it too thinly: with 5 pictures a side a lone point at the rim
// missed its strip by up to 1.5 cells. Twice as many steps leave 0.5 of them, three times as many none
const ZENITH_STEPS = 3;

// The steps along each edge of a triangle for the first look at it, which tells the points that matter. Two,
// since the corners alone miss the fold of the octahedron that runs through the middle of some triangles
const FIRST_STEPS = 2;

// How far a point gets beyond the places the first look shows it at, as a share of the square of its way
// between two corners, in cells: an arc bulges over its chord. The most is 1/106, measured with 5 pictures a
// side right beside the zenith, for points at the rim and both cameras; with an even number it is 1/187
const BULGE = 1 / 96;

const [view, right, up] = [new Vector3(), new Vector3(), new Vector3()];

/** Turns {@link view}, {@link right} and {@link up} to the place `(x, y)` of a sheet, also between its pictures. */
function lookFrom(views: number, x: number, y: number): void {
  viewBasis(decodeView((2 * x) / (views - 1) - 1, (2 * y) / (views - 1) - 1, view), right, up);
}

/**
 * The content of picture `(i, j)` as points in the space of the object, in radii from its centre, x, y
 * and z in turn. The picture is shrunk to the raster, a cell set when any of its texels is, and each
 * cell gives two points: at the least and at the greatest height of its texels over the plane of the
 * picture, or one between them where they are next to each other.
 */
function pointsOf(surface: Uint8Array, views: number, cellSize: number, i: number, j: number): Float32Array {
  const points = new Float32Array(RASTER * RASTER * 6);
  let count = 0;
  lookFrom(views, i, j);
  // below 1 for a picture smaller than the raster, whose texels take several cells then
  const step = cellSize / RASTER;
  const toRadii = 2 / (RASTER * PICTURE_SHARE);
  const put = (a: number, b: number, height: number) => {
    points[count++] = a * right.x + b * up.x + height * view.x;
    points[count++] = a * right.y + b * up.y + height * view.y;
    points[count++] = a * right.z + b * up.z + height * view.z;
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
      if (greatest - least > ONE_HEIGHT) {
        put(a, b, least);
        put(a, b, greatest);
      } else {
        put(a, b, (least + greatest) / 2);
      }
    }
  }
  return points.slice(0, count);
}

/** A triangle of neighbouring pictures, as the places of its corners in the sheet: column and row in turn. */
type Corners = readonly [number, number, number, number, number, number];

/**
 * How far a point 1 radius from the centre moves on the quad at most from one corner of a triangle to
 * another, in cells of the raster, along its rows or its columns. The quad turns with the view and rolls
 * about it, the more the closer to the zenith; both show in its right and its up.
 */
function farthestMove(views: number, corners: Corners): number {
  const rights = [new Vector3(), new Vector3(), new Vector3()];
  const ups = [new Vector3(), new Vector3(), new Vector3()];
  let farthest = 0;
  for (let k = 0; k < 3; k++) {
    lookFrom(views, corners[k * 2]!, corners[k * 2 + 1]!);
    rights[k]!.copy(right);
    ups[k]!.copy(up);
    for (let other = 0; other < k; other++) {
      farthest = Math.max(farthest, right.distanceTo(rights[other]!), up.distanceTo(ups[other]!));
    }
  }
  return farthest * (RASTER / 2);
}

/** Whether the zenith is a corner of a triangle: with an odd number of `views` it is the picture in the middle. */
function touchesZenith(views: number, corners: Corners): boolean {
  const middle = (views - 1) / 2;
  for (let k = 0; k < 6; k += 2) if (corners[k] === middle && corners[k + 1] === middle) return true;
  return false;
}

/** Calls `look` with {@link view} turned to directions spread evenly over a triangle, `steps` along each edge. */
function lookAcross(views: number, [x0, y0, x1, y1, x2, y2]: Corners, steps: number, look: () => void): void {
  for (let a = 0; a <= steps; a++) {
    for (let b = 0; b <= steps - a; b++) {
      const c = steps - a - b;
      lookFrom(views, (a * x0 + b * x1 + c * x2) / steps, (a * y0 + b * y1 + c * y2) / steps);
      look();
    }
  }
}

/**
 * Marks in `mask` where the points in the first `floats` of `points` lie on the quad of a sprite seen from
 * {@link view}, for a camera far away and for one at {@link NEAREST_EYE}. Beyond the quad nothing is
 * drawn, so what lies there is left out.
 */
function markPoints(points: Float32Array, floats: number, mask: Uint8Array): void {
  const half = RASTER / 2;
  const [rightX, rightY, rightZ] = [right.x * half, right.y * half, right.z * half];
  const [downX, downY, downZ] = [-up.x * half, -up.y * half, -up.z * half];
  const [nearX, nearY, nearZ] = [view.x / NEAREST_EYE, view.y / NEAREST_EYE, view.z / NEAREST_EYE];
  for (let p = 0; p < floats; p += 3) {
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

/**
 * Widens the `reach` of each point by where it lies on the quad of a sprite seen from {@link view}, for
 * the two cameras of {@link markPoints}: the least and the greatest column, the least and the greatest
 * row, in cells, not rounded.
 */
function widenReach(points: Float32Array, floats: number, reach: Float32Array): void {
  const half = RASTER / 2;
  for (let p = 0, r = 0; p < floats; p += 3, r += 4) {
    const x = points[p]!;
    const y = points[p + 1]!;
    const z = points[p + 2]!;
    const across = (x * right.x + y * right.y + z * right.z) * half;
    const down = -(x * up.x + y * up.y + z * up.z) * half;
    const nearer = 1 / (1 - (x * view.x + y * view.y + z * view.z) / NEAREST_EYE);
    const column = half + across;
    const nearColumn = half + across * nearer;
    const row = half + down;
    const nearRow = half + down * nearer;
    reach[r] = Math.min(reach[r]!, column, nearColumn);
    reach[r + 1] = Math.max(reach[r + 1]!, column, nearColumn);
    reach[r + 2] = Math.min(reach[r + 2]!, row, nearRow);
    reach[r + 3] = Math.max(reach[r + 3]!, row, nearRow);
  }
}

/**
 * Drops the points that cannot widen the content of `mask` in any row, as it stands, wherever in their
 * triangle they are seen from: a cut follows the first and the last cell of each row alone. The rest
 * moves to the front of `points`; answers how many floats they take.
 *
 * @param reach of each point on the first look, as {@link widenReach} gives it
 * @param margin how much farther than that a point may get in between, in cells
 */
function dropInnerPoints(points: Float32Array, floats: number, mask: Uint8Array, reach: Float32Array, margin: number): number {
  const first = new Int32Array(RASTER).fill(RASTER);
  const end = new Int32Array(RASTER);
  for (let n = 0; n < mask.length; n++) {
    if (mask[n] === 0) continue;
    const row = Math.floor(n / RASTER);
    first[row] = Math.min(first[row]!, n % RASTER);
    end[row] = (n % RASTER) + 1;
  }
  let kept = 0;
  for (let p = 0, r = 0; p < floats; p += 3, r += 4) {
    const least = reach[r]! - margin;
    const greatest = reach[r + 1]! + margin;
    const bottom = Math.min(Math.floor(reach[r + 3]! + margin), RASTER - 1);
    let row = Math.max(Math.floor(reach[r + 2]! - margin), 0);
    while (row <= bottom && least >= first[row]! && greatest < end[row]!) row++;
    if (row > bottom) continue;
    points[kept++] = points[p]!;
    points[kept++] = points[p + 1]!;
    points[kept++] = points[p + 2]!;
  }
  return kept;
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
 * radii on. Two places are left where a lone thin part may stick out: with 4 pictures a side, seen from
 * the zenith, by less than a cell of the raster, 1/32 of the radius; and at the very edge of the quad,
 * where the raster may take it to lie beyond.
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

  const squares = views - 1;
  const hulls = new Float32Array(HULL_TEXELS * 4 * 2 * squares * squares);
  const mask = new Uint8Array(RASTER * RASTER);
  const grown = new Uint8Array(RASTER * RASTER);
  // of three pictures, each cell two points
  const points = new Float32Array(RASTER * RASTER * 3 * 2 * 3);
  const reach = new Float32Array(RASTER * RASTER * 3 * 2 * 4);
  for (let j = 0; j < squares; j++) {
    for (let i = 0; i < squares; i++) {
      for (const upper of [0, 1] as const) {
        const corners: Corners = [i + upper, j + upper, i + 1, j, i, j + 1];
        let floats = 0;
        for (let k = 0; k < 6; k += 2) {
          const picture = pictures[corners[k + 1]! * views + corners[k]!]!;
          points.set(picture, floats);
          floats += picture.length;
        }
        for (let r = 0; r < (floats / 3) * 4; r += 2) {
          reach[r] = Infinity;
          reach[r + 1] = -Infinity;
        }
        mask.fill(0);
        lookAcross(views, corners, FIRST_STEPS, () => {
          markPoints(points, floats, mask);
          widenReach(points, floats, reach);
        });
        const move = farthestMove(views, corners);
        floats = dropInnerPoints(points, floats, mask, reach, move * move * BULGE);
        const steps = Math.ceil(move / FARTHEST_STEP) * (touchesZenith(views, corners) ? ZENITH_STEPS : 1);
        lookAcross(views, corners, steps, () => markPoints(points, floats, mask));
        growByOne(mask, grown);
        cutHull(grown, RASTER, hulls, triangleIndex(views, i, j, upper) * HULL_TEXELS * 4);
      }
    }
  }
  return hulls;
}
