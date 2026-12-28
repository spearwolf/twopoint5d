import {vec2} from 'three/tsl';
import {type Box3, type Node, Vector3} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {PlantingBudget} from '../fields/PlantingBudget.js';
import {Terrain, type TerrainOptions} from './Terrain.js';

const hills = (x: number, z: number): number => 20 * Math.sin(x / 37) * Math.cos(z / 29) + 0.05 * x;
const renderer = {copyTextureToTexture: vi.fn()};
const xzNode = vec2(1, 2) as unknown as Node<'vec2'>;

const TWO_LEVELS = [
  {tileSize: 8, view: 40, texels: 8},
  {tileSize: 32, view: 160, texels: 8},
] as const;

let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  renderer.copyTextureToTexture.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Updates until the tiles that came have grown to their full weight. */
const grow = (terrain: Terrain): void => {
  for (let i = 0; i < 12; i++) {
    clock += 100;
    terrain.update(renderer);
  }
};

/** Follows and works everything out: the clock stands still meanwhile, so the budget never ends. */
const settle = (terrain: Terrain, x: number, z: number): void => {
  terrain.follow(x, z);
  terrain.budget.update(0);
  grow(terrain);
};

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

describe('Terrain', () => {
  describe('height()', () => {
    test('answers the function at every sample and the triangle that is drawn between them', () => {
      const terrain = new Terrain({heightAt: hills, levels: [{tileSize: 8, view: 40, texels: 8}]});
      settle(terrain, 3, -5);
      for (const [x, z] of [
        [0, 0],
        [8, -8],
        [-7, 5],
        [3, -16],
      ] as const) {
        expect(terrain.height(x, z)).toBeCloseTo(hills(x, z), 5);
      }
      expect(terrain.height(2.5, 3)).toBeCloseTo((hills(2, 3) + hills(3, 3)) / 2, 5);
      expect(terrain.height(2.25, 3.5)).toBeCloseTo(0.25 * hills(2, 3) + 0.25 * hills(3, 3) + 0.5 * hills(2, 4), 5);
      expect(terrain.height(2.75, 3.5)).toBeCloseTo(0.25 * hills(3, 4) + 0.25 * hills(2, 4) + 0.5 * hills(3, 3), 5);
      terrain.dispose();
    });

    test('is continuous across the borders of tiles and across the seam of the tape', () => {
      const terrain = new Terrain({heightAt: hills, levels: [{tileSize: 8, view: 40, texels: 8}]});
      settle(terrain, 100, 100);
      for (let x = 82; x < 118; x += 0.5) {
        const from = terrain.height(x - 1e-7, 101.3);
        expect(Math.abs(terrain.height(x + 1e-7, 101.3) - from)).toBeLessThan(1e-4);
      }
      terrain.dispose();
    });

    test('asks the function where no level holds the place, and before anything is worked out', () => {
      const heightAt = vi.fn(hills);
      const terrain = new Terrain({heightAt, levels: [{tileSize: 8, view: 40, texels: 8}]});
      expect(terrain.height(0.3, 0.4)).toBe(hills(0.3, 0.4));
      settle(terrain, 0, 0);
      heightAt.mockClear();
      expect(terrain.height(0.3, 0.4)).not.toBe(hills(0.3, 0.4));
      expect(heightAt).not.toHaveBeenCalled();
      expect(terrain.height(500.3, 0.4)).toBe(hills(500.3, 0.4));
      terrain.dispose();
    });

    test('tells the function how far apart the samples of its level lie, and nothing where no level is worked out', () => {
      const heightAt = vi.fn((_x: number, _z: number, spacing = 0) => spacing);
      const terrain = new Terrain({heightAt, levels: TWO_LEVELS});
      expect(terrain.height(3, 4)).toBe(0);
      expect(heightAt).toHaveBeenLastCalledWith(3, 4);
      settle(terrain, 0, 0);
      expect(new Set(heightAt.mock.calls.slice(1).map((call) => call[2]))).toEqual(new Set([1, 4]));
      // the fine level near by, the coarse one beyond it
      expect(terrain.height(3, 4)).toBe(1);
      expect(terrain.height(60, 4)).toBe(4);
      expect(terrain.height(500, 4)).toBe(0);
      heightAt.mockClear();
      terrain.normal(500, 4, new Vector3());
      expect(heightAt.mock.calls.every((call) => call.length === 2)).toBe(true);
      terrain.dispose();
    });

    test('a place left and visited again answers the same bits', () => {
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS});
      const places = [
        [0.1, 0.2],
        [-13.7, 9.3],
        [44.4, -31.9],
      ] as const;
      settle(terrain, 0, 0);
      const first = places.map(([x, z]) => terrain.height(x, z));
      settle(terrain, 37, 12);
      settle(terrain, 5000, -900);
      settle(terrain, 0, 0);
      expect(places.map(([x, z]) => terrain.height(x, z))).toEqual(first);
      terrain.dispose();
    });

    test('after a jump farther than the window nothing of the old land is answered', () => {
      const terrain = new Terrain({heightAt: (x) => x, levels: TWO_LEVELS});
      settle(terrain, 0, 0);
      terrain.follow(10_000, 0);
      for (let x = 9_900; x < 10_100; x += 7) expect(terrain.height(x, 0)).toBe(x);
      terrain.dispose();
    });

    test('blends from the finer level into the coarser over the outer half tile', () => {
      // the fine level sees the bump between two samples of the coarse one, 4 apart
      const heightAt = (x: number) => (Math.abs(x % 4) === 2 ? 1 : 0);
      const terrain = new Terrain({heightAt, levels: TWO_LEVELS});
      settle(terrain, 4, 4);
      // fine: tiles -2 to 2 of 8, from -16 to 24
      expect(terrain.height(2, 4)).toBe(1);
      expect(terrain.height(18, 4)).toBe(1);
      expect(terrain.height(22, 4)).toBeCloseTo(0.5, 2);
      expect(terrain.height(26, 4)).toBe(0);
      terrain.dispose();
    });

    test('refuses what is not finite', () => {
      const terrain = new Terrain({heightAt: hills});
      expect(errorOf(() => terrain.height(Number.NaN, 0)).message).toBe('Terrain#height(): x must be a finite number, got NaN');
      expect(errorOf(() => terrain.height(0, Number.POSITIVE_INFINITY)).message).toBe(
        'Terrain#height(): z must be a finite number, got Infinity',
      );
      terrain.dispose();
    });
  });

  describe('normal()', () => {
    test('answers the slope, within the levels and beyond them', () => {
      const terrain = new Terrain({heightAt: (x, z) => 0.5 * x - 0.25 * z, levels: TWO_LEVELS});
      settle(terrain, 0, 0);
      const expected = new Vector3(-0.5, 1, 0.25).normalize();
      const target = new Vector3();
      for (const [x, z] of [
        [0.3, 0.4],
        [19, 3],
        [60, -60],
        [900, 900],
      ] as const) {
        expect(terrain.normal(x, z, target)).toBe(target);
        expect(target.distanceTo(expected)).toBeLessThan(1e-4);
      }
      expect(() => terrain.normal(Number.NaN, 0, target)).toThrow('Terrain#normal(): x must be a finite number, got NaN');
      terrain.dispose();
    });
  });

  test('the window holds every place of its view but the quarter tile it lags behind, wherever the point lies', () => {
    for (const [tileSize, view] of [
      [8, 40],
      [10, 35],
      [0.1, 0.7],
      [3.3, 9.9],
    ] as const) {
      const heightAt = vi.fn(() => 0);
      const terrain = new Terrain({heightAt, levels: [{tileSize, view, texels: 4}]});
      const reach = view / 2 - tileSize / 4 - 1e-6 * tileSize;
      for (let k = 0; k < 60; k++) {
        const x = k * 0.137 * tileSize - 5 * tileSize;
        const z = -k * 0.093 * tileSize;
        settle(terrain, x, z);
        heightAt.mockClear();
        for (const dx of [-reach, 0, reach]) for (const dz of [-reach, 0, reach]) terrain.height(x + dx, z + dz);
        // a place that is not held asks the function
        expect(heightAt, `tiles of ${tileSize}, a view of ${view}, step ${k}`).not.toHaveBeenCalled();
      }
      terrain.dispose();
    }
  });

  test('pacing to and fro over the border of a tile works nothing out anew', () => {
    const heightAt = vi.fn(() => 0);
    const terrain = new Terrain({heightAt, levels: [{tileSize: 8, view: 40, texels: 4}]});
    settle(terrain, 3.5, 4);
    heightAt.mockClear();
    for (let i = 0; i < 10; i++) settle(terrain, i % 2 === 0 ? 4.5 : 3.5, 4);
    expect(heightAt).not.toHaveBeenCalled();
    settle(terrain, 5.6, 4);
    expect(heightAt).toHaveBeenCalled();
    terrain.dispose();
  });

  test('a tile that comes grows out of the coarse land over half a second, and one that goes, goes at once', () => {
    // the fine level sees the bump between two samples of the coarse one, 4 apart
    const heightAt = (x: number) => (Math.abs(x % 4) === 2 ? 1 : 0);
    const terrain = new Terrain({heightAt, levels: TWO_LEVELS});
    settle(terrain, 4, 4);
    expect(terrain.height(26, 4)).toBe(0);
    terrain.follow(28, 4);
    terrain.budget.update(0);
    const heights: number[] = [];
    for (let i = 0; i < 11; i++) {
      clock += 100;
      terrain.update(renderer);
      heights.push(terrain.height(26, 4));
    }
    // the first step is that of a frame
    expect(heights[0]).toBeLessThan(0.05);
    expect(heights.every((height, i) => i === 0 || height >= heights[i - 1]!)).toBe(true);
    expect(heights[2]).toBeCloseTo(0.44, 1);
    expect(heights[5]).toBe(1);
    // a pause counts as a tenth of a second at most
    terrain.follow(100, 4);
    terrain.budget.update(0);
    expect(terrain.height(26, 4)).toBe(0);
    terrain.update(renderer);
    clock += 60_000;
    terrain.update(renderer);
    expect(terrain.height(98, 4)).toBeCloseTo(0.24, 1);
    terrain.dispose();
  });

  describe('the work', () => {
    test('a step works one row, and a frame runs over its budget by one row at most', () => {
      const texels = 8;
      const heightAt = vi.fn(() => {
        clock += 0.1;
        return 0;
      });
      const terrain = new Terrain({heightAt, levels: [{tileSize: 8, view: 40, texels}]});
      terrain.follow(4, 4);
      const row = (texels + 3) * 0.1;
      while (!terrain.budget.settled) {
        const start = clock;
        terrain.budget.update(0);
        expect(clock - start).toBeLessThanOrEqual(3 + row + 1e-6);
      }
      expect(heightAt).toHaveBeenCalledTimes(25 * (texels + 3) ** 2);
      terrain.dispose();
    });

    test('works the coarse level first, then the tile nearest to the point', () => {
      const terrain = new Terrain({
        heightAt: () => {
          clock += 1;
          return 0;
        },
        levels: TWO_LEVELS,
      });
      const arrived: string[] = [];
      terrain.onTile = ({min, max}) => arrived.push(`${max.x - min.x}: ${min.x}, ${min.z}`);
      terrain.follow(3, 3);
      while (!terrain.budget.settled) {
        terrain.budget.update(0);
        terrain.update(renderer);
      }
      expect(arrived[0]).toBe('32: 0, 0');
      const fine = arrived.findIndex((name) => name.startsWith('8:'));
      expect(arrived[fine]).toBe('8: 0, 0');
      expect(arrived.slice(fine).every((name) => name.startsWith('8:'))).toBe(true);
      terrain.dispose();
    });

    test('settled is false until every tile is worked out, uploaded and grown', () => {
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS});
      expect(terrain.settled).toBe(true);
      terrain.follow(0, 0);
      expect(terrain.settled).toBe(false);
      terrain.budget.update(0);
      expect(terrain.budget.settled).toBe(true);
      expect(terrain.settled).toBe(false);
      terrain.update(renderer);
      expect(terrain.settled).toBe(false);
      grow(terrain);
      expect(terrain.settled).toBe(true);
      terrain.dispose();
    });

    test('takes its turn in a budget handed in, and leaves it on dispose()', () => {
      const budget = new PlantingBudget();
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS, budget});
      expect(terrain.budget).toBe(budget);
      terrain.follow(0, 0);
      expect(budget.settled).toBe(false);
      terrain.dispose();
      expect(budget.settled).toBe(true);
    });

    test('a height that is none throws once for its tile, and the others go on', () => {
      const terrain = new Terrain({
        heightAt: (x, z) => (x === 4 && z === 4 ? Number.NaN : 1),
        levels: [{tileSize: 8, view: 24, texels: 8}],
      });
      terrain.follow(4, 4);
      const error = errorOf(() => terrain.budget.update(0));
      expect(error).toBeInstanceOf(RangeError);
      expect(error.message).toBe('Terrain: heightAt must answer a finite number from -32768 to 32768, got NaN');
      expect(() => terrain.budget.update(0)).not.toThrow();
      grow(terrain);
      expect(terrain.settled).toBe(true);
      expect(terrain.height(9, 9)).toBe(1);
      expect(() => terrain.height(4, 4)).toThrow('Terrain: heightAt must answer a finite number');
      terrain.dispose();
    });

    test('a frame with nothing new uploads nothing', () => {
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS});
      settle(terrain, 0, 0);
      expect(renderer.copyTextureToTexture).toHaveBeenCalled();
      renderer.copyTextureToTexture.mockClear();
      settle(terrain, 0, 0);
      expect(renderer.copyTextureToTexture).not.toHaveBeenCalled();
      terrain.dispose();
    });

    test('a renderer that throws leaves the tiles waiting for the next update()', () => {
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS});
      terrain.follow(0, 0);
      terrain.budget.update(0);
      const broken = {
        copyTextureToTexture: () => {
          throw new Error('not initialized');
        },
      };
      expect(() => terrain.update(broken)).toThrow('not initialized');
      expect(terrain.settled).toBe(false);
      grow(terrain);
      expect(terrain.settled).toBe(true);
      expect(terrain.height(3, 3)).toBeCloseTo(hills(3, 3), 5);
      terrain.dispose();
    });

    test('a tile left behind before its turn, in work or waiting is never uploaded', () => {
      const heightAt = vi.fn(() => {
        clock += 1;
        return 0;
      });
      const terrain = new Terrain({heightAt, levels: [{tileSize: 8, view: 24, texels: 4}]});
      const onTile = vi.fn();
      terrain.onTile = onTile;
      terrain.follow(4, 4);
      // one tile waits for the renderer, one is in work
      while (terrain.budget.settled === false && heightAt.mock.calls.length < 7 * 7 + 10) terrain.budget.update(0);
      terrain.follow(4004, 4);
      terrain.update(renderer);
      expect(renderer.copyTextureToTexture).not.toHaveBeenCalled();
      expect(onTile).not.toHaveBeenCalled();
      while (!terrain.budget.settled) {
        terrain.budget.update(0);
        terrain.update(renderer);
      }
      expect(onTile).toHaveBeenCalledTimes(9);
      terrain.dispose();
    });
  });

  describe('layers', () => {
    test('fill is called with the place and its height, on every level, with out at 0', () => {
      const places: number[][] = [];
      const terrain = new Terrain({
        heightAt: (x) => x,
        levels: TWO_LEVELS,
        layers: {
          wear: {
            texels: 2,
            fill: (x, z, height, out) => {
              expect([...out]).toEqual([0, 0, 0, 0]);
              places.push([x, z, height]);
              out[0] = 2;
              out[1] = -1;
            },
          },
        },
      });
      settle(terrain, 4, 4);
      expect(places.length).toBe((25 + 36) * 9);
      for (const [x, , height] of places) expect(height).toBeCloseTo(x!, 5);
      expect(places.some(([x]) => x! > 24)).toBe(true);
      terrain.dispose();
    });

    test('a fill that writes NaN is refused by its name', () => {
      const terrain = new Terrain({
        heightAt: () => 0,
        levels: [{tileSize: 8, view: 8, texels: 4}],
        layers: {
          wet: {
            fill: (_x, _z, _height, out) => {
              out[2] = Number.NaN;
            },
          },
        },
      });
      terrain.follow(4, 4);
      const error = errorOf(() => terrain.budget.update(0));
      const first = error instanceof AggregateError ? (error.errors[0] as Error) : error;
      expect(first.message).toBe('Terrain: the fill of the layer "wet" must write numbers, got NaN');
      terrain.dispose();
    });
  });

  describe('onTile', () => {
    test('tells of each tile with the box of its ground, and again with the same box as it goes', () => {
      const terrain = new Terrain({heightAt: (x, z) => x + z, levels: [{tileSize: 8, view: 8, texels: 4}]});
      const boxes = new Set<Box3>();
      terrain.onTile = (box, arrived) => {
        if (arrived) {
          expect(box.min.toArray()).toEqual([box.min.x, box.min.x + box.min.z, box.min.z]);
          expect(box.max.toArray()).toEqual([box.min.x + 8, box.min.x + box.min.z + 16, box.min.z + 8]);
          boxes.add(box);
        } else expect(boxes.delete(box)).toBe(true);
      };
      settle(terrain, 5, 5);
      expect(boxes.size).toBe(4);
      settle(terrain, 301, 5);
      expect(boxes.size).toBe(4);
      expect([...boxes].every(({min}) => min.x > 200)).toBe(true);
      terrain.dispose();
      expect(boxes.size).toBe(0);
    });

    test('a function set late is told of every tile held, and undefined ends it', () => {
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS});
      const first = vi.fn();
      terrain.onTile = first;
      settle(terrain, 4, 4);
      const boxes = first.mock.calls.map(([box]) => box as Box3);
      expect(boxes).toHaveLength(25 + 36);
      const late = vi.fn();
      terrain.onTile = late;
      expect(terrain.onTile).toBe(late);
      expect(new Set(late.mock.calls.map(([box]) => box as Box3))).toEqual(new Set(boxes));
      expect(late.mock.calls.every(([, arrived]) => arrived === true)).toBe(true);
      expect(first).toHaveBeenCalledTimes(boxes.length);
      terrain.onTile = late;
      expect(late).toHaveBeenCalledTimes(boxes.length);
      terrain.onTile = undefined;
      settle(terrain, 400, 4);
      expect(late).toHaveBeenCalledTimes(boxes.length);
      expect(() => {
        terrain.onTile = 3 as never;
      }).toThrow('Terrain#onTile: must be a function (box, arrived) or undefined, got 3');
      expect(() => {
        terrain.onTile = () => {
          throw new Error('boom');
        };
      }).toThrow('Terrain#onTile: more than one onTile threw');
      terrain.onTile = undefined;
      terrain.dispose();
    });

    test('what it throws comes out once the terrain is in order', () => {
      const terrain = new Terrain({heightAt: hills, levels: [{tileSize: 8, view: 24, texels: 4}]});
      terrain.onTile = () => {
        throw new Error('boom');
      };
      terrain.follow(4, 4);
      terrain.budget.update(0);
      const error = errorOf(() => terrain.update(renderer));
      expect(error).toBeInstanceOf(AggregateError);
      expect(error.message).toBe('Terrain#update(): more than one onTile threw');
      grow(terrain);
      expect(terrain.settled).toBe(true);
      expect(() => terrain.follow(400, 4)).toThrow('Terrain#follow(): more than one onTile threw');
      terrain.onTile = undefined;
      settle(terrain, 400, 4);
      expect(terrain.settled).toBe(true);
      terrain.dispose();
    });
  });

  describe('refusals', () => {
    const base = {tileSize: 8, view: 40, texels: 8};
    test.each<[string, unknown, string, typeof TypeError | typeof RangeError]>([
      ['no options', undefined, 'the options must be an object {heightAt}, got undefined', TypeError],
      ['no function', {heightAt: 3}, 'heightAt must be a function (x, z) => height, got 3', TypeError],
      ['a budget', {heightAt: hills, budget: 3}, 'budget must be a PlantingBudget, got 3', TypeError],
      [
        'no level',
        {heightAt: hills, levels: []},
        'levels must be a list of one or more {tileSize, view, texels}, got []',
        TypeError,
      ],
      ['a level', {heightAt: hills, levels: [1]}, 'levels[0] must be an object {tileSize, view, texels}, got 1', TypeError],
      [
        'a tile size',
        {heightAt: hills, levels: [{...base, tileSize: 0}]},
        'levels[0].tileSize must be a finite number above 0, got 0',
        RangeError,
      ],
      [
        'a view',
        {heightAt: hills, levels: [{...base, view: Number.NaN}]},
        'levels[0].view must be a finite number above 0, got NaN',
        RangeError,
      ],
      [
        'texels',
        {heightAt: hills, levels: [{...base, texels: 6}]},
        'levels[0].texels must be a multiple of 4, got 6',
        RangeError,
      ],
      [
        'tiles that do not nest',
        {heightAt: hills, levels: [base, {tileSize: 20, view: 200, texels: 4}]},
        'levels[1].tileSize must be a whole multiple of that of the finer level, 8, got 20',
        RangeError,
      ],
      [
        'a view that does not grow',
        {heightAt: hills, levels: [base, {tileSize: 32, view: 40, texels: 8}]},
        'levels[1].view must be larger than that of the finer level, 40, got 40',
        RangeError,
      ],
      [
        'a level as fine as the one before',
        {heightAt: hills, levels: [base, {tileSize: 32, view: 80, texels: 32}]},
        'levels[1] must be coarser than the level before it, whose cells are 1 wide, got tileSize 32 / texels 32 = 1',
        RangeError,
      ],
      [
        'a window too wide',
        {heightAt: hills, levels: [{tileSize: 10, view: 4000, texels: 64}]},
        'levels[0] would need a texture 26867 texels wide, more than 8192: 401 tiles of 10 across a view of 4000, 64 texels each — make the view smaller, the tiles larger or the texels fewer',
        RangeError,
      ],
      ['layers', {heightAt: hills, layers: 1}, 'layers must be an object of {fill} by name, got 1', TypeError],
      ['a layer', {heightAt: hills, layers: {a: {}}}, 'the layer "a" must have a fill(x, z, height, out), got {}', TypeError],
      [
        'the texels of a layer',
        {heightAt: hills, layers: {a: {fill() {}, texels: 0}}},
        'the texels of the layer "a" must be a whole number of 1 or more, got 0',
        RangeError,
      ],
    ])('new Terrain() refuses %s', (_name, options, message, type) => {
      const error = errorOf(() => new Terrain(options as TerrainOptions));
      expect(error.message).toBe(`new Terrain(): ${message}`);
      expect(error).toBeInstanceOf(type);
    });

    test('names the layer whose texture would be too wide', () => {
      const error = errorOf(() => new Terrain({heightAt: hills, levels: [base], layers: {fine: {texels: 2000, fill() {}}}}));
      expect(error.message).toMatch(/^new Terrain\(\): the layer "fine" on levels\[0\] would need a texture 12018 texels wide/);
    });

    test('follow() refuses places that are not finite and keeps its own', () => {
      const terrain = new Terrain({heightAt: hills, levels: [base]});
      settle(terrain, 0, 0);
      expect(errorOf(() => terrain.follow(0, Number.NaN)).message).toBe('Terrain#follow(): z must be a finite number, got NaN');
      expect(terrain.settled).toBe(true);
      terrain.dispose();
    });

    test('update() refuses what is no renderer', () => {
      const terrain = new Terrain({heightAt: hills, levels: [base]});
      expect(errorOf(() => terrain.update({} as never)).message).toBe(
        'Terrain#update(): the renderer must be a three.js WebGPURenderer, got {}',
      );
      terrain.dispose();
    });

    test('the nodes refuse a place that is no node and a layer there is not', () => {
      const terrain = new Terrain({heightAt: hills, levels: [base], layers: {wear: {fill() {}}, wet: {fill() {}}}});
      for (const call of ['heightNode', 'normalNode', 'heldNode'] as const) {
        const error = errorOf(() => terrain[call]({x: 1} as never));
        expect(error).toBeInstanceOf(TypeError);
        expect(error.message).toMatch(new RegExp(`^Terrain#${call}\\(\\): xz must be a TSL node, got `));
        expect((terrain[call](xzNode) as {isNode?: boolean}).isNode).toBe(true);
      }
      expect(errorOf(() => terrain.layerNode('dry', xzNode)).message).toBe(
        'Terrain#layerNode(): there is no layer "dry" — the layers are: "wear", "wet"',
      );
      expect((terrain.layerNode('wet', xzNode) as {isNode?: boolean}).isNode).toBe(true);
      const bare = new Terrain({heightAt: hills, levels: [base]});
      expect(errorOf(() => bare.layerNode('dry', xzNode)).message).toBe(
        'Terrain#layerNode(): there is no layer "dry" — the terrain has no layers',
      );
      terrain.dispose();
      bare.dispose();
    });
  });

  describe('dispose()', () => {
    test('leaves the budget to the caller, answers heights from the function and builds no node', () => {
      const terrain = new Terrain({heightAt: hills, levels: TWO_LEVELS});
      settle(terrain, 0, 0);
      expect(terrain.isDisposed).toBe(false);
      terrain.dispose();
      terrain.dispose();
      expect(terrain.isDisposed).toBe(true);
      expect(terrain.settled).toBe(true);
      expect(terrain.height(0.3, 0.7)).toBe(hills(0.3, 0.7));
      expect(() => terrain.heightNode(xzNode)).toThrow('Terrain#heightNode(): the terrain is disposed');
      renderer.copyTextureToTexture.mockClear();
      terrain.follow(100, 100);
      terrain.budget.update(0);
      terrain.update(renderer);
      expect(renderer.copyTextureToTexture).not.toHaveBeenCalled();
      expect(() => terrain.follow(Number.NaN, 0)).toThrow('Terrain#follow()');
    });

    test('called from heightAt ends the work', () => {
      const terrain: Terrain = new Terrain({
        heightAt: () => {
          terrain.dispose();
          return 0;
        },
        levels: [{tileSize: 8, view: 24, texels: 4}],
      });
      terrain.follow(0, 0);
      expect(() => terrain.budget.update(0)).not.toThrow();
      expect(terrain.settled).toBe(true);
    });
  });
});
