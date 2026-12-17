import {materialAlphaTest, screenCoordinate, vec2} from 'three/tsl';
import {DataTexture, FloatType, RGBAFormat, type UniformNode, Vector2} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';

import {
  cellsOf,
  type ImpostorFixture,
  impostorFixture,
  lookupsOf,
  planeHitsOf,
  SHEET_UNIFORMS,
  sheetOf,
  VIEWS,
} from '../../testing/impostorFixtures.js';
import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import type {ImpostorFrameNodes} from './impostorNodes.js';
import {flat} from './impostorNodes.js';
import {ImpostorColor} from './ImpostorColor.js';

// what three fills in while it renders, as uniforms a spec writes
vi.mock('three/tsl', async (importOriginal) => {
  const tsl = await importOriginal<typeof import('three/tsl')>();
  const three = await import('three/webgpu');
  return {...tsl, materialAlphaTest: tsl.uniform(0.5), screenCoordinate: tsl.uniform(new three.Vector2())};
});

const alphaTest = materialAlphaTest as unknown as UniformNode<'float', number>;
const pixel = screenCoordinate as unknown as UniformNode<'vec2', Vector2>;

type Rgba = [number, number, number, number];

const drawnWith = (impostorColor: DataTexture, fixture: ImpostorFixture = {}, at?: ImpostorFrameNodes['at']) => {
  const {impostor, ...frame} = impostorFixture(fixture);
  const ctx = stubShaderContext({...frame, impostor: {...impostor, at}}, SHEET_UNIFORMS, {impostorColor});
  return ImpostorColor.colorSource!(ctx.frame, ctx);
};

const drawn = (...args: Parameters<typeof drawnWith>) => evaluateNode(drawnWith(...args)) as Rgba;

// the alpha drawn for a coverage, over 8 × 8 pixels
const alphasOf = (coverage: number) => {
  const color = drawnWith(sheetOf(() => [0, 0, 0, coverage]));
  return Array.from({length: 64}, (_, i) => {
    pixel.value.set((i % 8) + 0.5, Math.floor(i / 8) + 0.5);
    return (evaluateNode(color) as Rgba)[3];
  });
};

const expectNear = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i], `component ${i} of ${actual}, ${expected}`).toBeCloseTo(value, 5));
};

beforeEach(() => {
  alphaTest.value = 0.5;
  pixel.value.set(0.5, 0.5);
});

describe('ImpostorColor', () => {
  test('is a color source that declares its texture', () => {
    expect(ImpostorColor.name).toBe('impostorColor');
    expect(ImpostorColor.textures).toEqual({impostorColor: {}});
  });

  test('the colour is divided by its coverage, and its alpha is 0 or 1', () => {
    expectNear(drawn(sheetOf(() => [0.2, 0.4, 0.1, 0.8])), [0.25, 0.5, 0.125, 1]);
    expect(drawn(sheetOf(() => [0.05, 0.1, 0.02, 0.2]))[3]).toBe(0);
  });

  test('the pictures count by weight and coverage', () => {
    const weights = [0.5, 0.3, 0.2] as const;
    const cells = cellsOf(impostorFixture().impostor);
    const texels: Rgba[] = [
      [1, 0, 0, 1],
      [0, 0.8, 0, 0.8],
      [0, 0, 0, 0],
    ];
    const sheet = sheetOf((cell) => texels[cells.findIndex(([i, j]) => i === cell[0] && j === cell[1])] ?? [9, 9, 9, 9]);

    expectNear(drawn(sheet, {weights}), [0.5 / 0.74, 0.24 / 0.74, 0, 1]);
  });

  test('no coverage gives no NaN', () => {
    const empty = sheetOf(() => [0, 0, 0, 0]);
    expect(drawn(empty)).toEqual([0, 0, 0, 0]);
  });

  test('without an alpha test of the material no empty pixel is drawn', () => {
    alphaTest.value = 0;

    expect(new Set(alphasOf(0))).toEqual(new Set([0]));
    expect(new Set(alphasOf(0.21))).toEqual(new Set([1]));
  });

  test('the threshold is spread by 0.2 around the alpha test over neighbouring pixels', () => {
    expect(new Set(alphasOf(0.29))).toEqual(new Set([0]));
    expect(new Set(alphasOf(0.71))).toEqual(new Set([1]));
    const covered = alphasOf(0.5).filter((alpha) => alpha === 1).length;
    expect(covered).toBeGreaterThan(24);
    expect(covered).toBeLessThan(40);

    alphaTest.value = 0.75;
    expect(new Set(alphasOf(0.54))).toEqual(new Set([0]));
    expect(new Set(alphasOf(0.96))).toEqual(new Set([1]));
  });

  test('reads where the surface says, at the level of the sprite', () => {
    const at = [vec2(0.1, 0.2), vec2(0.3, 0.4), vec2(0.5, 0.6)] as unknown as ImpostorFrameNodes['at'];
    const level = impostorFixture().impostor.level;
    const ctx = stubShaderContext({
      ...impostorFixture(),
      impostor: {...impostorFixture().impostor, level, at},
    });

    const lookups = lookupsOf(ImpostorColor.colorSource!(ctx.frame, ctx));

    expect(new Set(lookups.map(({uvNode}) => uvNode))).toEqual(new Set(at));
    expect(lookups).toHaveLength(3);
    for (const {levelNode} of lookups) expect(levelNode).toBe(flat(level));
  });

  test('without a surface the colour is blended at the planes', () => {
    // a sheet whose texels answer where they lie
    const size = 32 * VIEWS;
    const data = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) data.set([(x + 0.5) / size, (y + 0.5) / size, 0, 1], (y * size + x) * 4);
    }
    const map = new DataTexture(data, size, size, RGBAFormat, FloatType);
    const weights = [0.5, 0.3, 0.2] as const;
    const fixture: ImpostorFixture = {weights, quad: [0.6, 0.5]};

    const [u, v] = drawn(map, fixture);

    const expected = new Vector2();
    planeHitsOf(impostorFixture(fixture).impostor).forEach(({uv}, k) => expected.addScaledVector(uv, weights[k]!));
    expect(Math.abs(u - expected.x)).toBeLessThan(1 / size);
    expect(Math.abs(v - expected.y)).toBeLessThan(1 / size);
  });

  test('refuses a frame without the pictures of an impostor', () => {
    const ctx = stubShaderContext();
    expect(() => ImpostorColor.colorSource!(ctx.frame, ctx)).toThrow(
      new Error('ImpostorColor: the frame holds no impostor — the kind or the pass needs ImpostorView'),
    );
  });
});
