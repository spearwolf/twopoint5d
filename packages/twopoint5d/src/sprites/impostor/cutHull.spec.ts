import {Vector3} from 'three/webgpu';
import {beforeAll, describe, expect, test} from 'vitest';

import {hemisphereDirections, seeded} from '../../testing/impostorFixtures.js';
import {cutHull, cutImpostorHulls, HULL_BANDS, HULL_TEXELS} from './cutHull.js';
import {cellDirection, triangleIndex, viewBasis, viewTriangle} from './octahedron.js';

const FLOATS = HULL_TEXELS * 4;

/** A cut as it is read back: the lines from the top, and the rectangle. */
const readCut = (out: Float32Array, offset = 0) => {
  const texel = (k: number) => out.subarray(offset + k * 4, offset + k * 4 + 4) as unknown as [number, number, number, number];
  const lines = Array.from({length: HULL_BANDS + 1}, (_, k) => {
    const [y, left, right, rest] = texel(k);
    return {y, left, right, rest};
  });
  const [top, left, right, bottom] = texel(HULL_BANDS + 1);
  return {lines, rectangle: {top, left, right, bottom}};
};

/** The area of the strip of a cut, as a share of the square. */
const areaOf = ({lines}: ReturnType<typeof readCut>): number =>
  lines.slice(1).reduce((sum, b, k) => {
    const a = lines[k]!;
    return sum + ((a.right - a.left + b.right - b.left) / 2) * (a.y - b.y);
  }, 0) / 4;

const rectangleAreaOf = ({rectangle: {top, left, right, bottom}}: ReturnType<typeof readCut>): number =>
  ((right - left) * (top - bottom)) / 4;

/** How far `(x, y)` lies outside the strip that starts at `o`, 0 inside. */
const outside = (out: Float32Array, o: number, x: number, y: number): number => {
  let k = o;
  const last = o + (HULL_BANDS - 1) * 4;
  while (k < last && y < out[k + 4]!) k += 4;
  const [above, below] = [out[k]!, out[k + 4]!];
  const t = above > below ? Math.min(Math.max((above - y) / (above - below), 0), 1) : 0;
  const left = out[k + 1]! + (out[k + 5]! - out[k + 1]!) * t;
  const right = out[k + 2]! + (out[k + 6]! - out[k + 2]!) * t;
  return Math.max(left - x, x - right, y - out[o]!, out[o + HULL_BANDS * 4]! - y, 0);
};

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

/**
 * The palm of §2.3 of the proposal: 91 520 points of a leaning trunk and 18 arched fronds, as x, y, z
 * from the centre of their box, the farthest 1 away.
 */
const makePalm = (): Float64Array => {
  const random = seeded(3);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const points: number[] = [];
  const lean = 0.12;
  for (let k = 0; k < 260; k++) {
    const t = k / 259;
    const r = 0.035 - 0.012 * t + 0.03 * Math.exp(-18 * t);
    for (let n = 0; n < 28; n++) {
      const angle = (n / 28) * 2 * Math.PI;
      points.push(lean * t * t + r * Math.cos(angle), t, r * Math.sin(angle));
    }
  }
  for (let frond = 0; frond < 18; frond++) {
    const azimuth = frond * 2.39996 + normal() * 0.1;
    const rise = ((70 - (85 * frond) / 18) * Math.PI) / 180;
    const size = 0.55 + normal() * 0.04;
    for (let k = 0; k < 90; k++) {
      const s = 0.04 + (0.96 * k) / 89;
      const out = size * s * Math.cos(rise * (1 - 0.4 * s));
      const up = size * (s * Math.sin(rise) - 0.6 * s * s);
      const leaflet = 0.15 * Math.max(Math.sin(Math.PI * (0.93 * s + 0.07)), 0) ** 0.6;
      for (let n = -25; n <= 25; n++) {
        const along = out + (Math.abs(n) / 50) * leaflet;
        const across = (n / 25) * leaflet;
        points.push(
          lean + along * Math.cos(azimuth) - across * Math.sin(azimuth),
          1 + up - Math.abs(n / 25) * 0.45 * leaflet,
          along * Math.sin(azimuth) + across * Math.cos(azimuth),
        );
      }
    }
  }
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  points.forEach((v, n) => {
    low[n % 3] = Math.min(low[n % 3]!, v);
    high[n % 3] = Math.max(high[n % 3]!, v);
  });
  const centred = Float64Array.from(points, (v, n) => v - (low[n % 3]! + high[n % 3]!) / 2);
  let radius = 0;
  for (let p = 0; p < centred.length; p += 3) {
    radius = Math.max(radius, Math.hypot(centred[p]!, centred[p + 1]!, centred[p + 2]!));
  }
  return centred.map((v) => v / radius);
};

