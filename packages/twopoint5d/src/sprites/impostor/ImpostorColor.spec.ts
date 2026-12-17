import {materialAlphaTest, screenCoordinate, vec2, vec3} from 'three/tsl';
import {DataTexture, FloatType, type Node, RGBAFormat, type UniformNode, Vector2} from 'three/webgpu';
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

const trustNode = (trust: readonly [number, number, number]) => vec3(...trust) as unknown as Node<'vec3'>;

const drawnWith = (impostorColor: DataTexture, fixture: ImpostorFixture = {}, trust?: readonly [number, number, number]) => {
  const {impostor, ...frame} = impostorFixture(fixture);
  const ctx = stubShaderContext({...frame, impostor: {...impostor, ...(trust && {trust: trustNode(trust)})}}, SHEET_UNIFORMS, {
    impostorColor,
  });
  return ImpostorColor.colorSource!(ctx.frame, ctx);
};

const drawn = (...args: Parameters<typeof drawnWith>) => evaluateNode(drawnWith(...args)) as Rgba;

// the alpha drawn for a coverage, over 8 × 8 pixels
const alphasOf = (coverage: number) => alphasWith(drawnWith(sheetOf(() => [0, 0, 0, coverage])));

const alphasWith = (color: Node) => {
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

  describe('with the trust in each picture', () => {
    const weights = [0.5, 0.3, 0.2] as const;
    const cells = cellsOf(impostorFixture().impostor);
    /** One texel for each of the three pictures. */
    const sheetWith = (texels: readonly Rgba[]) =>
      sheetOf((cell) => texels[cells.findIndex(([i, j]) => i === cell[0] && j === cell[1])] ?? [9, 9, 9, 9]);
    const RED: Rgba = [1, 0, 0, 1];
    const GREEN: Rgba = [0, 1, 0, 1];
    const EMPTY: Rgba = [0, 0, 0, 0];

    test('a picture counts for the colour as far as it is trusted', () => {
      expectNear(drawn(sheetWith([RED, GREEN, EMPTY]), {weights}, [1, 0.5, 1]), [0.5 / 0.65, 0.15 / 0.65, 0, 1]);
    });

    test('one that is not trusted does not count for the coverage, neither for nor against it', () => {
      const hidden = drawnWith(sheetWith([RED, RED, GREEN]), {weights}, [1e-6, 1e-6, 1]);
      expect(new Set(alphasWith(hidden))).toEqual(new Set([1]));
      expectNear(evaluateNode(hidden) as Rgba, [0, 1, 0, 1]);
      const open = drawnWith(sheetWith([EMPTY, RED, GREEN]), {weights}, [1, 1e-6, 1]);
      expect(new Set(alphasWith(open))).toEqual(new Set([0]));
    });

    test('one that sees nothing speaks against the coverage, however little the others are trusted', () => {
      const color = drawnWith(sheetWith([RED, EMPTY, EMPTY]), {weights: [0.8, 0.1, 0.1]}, [0.05, 1, 1]);
      expect(new Set(alphasWith(color))).toEqual(new Set([0]));
    });

    test('what a partly covered texel leaves open speaks against the coverage, however little it is trusted', () => {
      // 0.2 · 0.8 of 0.2 · 0.8 + 0.2 is 0.44: over every threshold around 0.33, under every one around 0.55
      const color = drawnWith(
        sheetOf(() => [0.8, 0, 0, 0.8]),
        {weights},
        [0.2, 0.2, 0.2],
      );
      alphaTest.value = 0.33;
      expect(new Set(alphasWith(color))).toEqual(new Set([1]));
      alphaTest.value = 0.55;
      expect(new Set(alphasWith(color))).toEqual(new Set([0]));
    });

    test('where none is trusted and all three cover the point in full there is no hole', () => {
      const color = drawnWith(sheetWith([RED, RED, RED]), {weights}, [0.005, 0.005, 0.005]);
      expect(new Set(alphasWith(color))).toEqual(new Set([1]));
    });
  });

  test('no coverage gives no NaN', () => {
    const empty = sheetOf(() => [0, 0, 0, 0]);
    expect(drawn(empty)).toEqual([0, 0, 0, 0]);
    expect(drawn(empty, {}, [1, 1, 1])).toEqual([0, 0, 0, 0]);
  });

  test('without an alpha test of the material no empty pixel is drawn', () => {
    alphaTest.value = 0;

    expect(new Set(alphasOf(0))).toEqual(new Set([0]));
    expect(new Set(alphasOf(0.11))).toEqual(new Set([1]));
  });

  test('the threshold is spread by 0.1 around the alpha test over neighbouring pixels', () => {
    expect(new Set(alphasOf(0.39))).toEqual(new Set([0]));
    expect(new Set(alphasOf(0.61))).toEqual(new Set([1]));
    const covered = alphasOf(0.5).filter((alpha) => alpha === 1).length;
    expect(covered).toBeGreaterThan(24);
    expect(covered).toBeLessThan(40);

    alphaTest.value = 0.75;
    expect(new Set(alphasOf(0.64))).toEqual(new Set([0]));
    expect(new Set(alphasOf(0.86))).toEqual(new Set([1]));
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
