import type {DataTexture, Node} from 'three/webgpu';
import {Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {
  basisOf,
  cellsOf,
  type ImpostorFixture,
  impostorFixture,
  lookupsOf,
  planeHitsOf,
  rayOf,
  SHEET_UNIFORMS,
  sheetOf,
  sheetUniforms,
  uvOf,
  VIEWS,
} from '../../testing/impostorFixtures.js';
import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {FrameOrder} from '../SpriteFeature.js';
import {flat} from './impostorNodes.js';
import {ImpostorSurface} from './ImpostorSurface.js';

// what the bake writes for a surface at `height` along the view of its picture, seen head on
const surfaceAt = (height: number, coverage = 1): [number, number, number, number] => [
  0.5 * coverage,
  0.5 * coverage,
  (height * 0.5 + 0.5) * coverage,
  coverage,
];

const through = (impostorSurface: DataTexture, fixture: ImpostorFixture) => {
  const frame = impostorFixture(fixture);
  const ctx = stubShaderContext(frame, sheetUniforms(fixture.views), {impostorSurface});
  return {...frame, ...ImpostorSurface.frameStage!.transform(frame, ctx)}.impostor!;
};

const read = (node: Node) => evaluateNode(node) as number[];

const expectNear = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i], `component ${i} of ${actual}, ${expected}`).toBeCloseTo(value, 5));
};

const EYES = {
  perspective: [5, 3, 4, 1],
  orthographic: [0.5, 0.7, -0.4, 0],
  'below the horizon': [5, -2, 4, 1],
} as const;

