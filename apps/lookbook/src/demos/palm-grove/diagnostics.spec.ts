import {PerspectiveCamera, Ray, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {
  countSprites,
  eyeInPalm,
  hullRowsOf,
  palmOnRay,
  rectangleHulls,
  reportLine,
  type SheetShape,
  sheetCells,
  stripShare,
} from './diagnostics';
import type {PalmPlace} from './scatter';

const TEXELS = 10;

/** One row of a cut: nine lines `[y, left, right]` from the top, and the rectangle `[top, left, right, bottom]`. */
const hullRow = (lines: [number, number, number][], rectangle: [number, number, number, number]): number[] => [
  ...lines.flatMap(([y, left, right]) => [y, left, right, 0]),
  ...rectangle,
];

// a cone: a point at the top, as wide as the square at the bottom
const CONE = hullRow(
  Array.from({length: 9}, (_, k) => [1 - k / 4, -k / 8, k / 8] as [number, number, number]),
  [1, -1, 1, -1],
);
// a narrow bar in the middle, half as high as the square
const BAR = hullRow(
  Array.from({length: 9}, (_, k) => [0.5 - k / 8, -0.25, 0.25] as [number, number, number]),
  [0.5, -0.25, 0.25, -0.5],
);

describe('sheetCells', () => {
  it('puts the zenith in the middle of the sheet, between three cells', () => {
    const {cells, weights, record} = sheetCells(12, {x: 0, y: 1, z: 0});
    expect(cells).toEqual([
      [5, 5],
      [6, 5],
      [5, 6],
    ]);
    expect(weights).toEqual([0, 0.5, 0.5]);
    expect(record).toBe(2 * (5 * 11 + 5));
  });

  it('puts a direction along +x on the horizon into the last corner, the last row of the cuts', () => {
    const {cells, weights, record} = sheetCells(12, {x: 1, y: 0, z: 0});
    expect(cells[0]).toEqual([11, 11]);
    expect(weights).toEqual([1, 0, 0]);
    expect(record).toBe(2 * 11 * 11 - 1);
  });

  it('takes no direction at all as the zenith', () => {
    expect(sheetCells(12, {x: 0, y: 0, z: 0})).toEqual(sheetCells(12, {x: 0, y: 1, z: 0}));
  });

  it('takes a direction below the horizon at the horizon', () => {
    expect(sheetCells(8, {x: 0.3, y: -0.8, z: -0.5})).toEqual(sheetCells(8, {x: 0.3, y: 0, z: -0.5}));
  });

  it('blends the three cells back to the point of the sheet the direction falls on, with weights that sum to 1', () => {
    for (const views of [8, 12, 16]) {
      for (let n = 0; n < 200; n++) {
        const a = n * 2.399963;
        const d = {x: Math.cos(a) * Math.sin(n / 64), y: Math.cos(n / 64) ** 2, z: Math.sin(a) * Math.sin(n / 64)};
        const {cells, weights} = sheetCells(views, d);
        expect(weights.reduce((sum, w) => sum + w, 0)).toBeCloseTo(1, 12);
        for (const w of weights) expect(w).toBeGreaterThanOrEqual(-1e-12);
        // §2.1: p = d.xz / (|x| + |y| + |z|), uv = (p.x + p.y, p.x − p.y), cell = (uv / 2 + 1/2) · (views − 1)
        const size = Math.abs(d.x) + d.y + Math.abs(d.z);
        const u = (d.x + d.z) / size;
        const v = (d.x - d.z) / size;
        const blend = [0, 1].map((axis) => cells.reduce((sum, cell, k) => sum + cell[axis]! * weights[k]!, 0));
        expect(blend[0]).toBeCloseTo((u / 2 + 0.5) * (views - 1), 9);
        expect(blend[1]).toBeCloseTo((v / 2 + 0.5) * (views - 1), 9);
      }
    }
  });
});

describe('eyeInPalm', () => {
  it('is the eye seen from the middle of the palm, turned back by its yaw', () => {
    const place: PalmPlace = {x: 10, z: 0, yaw: 0, scale: 1, growth: 0};
    expect(eyeInPalm({x: 10, y: 5, z: 20}, place, {x: 0, y: 5, z: 0})).toEqual({x: 0, y: 0, z: 20});
  });

  it('turns the middle of the palm along with it, scaled, and the eye back into its space', () => {
    // the yaw turns +x of the palm towards -z of the grove; its middle stands at (10, 10, -4)
    const place: PalmPlace = {x: 10, z: 0, yaw: Math.PI / 2, scale: 2, growth: 0};
    const eye = eyeInPalm({x: 10, y: 10, z: -24}, place, {x: 2, y: 5, z: 0});
    expect(eye.x).toBeCloseTo(20, 9);
    expect(eye.y).toBeCloseTo(0, 9);
    expect(eye.z).toBeCloseTo(0, 9);
  });
});

describe('hullRowsOf', () => {
  // a sheet of 3 views: 2 · (3 − 1)² = 8 triangles, a row of ten texels each
  const rowsOf3 = () => new Float32Array(8 * TEXELS * 4);

  it('answers the floats of a texture one row of ten texels per triangle of the sheet', () => {
    const data = rowsOf3();
    expect(hullRowsOf({data, width: TEXELS, height: 8}, 3)).toBe(data);
  });

  it.each([
    ['no image', null, 'hullRowsOf: the texture of the cuts holds no rows of floats'],
    [
      'bytes',
      {data: new Uint8Array(8 * TEXELS * 4), width: TEXELS, height: 8},
      'hullRowsOf: the texture of the cuts holds no rows of floats',
    ],
    [
      'a texture of another width',
      {data: new Float32Array(4 * 20 * 4), width: 20, height: 4},
      'hullRowsOf: the texture of the cuts is 20 × 4 texels, not 10 × 8 — a row of 10 texels for each of the 8 triangles of a sheet of 3 views',
    ],
    [
      'a texture of fewer rows',
      {data: new Float32Array(2 * TEXELS * 4), width: TEXELS, height: 2},
      'hullRowsOf: the texture of the cuts is 10 × 2 texels, not 10 × 8 — a row of 10 texels for each of the 8 triangles of a sheet of 3 views',
    ],
    [
      'floats that do not fill the texture',
      {data: new Float32Array(5), width: TEXELS, height: 8},
      'hullRowsOf: the texture of the cuts holds 5 floats, not the 320 of 10 × 8 texels',
    ],
  ])('refuses %s', (_, image, message) => {
    expect(() => hullRowsOf(image, 3)).toThrow(new Error(message));
  });
});

describe('rectangleHulls', () => {
  it('lays every line but the last onto the top of the rectangle of its row, and the last onto its bottom', () => {
    const rows = rectangleHulls(new Float32Array([...CONE, ...BAR]));
    for (const [row, [top, left, right, bottom]] of [
      [0, [1, -1, 1, -1]],
      [1, [0.5, -0.25, 0.25, -0.5]],
    ] as const) {
      for (let k = 0; k < 9; k++) {
        expect([...rows.subarray((row * TEXELS + k) * 4, (row * TEXELS + k) * 4 + 4)]).toEqual([
          k < 8 ? top : bottom,
          left,
          right,
          0,
        ]);
      }
      expect([...rows.subarray((row * TEXELS + 9) * 4, (row * TEXELS + 10) * 4)]).toEqual([top, left, right, bottom]);
    }
  });

  it('leaves the cuts it was made from as they were', () => {
    const hulls = new Float32Array(CONE);
    rectangleHulls(hulls);
    expect([...hulls]).toEqual(CONE);
  });
});

describe('stripShare', () => {
  const hulls = new Float32Array([...CONE, ...BAR]);

  it('is the share of the square the strip of a row covers', () => {
    // a triangle of half the square
    expect(stripShare(hulls, 0, false)).toBeCloseTo(0.5, 6);
    expect(stripShare(hulls, 1, false)).toBeCloseTo(0.125, 6);
  });

  it('is the share of the rectangle of the row where the strip folds, below 16 px', () => {
    expect(stripShare(hulls, 0, true)).toBeCloseTo(1, 6);
  });

  it('is the share of the rectangle for the tight rectangles, near or far', () => {
    const rectangles = rectangleHulls(hulls);
    expect(stripShare(rectangles, 0, false)).toBeCloseTo(1, 6);
    expect(stripShare(rectangles, 1, false)).toBeCloseTo(0.125, 6);
    expect(stripShare(rectangles, 1, true)).toBeCloseTo(0.125, 6);
  });

  it('is the whole square without cuts', () => {
    expect(stripShare(undefined, 7, false)).toBe(1);
  });
});

describe('countSprites', () => {
  // straight down -z, 90° high on a square screen of 100 × 100 device pixels
  const camera = new PerspectiveCamera(90, 1, 0.1, 1000);
  camera.updateMatrixWorld();
  const square: SheetShape = {views: 12, radius: 1, center: {x: 0, y: 1, z: 0}};
  const at = (x: number, z: number): PalmPlace => ({x, z, yaw: 0, scale: 1, growth: 0});

  it('counts a palm in view, with the area of its square on the screen, in screens', () => {
    // 10 off, a square 2 high: 10 device pixels, 100 of the 10 000 of the screen
    const counted = countSprites({places: [at(0, -10)], shapes: [square], hidden: new Set(), camera, width: 100, height: 100});
    expect(counted.palms).toBe(1);
    expect(counted.screens).toBeCloseTo(0.01, 9);
  });

  it('leaves out a palm whose middle lies at or behind the camera: its square stands behind the camera', () => {
    const counted = countSprites({places: [at(0, 0)], shapes: [square], hidden: new Set(), camera, width: 100, height: 100});
    expect(counted).toEqual({palms: 0, screens: 0});
  });

  it('counts the part of a square that lies on the screen: half of one that stands half off it', () => {
    // its middle 10 off on the left edge of the view, a square of 10 px of which 5 lie on the screen
    const counted = countSprites({places: [at(-10, -10)], shapes: [square], hidden: new Set(), camera, width: 100, height: 100});
    expect(counted.palms).toBe(1);
    expect(counted.screens).toBeCloseTo(0.005, 9);
  });

  it('counts nothing of a square wholly off the screen, though its bounding sphere still reaches into the view', () => {
    // the square spans -11 to -1 px; the sphere of radius 1 lies 0.85 from the left plane of the view
    const counted = countSprites({
      places: [at(-11.2, -10)],
      shapes: [square],
      hidden: new Set(),
      camera,
      width: 100,
      height: 100,
    });
    expect(counted).toEqual({palms: 0, screens: 0});
  });

  it('counts at most the screen for a square larger than it', () => {
    // its middle half a unit straight ahead, a square of 200 px over a screen of 100
    const level: SheetShape = {...square, center: {x: 0, y: 0, z: 0}};
    const counted = countSprites({places: [at(0, -0.5)], shapes: [level], hidden: new Set(), camera, width: 100, height: 100});
    expect(counted.screens).toBeCloseTo(1, 9);
  });

  it('leaves out the palms behind the camera and those drawn as meshes', () => {
    const counted = countSprites({
      places: [at(0, -10), at(0, 10), at(0, -20)],
      shapes: [square],
      hidden: new Set([2]),
      camera,
      width: 100,
      height: 100,
    });
    expect(counted.palms).toBe(1);
  });

  it('counts the area of the strip the camera sees the palm cut to', () => {
    // every row a triangle of half the square, the zenith's row a bar of an eighth
    const rows = Array.from({length: 2 * 11 * 11}, () => CONE).flat();
    rows.splice(120 * TEXELS * 4, TEXELS * 4, ...BAR);
    const cut: SheetShape = {...square, hulls: new Float32Array(rows)};
    // 5 off the square is 20 px high, and the strip from the side covers half of it
    const near = countSprites({places: [at(0, -5)], shapes: [cut], hidden: new Set(), camera, width: 100, height: 100});
    expect(near.screens).toBeCloseTo((0.5 * 400) / 10_000, 9);
    // seen from straight above, the zenith's row; 20 off it is 5 px high, below 16 px, and folds to its rectangle
    const above = new PerspectiveCamera(90, 1, 0.1, 1000);
    above.position.set(0, 21, 0);
    above.lookAt(0, 0, 0);
    above.updateMatrixWorld();
    const far = countSprites({places: [at(0, 0)], shapes: [cut], hidden: new Set(), camera: above, width: 100, height: 100});
    expect(far.screens).toBeCloseTo((0.125 * 25) / 10_000, 9);
  });
});

describe('palmOnRay', () => {
  const spheres = [
    {x: 30, y: 0, z: 0, radius: 2},
    {x: 10, y: 0, z: 0, radius: 2},
    {x: -10, y: 0, z: 0, radius: 2},
  ];

  it('answers the palm whose sphere the ray meets first', () => {
    expect(palmOnRay(new Ray(new Vector3(0, 0, 0), new Vector3(1, 0, 0)), spheres)).toBe(1);
    expect(palmOnRay(new Ray(new Vector3(20, 1, 0), new Vector3(1, 0, 0)), spheres)).toBe(0);
    expect(palmOnRay(new Ray(new Vector3(0, 0, 0), new Vector3(1, 0, 0)), [...spheres].reverse())).toBe(1);
  });

  it('answers none for a ray that meets no sphere, and none behind its origin', () => {
    expect(palmOnRay(new Ray(new Vector3(0, 0, 0), new Vector3(0, 1, 0)), spheres)).toBeUndefined();
    expect(palmOnRay(new Ray(new Vector3(40, 0, 0), new Vector3(1, 0, 0)), spheres)).toBeUndefined();
  });
});

describe('reportLine', () => {
  it('writes the palms, the draws, the triangles, the shaded area and the GPU time', () => {
    expect(reportLine({palms: 5003, draws: 41, triangles: 1_234_567, screens: 3.456, gpuMs: 4.2051})).toBe(
      '5,003 palms · 41 draws · 1.23 M triangles · 3.46 screens shaded · GPU 4.21 ms',
    );
  });

  it('says so where the device reports no GPU time, and writes small numbers whole', () => {
    expect(reportLine({palms: 12, draws: 3, triangles: 950, screens: 0.05, gpuMs: undefined})).toBe(
      '12 palms · 3 draws · 950 triangles · 0.05 screens shaded · GPU time not reported',
    );
  });
});