/** The surface texture a bake of `points` would leave, each point one texel, the nearest in front. */
const bakeSurface = (points: Float64Array, views: number, cellSize: number): Uint8Array => {
  const size = views * cellSize;
  const surface = new Uint8Array(size * size * 4);
  const front = new Float32Array(size * size).fill(-2);
  const [d, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  const column = (v: number) => Math.floor(((v * 15) / 32 + 0.5) * cellSize);
  for (let j = 0; j < views; j++) {
    for (let i = 0; i < views; i++) {
      viewBasis(cellDirection(views, i, j, d), right, up);
      for (let p = 0; p < points.length; p += 3) {
        const [x, y, z] = [points[p]!, points[p + 1]!, points[p + 2]!];
        const height = x * d.x + y * d.y + z * d.z;
        const n =
          (j * cellSize + column(-(x * up.x + y * up.y + z * up.z))) * size +
          i * cellSize +
          column(x * right.x + y * right.y + z * right.z);
        if (height <= front[n]!) continue;
        front[n] = height;
        surface[n * 4 + 2] = Math.round((height / 2 + 0.5) * 255);
        surface[n * 4 + 3] = 255;
      }
    }
  }
  return surface;
};

/** The cameras a cut has to hold for, and the part of their distance one radius is. */
const CAMERAS: [string, number][] = [
  ['far away', 0],
  ['6 radii off', 1 / 6],
];

/** How far `points`, seen from `count` directions, lie outside their cuts at most. */
const worstOver = (points: Float64Array, hulls: Float32Array, views: number, perRadius: number, count: number): number => {
  const [right, up] = [new Vector3(), new Vector3()];
  let worst = 0;
  for (const d of hemisphereDirections(count, 5)) {
    const {i, j, upper} = viewTriangle(views, d);
    const offset = triangleIndex(views, i, j, upper) * FLOATS;
    viewBasis(d, right, up);
    for (let p = 0; p < points.length; p += 3) {
      const [x, y, z] = [points[p]!, points[p + 1]!, points[p + 2]!];
      // as the camera sees the point on the quad, which stands across its view through the centre
      const nearer = 1 / (1 - perRadius * (x * d.x + y * d.y + z * d.z));
      const across = nearer * (x * right.x + y * right.y + z * right.z);
      const upwards = nearer * (x * up.x + y * up.y + z * up.z);
      // beyond the quad nothing is drawn, cut or not
      if (Math.abs(across) <= 1 && Math.abs(upwards) <= 1) {
        worst = Math.max(worst, outside(hulls, offset, across, upwards));
      }
    }
  }
  return worst;
};

/** Which triangles of cells have a cut with area. */
const cutTriangles = (hulls: Float32Array): number[] =>
  Array.from({length: hulls.length / FLOATS}, (_, k) => k).filter((k) => areaOf(readCut(hulls, k * FLOATS)) > 0);

describe('cutImpostorHulls()', () => {
  const VIEWS = 12;
  let palm: Float64Array;
  let hulls: Float32Array;

  beforeAll(() => {
    palm = makePalm();
    hulls = cutImpostorHulls(bakeSurface(palm, VIEWS, 128), VIEWS, 128);
  });

  test('cuts once per triangle of cells', () => {
    expect(palm).toHaveLength((260 * 28 + 18 * 90 * 51) * 3);
    expect(hulls).toHaveLength(FLOATS * 242);
    expect(cutTriangles(hulls)).toHaveLength(242);
  });

  test('the fixture palm takes half of its square', () => {
    const cuts = Array.from({length: 242}, (_, k) => readCut(hulls, k * FLOATS));
    const mean = (of: (one: (typeof cuts)[number]) => number) => cuts.reduce((sum, one) => sum + of(one), 0) / cuts.length;
    // 0.505 as built; 0.58 is what the method is allowed
    expect(mean(areaOf)).toBeLessThan(0.52);
    // 0.713: what is left to the sprites that are too small for the strip
    expect(mean(rectangleAreaOf)).toBeLessThan(0.73);
  });

  test.each(CAMERAS)('no point of the palm leaves the cut, the camera %s', (_name, perRadius) => {
    expect(worstOver(palm, hulls, VIEWS, perRadius, 200)).toBeLessThan(1e-6);
  });

  // in the crown a frond covers for its neighbour; a few points have none to hide behind
  test.each(CAMERAS)('nor does a point without neighbours, the camera %s', (_name, perRadius) => {
    const points = palm.filter((_, n) => Math.floor(n / 3) % 400 === 0);
    for (const views of [4, 5, 8, 12]) {
      const hulls = cutImpostorHulls(bakeSurface(points, views, 128), views, 128);
      expect(worstOver(points, hulls, views, perRadius, 2000), `${views} views`).toBeLessThan(1e-6);
    }
  });

  test('a surface without content gives strips without area', () => {
    expect(cutImpostorHulls(new Uint8Array(128 * 128 * 4), 4, 32)).toEqual(new Float32Array(FLOATS * 18));
  });

  test('a picture counts in the triangles it is a corner of, however little a texel covers', () => {
    const surface = new Uint8Array(128 * 128 * 4);
    // the middle of picture (1, 2), in the plane
    surface.set([0, 0, 1, 2], ((2 * 32 + 16) * 128 + 32 + 16) * 4);
    const expected = [
      [0, 1, 1],
      [0, 2, 0],
      [0, 2, 1],
      [1, 1, 0],
      [1, 1, 1],
      [1, 2, 0],
    ] as const;
    const around = expected.map(([i, j, upper]) => triangleIndex(4, i, j, upper)).sort((a, b) => a - b);
    expect(cutTriangles(cutImpostorHulls(surface, 4, 32))).toEqual(around);
  });

  test('what lies beyond the quad does not come back in on the other side', () => {
    // in every picture a bar from the right edge of its cell inwards, past the edge of the picture
    const surface = new Uint8Array(128 * 128 * 4);
    for (let n = 0; n < 128 * 128; n++) {
      const [x, y] = [n % 32, Math.floor(n / 128) % 32];
      if (x >= 28 && y >= 12 && y < 20) surface.set([0, 0, 128, 255], n * 4);
    }
    const {rectangle} = readCut(cutImpostorHulls(surface, 4, 32), triangleIndex(4, 0, 0, 0) * FLOATS);
    expect(rectangle.left).toBeGreaterThan(0);
    expect(rectangle.right).toBe(1);
  });

  test('carries what a picture shows as points in space, at the least and the greatest height of a cell', () => {
    // two texels of the same cell of the raster, 0.8 over and under the plane of picture (1, 0)
    const surface = new Uint8Array(512 * 512 * 4);
    surface.set([0, 0, Math.round(0.9 * 255), 255], (64 * 512 + 128 + 32) * 4);
    surface.set([0, 0, Math.round(0.1 * 255), 255], (64 * 512 + 128 + 33) * 4);
    const hulls = cutImpostorHulls(surface, 4, 128);

    const [n, right, up] = [new Vector3(), new Vector3(), new Vector3()];
    for (const [column, height] of [
      [32.5, 0.8],
      [33.5, -0.8],
    ] as const) {
      viewBasis(cellDirection(4, 1, 0, n), right, up);
      const point = new Vector3()
        .addScaledVector(right, ((column / 128 - 0.5) * 32) / 15)
        .addScaledVector(up, ((0.5 - 64.5 / 128) * 32) / 15)
        .addScaledVector(n, height);
      // from the other pictures of the triangle the height moves it to the side
      for (const [i, j] of [
        [1, 0],
        [2, 0],
        [1, 1],
      ] as const) {
        viewBasis(cellDirection(4, i, j, n), right, up);
        expect(
          outside(hulls, triangleIndex(4, 1, 0, 0) * FLOATS, point.dot(right), point.dot(up)),
          `${height} from ${i}, ${j}`,
        ).toBe(0);
      }
    }
  });
});