describe('ImpostorSurface', () => {
  test('is a frame stage in the band Surface that declares its texture', () => {
    expect(ImpostorSurface.name).toBe('impostorSurface');
    expect(ImpostorSurface.textures).toEqual({impostorSurface: {}});
    expect(ImpostorSurface.frameStage!.order).toBe(FrameOrder.Surface);
  });

  test.each(Object.entries(EYES))('looks for the surface where the ray meets the plane of each picture, %s', (_, eye) => {
    const impostor = through(
      sheetOf(() => surfaceAt(0.5)),
      {eye},
    );

    const lookups = lookupsOf(impostor.at![0]).map(({uvNode}) => read(uvNode!));
    const hits = planeHitsOf(impostor).map(({uv}) => uv.toArray());
    const byCell = (a: number[], b: number[]) => Math.floor(a[0]! * VIEWS) - Math.floor(b[0]! * VIEWS) || a[1]! - b[1]!;
    lookups.sort(byCell);
    hits.sort(byCell);
    expect(lookups).toHaveLength(3);
    lookups.forEach((lookup, k) => expectNear(lookup, hits[k]!));
  });

  // away from the centre the planes lie at three distances along the ray, of which the shared one is the mean
  test.each(Object.entries(EYES))('a flat surface reads every picture where the ray meets its plane, %s', (_, eye) => {
    const impostor = through(
      sheetOf(() => surfaceAt(0)),
      {eye, quad: [0, 0]},
    );

    const hits = planeHitsOf(impostor);
    impostor.at!.forEach((at, k) => expectNear(read(at), hits[k]!.uv.toArray()));
  });

  test.each([0, 1, 2])('one shared distance, picture %i alone sees the object', (seen) => {
    const weights = [0.3, 0.3, 0.3] as [number, number, number];
    weights[seen] = 0.4;
    const cells = cellsOf(impostorFixture().impostor);
    const sheet = sheetOf(([i, j]) => (cells[seen]![0] === i && cells[seen]![1] === j ? surfaceAt(0.5) : [0, 0, 0, 0]));
    const impostor = through(sheet, {weights});

    const {origin, direction} = rayOf(impostor);
    const t = (0.4 * planeHitsOf(impostor, 0.5)[seen]!.t) / 0.5;
    const point = origin.addScaledVector(direction, t);
    expect(Math.abs(t)).toBeGreaterThan(0.1);
    impostor.at!.forEach((at, k) => expectNear(read(at), uvOf(cells[k]!, point).toArray()));
  });

  test('the distance is weighted by the coverage', () => {
    const cells = cellsOf(impostorFixture().impostor);
    const coverages = [1, 0.5, 0.25];
    const weights = [0.5, 0.3, 0.2] as const;
    const impostor = through(
      sheetOf((cell) => surfaceAt(0.3, coverages[cells.findIndex(([i, j]) => i === cell[0] && j === cell[1])] ?? 0)),
      {weights},
    );

    const hits = planeHitsOf(impostor, 0.3);
    const shares = weights.map((weight, k) => weight * coverages[k]!);
    const t = shares.reduce((sum, share, k) => sum + share * hits[k]!.t, 0) / (shares.reduce((a, b) => a + b) + 0.1);
    const {origin, direction} = rayOf(impostor);
    const point = origin.addScaledVector(direction, t);
    impostor.at!.forEach((at, k) => expectNear(read(at), uvOf(cells[k]!, point).toArray()));
  });

  test('a lookup stays within the margin of its cell', () => {
    for (const quad of [
      [1.4, 1.4],
      [-1.4, -1.4],
    ] as const) {
      const impostor = through(
        sheetOf(() => surfaceAt(0.5)),
        {quad},
      );

      const offsets = impostor.at!.map((at, k) => {
        const [u, v] = read(at) as [number, number];
        const [i, j] = cellsOf(impostor)[k]!;
        return Math.max(Math.abs(u * VIEWS - i - 0.5), Math.abs(v * VIEWS - j - 0.5));
      });
      // 33/32 of the picture, which fills 15/16 of its cell
      const farthest = (33 / 64) * (15 / 16);
      for (const offset of offsets) expect(offset).toBeLessThan(farthest + 1e-6);
      expect(Math.max(...offsets)).toBeCloseTo(farthest, 5);
    }
  });

  test.each([0, 0.7])('the normal is that of the object, turned by the yaw %f of the sprite', (yaw) => {
    const normal = new Vector3(0.5, 0.6, 0.45).normalize();
    const sheet = sheetOf((cell) => {
      const {right, up} = basisOf(cell);
      const coverage = cell[0] % 2 ? 1 : 0.4;
      return [(normal.dot(right) * 0.5 + 0.5) * coverage, (normal.dot(up) * 0.5 + 0.5) * coverage, 0.5 * coverage, coverage];
    });

    const impostor = through(sheet, {yaw});

    expectNear(read(impostor.normal!), normal.applyAxisAngle(new Vector3(0, 1, 0), yaw).toArray());
  });

  test('the pictures weigh in on the normal by weight and coverage', () => {
    const weights = [0.5, 0.3, 0.2] as const;
    const cells = cellsOf(impostorFixture().impostor);
    const coverages = [0.4, 1, 0.8];
    const impostor = through(
      sheetOf((cell) => surfaceAt(0, coverages[cells.findIndex(([i, j]) => i === cell[0] && j === cell[1])] ?? 0)),
      {weights},
    );

    // seen head on, each picture answers its own direction
    const expected = new Vector3();
    cells.forEach((cell, k) => expected.addScaledVector(basisOf(cell).normal, weights[k]! * coverages[k]!));
    expectNear(read(impostor.normal!), expected.normalize().toArray());
  });

  // a picture beside the view may lie along the ray or face away from it, with few pictures and a near eye
  // or an eye almost straight below
  test.each([
    ['4 views, 2 radii off', 4, [1.2, 0.8, Math.sqrt(4 - 1.44 - 0.64), 1]],
    ['12 views, almost straight below', 12, [0.05, -5, 0, 1]],
  ] as const)('a picture the ray runs along does not carry the lookups away, %s', (_, views, eye) => {
    const height = 0.5;
    // one value in every picture, whatever the size of the sheet
    const sheet = sheetOf(() => surfaceAt(height));
    let bounded = 0;
    for (let qy = -1.4; qy <= 1.41; qy += 0.35) {
      for (let qx = -1.4; qx <= 1.41; qx += 0.35) {
        const impostor = through(sheet, {eye, views, quad: [qx, qy]});
        const cells = cellsOf(impostor);
        const weights = read(impostor.weights);
        const {origin, direction} = rayOf(impostor);

        let sum = 0;
        cells.forEach((cell, k) => {
          const {normal} = basisOf(cell, views);
          const slope = direction.dot(normal);
          if (slope > -0.1) bounded++;
          const t = (height - origin.dot(normal)) / Math.min(slope, -0.1);
          expect(Math.abs(t)).toBeLessThanOrEqual((height + origin.length()) / 0.1);
          sum += weights[k]! * t;
        });
        const point = origin.clone().addScaledVector(direction, sum / 1.1);

        impostor.at!.forEach((at, k) => {
          expect(read(at).every(Number.isFinite)).toBe(true);
          expectNear(read(at), uvOf(cells[k]!, point, views).toArray());
        });
        expect(read(impostor.normal!).every(Number.isFinite)).toBe(true);
      }
    }
    expect(bounded).toBeGreaterThan(0);
  });

  test('without coverage every picture is read at the point of the quad, and nothing is NaN', () => {
    const impostor = through(
      sheetOf(() => [0, 0, 0, 0]),
      {},
    );

    const {origin} = rayOf(impostor);
    impostor.at!.forEach((at, k) => expectNear(read(at), uvOf(cellsOf(impostor)[k]!, origin).toArray()));
    expect(read(impostor.normal!)).toEqual([0, 0, 0]);
  });

  test('reads six texels, each at the level of the sprite', () => {
    const impostor = through(
      sheetOf(() => surfaceAt(0)),
      {},
    );

    const lookups = lookupsOf(impostor.normal!);
    expect(lookups).toHaveLength(6);
    for (const {levelNode} of lookups) expect(levelNode).toBe(flat(impostor.level));
  });

  test('passes on the rest of the frame', () => {
    const frame = impostorFixture();
    const {at, normal, ...rest} = ImpostorSurface.frameStage!.transform(frame, stubShaderContext(frame, SHEET_UNIFORMS))
      .impostor!;

    expect(at).toHaveLength(3);
    expect(normal).toBeDefined();
    expect(rest).toEqual(frame.impostor);
  });

  test('refuses a frame without the pictures of an impostor', () => {
    const ctx = stubShaderContext();
    expect(() => ImpostorSurface.frameStage!.transform(ctx.frame, ctx)).toThrow(
      new Error('ImpostorSurface: the frame holds no impostor — the kind or the pass needs ImpostorView'),
    );
  });
});
