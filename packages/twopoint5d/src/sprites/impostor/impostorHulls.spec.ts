import {Vector3} from 'three/webgpu';
import {beforeAll, describe, expect, test} from 'vitest';

import {areaOf, FLOATS, outside, readCut, rectangleAreaOf} from '../../testing/hullFixtures.js';
import {hemisphereDirections, seeded} from '../../testing/impostorFixtures.js';
import {cutImpostorHulls} from './impostorHulls.js';
import {cellDirection, triangleIndex, viewBasis, viewTriangle} from './octahedron.js';

/**
 * The palm of §2.3 of the proposal: 89 900 points of a leaning trunk and 18 arched fronds, as x, y, z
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

/** Directions between two heights over the horizon, in degrees. */
const directionsBetween = (from: number, to: number, count: number, seed: number): Vector3[] =>
  hemisphereDirections(count, seed).map(({x, y, z}) => {
    const rise = ((from + (to - from) * y) * Math.PI) / 180;
    const flat = Math.hypot(x, z);
    return new Vector3((x / flat) * Math.cos(rise), Math.sin(rise), (z / flat) * Math.cos(rise));
  });

/** Parts nothing covers for, as the distances of their points from the centre. */
const THIN_SHAPES: [string, number[]][] = [
  ['a spike', Array.from({length: 60}, (_, k) => (k + 1) / 60)],
  ['a point', [1]],
  ['a point', [0.9]],
];

/**
 * Half a cell of the raster a cut is made from, in radii. A picture says of a point only in which cell it
 * lies, so nobody knows its place any better: of the 128 texels of a picture it is one.
 */
const HALF_CELL = 1 / 64;

/** {@link outside}, but 0 as well where the strip is `tolerance` away. */
const missOf = (hulls: Float32Array, offset: number, x: number, y: number, tolerance: number): number => {
  const far = outside(hulls, offset, x, y);
  if (far < 1e-6) return 0;
  for (const dy of [-tolerance, 0, tolerance]) {
    for (const dx of [-tolerance, 0, tolerance]) {
      if (outside(hulls, offset, x + dx, y + dy) < 1e-6) return 0;
    }
  }
  return far;
};

/** How far `points`, seen from `directions`, lie outside their cuts at most. */
const worstOver = (
  points: Float64Array,
  hulls: Float32Array,
  views: number,
  perRadius: number,
  directions: Vector3[],
  tolerance = 0,
): number => {
  const [right, up] = [new Vector3(), new Vector3()];
  let worst = 0;
  for (const d of directions) {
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
        worst = Math.max(worst, missOf(hulls, offset, across, upwards, tolerance));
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
    // 0.506 as built; 0.58 is what the method is allowed
    expect(mean(areaOf)).toBeLessThan(0.52);
    // 0.713: what is left to the sprites that are too small for the strip
    expect(mean(rectangleAreaOf)).toBeLessThan(0.73);
  });

  // 200 directions over the 89 900 points: ~6 s under coverage on a CI runner
  test.each(CAMERAS)(
    'no point of the palm leaves the cut, the camera %s',
    (_name, perRadius) => {
      expect(worstOver(palm, hulls, VIEWS, perRadius, hemisphereDirections(200, 5))).toBeLessThan(1e-6);
    },
    30_000,
  );

  // In the crown a frond covers for its neighbour. A branch, a mast or a lone tip has none, and moves the
  // farthest from one direction to the next where the pictures roll
  test.each([
    [4, 12],
    [5, 24],
    [7, 24],
    [8, 12],
    [12, 9],
    [16, 6],
    [24, 3],
  ])('nor does a thin part on its own, with %i views', (views, parts) => {
    const directions = [
      ...hemisphereDirections(300, views),
      ...directionsBetween(65, 80, 300, views),
      ...directionsBetween(80, 90, 300, views),
      ...directionsBetween(89, 90, 300, views),
    ];
    for (const [k, tip] of hemisphereDirections(parts, 40 + views).entries()) {
      // every other one below the horizon of the object
      if (k % 2 === 1) tip.y *= -1;
      const [name, lengths] = THIN_SHAPES[k % THIN_SHAPES.length]!;
      const points = Float64Array.from(lengths.flatMap((length) => tip.clone().multiplyScalar(length).toArray()));
      const hulls = cutImpostorHulls(bakeSurface(points, views, 64), views, 64);
      for (const [camera, perRadius] of CAMERAS) {
        expect(
          worstOver(points, hulls, views, perRadius, directions, HALF_CELL),
          `${name} to ${tip.toArray()}, ${camera}`,
        ).toBeLessThan(1e-6);
      }
    }
  });

  // The zenith of an odd sheet is a picture, a corner of the triangles around it, and the roll of its
  // neighbours jumps there
  test.each([
    [5, [-0.1577, 0.7708, 0.6173], [0.00022, 1, 0.00121], 1 / 6],
    [7, [-0.6535, -0.7555, 0.0469], [0.00039, 1, 0.00058], 0],
  ] as const)('a point at the rim stays in from right beside the zenith, with %i views', (views, point, from, perRadius) => {
    const points = Float64Array.from(point);
    const hulls = cutImpostorHulls(bakeSurface(points, views, 64), views, 64);
    expect(worstOver(points, hulls, views, perRadius, [new Vector3(...from).normalize()])).toBe(0);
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
