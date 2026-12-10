import {Matrix4} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {AABB2} from './AABB2.js';
import {Map2DTileCoords} from './Map2DTileCoords.js';
import {Map2DTileCoordsUtil} from './Map2DTileCoordsUtil.js';
import {RectangularVisibilityArea} from './RectangularVisibilityArea.js';
import type {IMap2DTileCoords} from './types.js';

function ids(tiles: IMap2DTileCoords[] | undefined): string[] {
  return (tiles ?? []).map((t) => t.id).sort();
}

function views(tiles: IMap2DTileCoords[] | undefined): string[] {
  return (tiles ?? []).map((t) => `${t.id} ${t.view.left} ${t.view.top} ${t.view.width} ${t.view.height}`).sort();
}

describe('RectangularVisibilityArea', () => {
  describe('computeVisibleTiles()', () => {
    let tileCoords: Map2DTileCoordsUtil;
    let matrixWorld: Matrix4;

    beforeEach(() => {
      tileCoords = new Map2DTileCoordsUtil(100, 100);
      matrixWorld = new Matrix4();
    });

    test('returns undefined while one of its sides is zero', () => {
      expect(new RectangularVisibilityArea(0, 240).computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)).toBeUndefined();
      expect(new RectangularVisibilityArea(320, 0).computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)).toBeUndefined();
    });

    test('classifies every tile as created on the first call and says so', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const result = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;

      expect(result.tiles.length).toBeGreaterThan(0);
      expect(result.createTiles).toHaveLength(result.tiles.length);
      expect(result.reuseTiles).toHaveLength(0);
      expect(result.removeTiles).toHaveLength(0);
      expect(result.changed).toBe(true);
    });

    test('hands back the same result, marked unchanged, while nothing moves', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const tilesRef = first.tiles;

      const second = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;

      expect(second).toBe(first);
      expect(second.tiles).toBe(tilesRef);
      expect(second.reuseTiles).toBe(tilesRef);
      expect(second.createTiles).toBeUndefined();
      expect(second.removeTiles).toBeUndefined();
      expect(second.changed).toBe(false);
    });

    describe('hands its last result back only for the tiles list of that result', () => {
      test('an empty list gets every tile to create', () => {
        const area = new RectangularVisibilityArea(320, 240);
        const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
        const firstIds = ids(first.tiles);
        const firstSerial = first.serial!;

        const second = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;

        expect(ids(second.createTiles)).toEqual(firstIds);
        expect(second.reuseTiles).toHaveLength(0);
        expect(second.removeTiles).toHaveLength(0);
        expect(second.serial).toBeGreaterThan(firstSerial);
      });

      test('a tile that falls out comes back in removeTiles', () => {
        const area = new RectangularVisibilityArea(320, 240);
        const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
        const firstIds = ids(first.tiles);
        const outside = new Map2DTileCoords(999, 999, new AABB2(99900, 99900, 100, 100));

        const second = area.computeVisibleTiles([outside, ...first.tiles], [0, 0], tileCoords, matrixWorld)!;

        expect(second.removeTiles).toEqual([outside]);
        expect(ids(second.reuseTiles)).toEqual(firstIds);
        expect(second.createTiles).toHaveLength(0);
      });

      test('another list of the same tiles reuses every one', () => {
        const area = new RectangularVisibilityArea(320, 240);
        const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
        const firstIds = ids(first.tiles);

        const second = area.computeVisibleTiles([...first.tiles], [0, 0], tileCoords, matrixWorld)!;

        expect(ids(second.reuseTiles)).toEqual(firstIds);
        expect(second.createTiles).toHaveLength(0);
        expect(second.removeTiles).toHaveLength(0);
      });
    });

    test('a moved center recomputes', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const firstIds = ids(first.tiles);
      const second = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;
      const third = area.computeVisibleTiles(second.tiles, [400, 0], tileCoords, matrixWorld)!;

      // the cache path answers without them
      expect(third.createTiles, 'createTiles of a recomputation').toBeDefined();
      expect(third.removeTiles, 'removeTiles of a recomputation').toBeDefined();
      expect(third.changed, 'the tile grid stands').toBe(false);
      expect(ids(third.tiles)).not.toEqual(firstIds);
    });

    test('a changed width recomputes', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;

      const firstLength = first.tiles.length;

      area.width = 640;
      const second = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;

      // the cache path answers without them
      expect(second.createTiles, 'createTiles of a recomputation').toBeDefined();
      expect(second.removeTiles, 'removeTiles of a recomputation').toBeDefined();
      expect(second.changed, 'the tile grid stands').toBe(false);
      expect(second.tiles.length).toBeGreaterThan(firstLength);
    });

    test('needsUpdate forces exactly one recompute', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const second = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;

      expect(second, 'nothing moved').toBe(first);

      area.needsUpdate = true;
      const third = area.computeVisibleTiles(second.tiles, [0, 0], tileCoords, matrixWorld)!;

      // the cache path answers without them
      expect(third.createTiles, 'the forced recompute').toBeDefined();
      expect(third.removeTiles, 'the forced recompute').toBeDefined();
      expect(area.needsUpdate, 'the flag is spent').toBe(false);

      const fourth = area.computeVisibleTiles(third.tiles, [0, 0], tileCoords, matrixWorld)!;

      expect(fourth, 'cached again').toBe(third);
      expect(fourth.createTiles, 'cached again').toBeUndefined();
    });

    test('the serial of the result moves with every recomputation and stands while the result is handed back', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const serials: (number | undefined)[] = [];
      let previous: IMap2DTileCoords[] = [];
      const call = (center: [number, number], grid = tileCoords) => {
        const result = area.computeVisibleTiles(previous, center, grid, matrixWorld)!;
        previous = result.tiles;
        serials.push(result.serial);
      };

      call([0, 0]);
      call([0, 0]); // unchanged
      call([50, 0]); // center moved
      call([50, 0]); // unchanged
      area.needsUpdate = true;
      call([50, 0]); // needsUpdate
      call([50, 0], new Map2DTileCoordsUtil(50, 50)); // another grid

      const [first] = serials;
      expect(first, 'the first result names a recomputation').toBeTypeOf('number');
      expect(serials).toEqual([first, first, first! + 1, first! + 1, first! + 2, first! + 3]);
    });

    test('offset and translate are the same instances across calls', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const offsetRef = first.offset;
      const translateRef = first.translate;

      const second = area.computeVisibleTiles(first.tiles, [400, 0], tileCoords, matrixWorld)!;

      expect(second.offset).toBe(offsetRef);
      expect(second.translate).toBe(translateRef);
    });

    test('a recomputation handed the tiles of its own last result classifies against what they were', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const before = ids(first.tiles);
      const second = area.computeVisibleTiles(first.tiles, [400, 0], tileCoords, matrixWorld)!;

      expect(ids([...(second.reuseTiles ?? []), ...(second.removeTiles ?? [])])).toEqual(before);
      expect(new Set(second.tiles).size, 'no tile twice').toBe(second.tiles.length);
    });

    test('hands back the same result object and lists on every recomputation', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const firstTiles = first.tiles;
      const second = area.computeVisibleTiles(first.tiles, [200, 0], tileCoords, matrixWorld)!;

      expect(second).toBe(first);
      expect(second.tiles).toBe(firstTiles);
    });

    test('a tile that leaves the view is removed and one that stays is reused', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const firstIds = ids(first.tiles);

      // two tile widths to the right: the view keeps a part of its columns and gains new ones
      const second = area.computeVisibleTiles(first.tiles, [200, 0], tileCoords, matrixWorld)!;

      expect(second.removeTiles!.length, 'removed').toBeGreaterThan(0);
      expect(second.reuseTiles!.length, 'reused').toBeGreaterThan(0);
      expect(second.createTiles!.length, 'created').toBeGreaterThan(0);

      for (const id of ids(second.removeTiles)) {
        expect(firstIds, `removed tile ${id} was there before`).toContain(id);
      }
      for (const id of ids(second.reuseTiles)) {
        expect(firstIds, `reused tile ${id} was there before`).toContain(id);
      }

      expect(ids(second.tiles)).toEqual(ids(second.reuseTiles!.concat(second.createTiles!)));
    });

    test('a tile of another grid is removed instead of reused', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      expect(first.tiles.length).toBeGreaterThan(0);
      // the result is written again by the next call
      const firstIds = ids(first.tiles);

      const otherGrid = new Map2DTileCoordsUtil(50, 50);
      const second = area.computeVisibleTiles(first.tiles, [0, 0], otherGrid, matrixWorld)!;

      expect(second.reuseTiles, 'nothing of the old grid is kept').toHaveLength(0);
      expect(ids(second.removeTiles), 'every tile of the old grid goes').toEqual(firstIds);
      expect(ids(second.tiles), 'the new grid is covered once').toEqual([...new Set(ids(second.tiles))]);
    });

    test('a grid of 0.1 scrolled tile by tile keeps the tile set a fresh area computes', () => {
      const grid = new Map2DTileCoordsUtil(0.1, 0.1);

      // summed up step by step, so the center carries the rounding of every step before it
      for (const axis of [0, 1] as const) {
        const area = new RectangularVisibilityArea(0.7, 0.3);
        const center: [number, number] = [0, 0];
        let previous: IMap2DTileCoords[] = [];

        for (let i = 0; i < 40; i++) {
          center[axis] -= 0.1;
          // `previous` can be the `tiles` of the last result, which the call writes again
          const before = ids(previous);
          const result = area.computeVisibleTiles(previous, [center[0], center[1]], grid, matrixWorld)!;
          previous = result.tiles;
          const fresh = new RectangularVisibilityArea(0.7, 0.3).computeVisibleTiles(
            [],
            [center[0], center[1]],
            grid,
            matrixWorld,
          )!;

          expect(ids(result.tiles), `axis ${axis}, step ${i}`).toEqual(ids(fresh.tiles));
          expect(ids([...(result.reuseTiles ?? []), ...(result.removeTiles ?? [])]), `axis ${axis}, step ${i}`).toEqual(before);
          expect(new Set(ids(result.tiles)).size, `axis ${axis}, step ${i}: no tile twice`).toBe(result.tiles.length);
        }
      }
    });

    test('a recomputation after a smaller area lays out every tile a larger one covers again', () => {
      const grid = new Map2DTileCoordsUtil(1, 1);
      const area = new RectangularVisibilityArea(10, 10);

      const large = area.computeVisibleTiles([], [0, 0], grid, matrixWorld)!;
      expect(large.tiles).toHaveLength(100);

      area.width = 2;
      area.height = 2;
      const small = area.computeVisibleTiles(large.tiles, [0, 0], grid, matrixWorld)!;
      expect(small.reuseTiles).toHaveLength(4);
      expect(small.removeTiles).toHaveLength(96);
      expect(small.createTiles).toHaveLength(0);
      const kept = ids(small.tiles);

      area.width = 6;
      area.height = 6;
      const medium = area.computeVisibleTiles(small.tiles, [0, 0], grid, matrixWorld)!;
      expect(medium.tiles).toHaveLength(36);
      expect(ids(medium.reuseTiles)).toEqual(kept);
      expect(medium.createTiles).toHaveLength(32);
      expect(medium.removeTiles).toHaveLength(0);
      expect(new Set(ids(medium.tiles)).size).toBe(36);
    });

    test('refuses a center point that is no pair of finite numbers before anything changes', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const firstTiles = [...first.tiles];
      expect(firstTiles.length).toBeGreaterThan(0);

      for (const [centerPoint, quoted] of [
        [[NaN, 0], '[NaN, 0]'],
        [[0, Infinity], '[0, Infinity]'],
        [[-Infinity, 0], '[-Infinity, 0]'],
      ] as const) {
        const compute = () => area.computeVisibleTiles(first.tiles, [centerPoint[0], centerPoint[1]], tileCoords, matrixWorld);

        expect(compute).toThrow(
          new RangeError(
            `RectangularVisibilityArea: the center point of computeVisibleTiles() must be two finite numbers, got ${quoted}`,
          ),
        );
      }

      const after = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;

      expect(after.tiles, 'the tiles of the call before').toEqual(firstTiles);
      expect(after.reuseTiles, 'the tiles handed back for reuse').toBe(after.tiles);
      expect(after.createTiles).toBeUndefined();
    });
  });

  describe('maxVisibleTiles', () => {
    let tileCoords: Map2DTileCoordsUtil;
    let matrixWorld: Matrix4;

    beforeEach(() => {
      tileCoords = new Map2DTileCoordsUtil(100, 100);
      matrixWorld = new Matrix4();
    });

    test('defaults to 10 000', () => {
      expect(new RectangularVisibilityArea().maxVisibleTiles).toBe(10_000);
    });

    test('the default area on the default grid covers more and throws', () => {
      // 320 × 240 tiles of 1
      const compute = () =>
        new RectangularVisibilityArea().computeVisibleTiles([], [0, 0], new Map2DTileCoordsUtil(1, 1), matrixWorld);

      expect(compute).toThrow(
        new RangeError(
          'RectangularVisibilityArea: the area covers 76800 tiles of the grid, more than maxVisibleTiles (10000) — make the area smaller or the tiles larger, or raise maxVisibleTiles',
        ),
      );
    });

    test('a refused call is refused again, and a raised limit answers the tiles', () => {
      const area = new RectangularVisibilityArea(320, 240);
      area.maxVisibleTiles = 4;
      const compute = () => area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld);

      expect(compute, 'the first call').toThrow(RangeError);
      expect(compute, 'the same call again, which no cached result answers').toThrow(RangeError);

      area.maxVisibleTiles = 100;
      const result = compute();
      const fresh = new RectangularVisibilityArea(320, 240).computeVisibleTiles([], [0, 0], tileCoords, matrixWorld);

      expect(ids(result?.tiles)).toEqual(ids(fresh?.tiles));
      expect(result?.tiles.length).toBeGreaterThan(0);
    });

    test('a moved center that covers more tiles is refused, and refused again', () => {
      const area = new RectangularVisibilityArea(320, 240);
      area.maxVisibleTiles = 16;

      // around [0, 0] the area spans -160 … 160 and -120 … 120: columns -2 … 1 and rows -2 … 1,
      // 4 × 4 tiles
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld);
      expect(first?.tiles, 'the tiles around [0, 0]').toHaveLength(16);

      // around [50, 0] it spans -110 … 210: columns -2 … 2, 5 × 4 tiles
      const moved = () => area.computeVisibleTiles([], [50, 0], tileCoords, matrixWorld);
      const refusal = new RangeError(
        'RectangularVisibilityArea: the area covers 20 tiles of the grid, more than maxVisibleTiles (16) — make the area smaller or the tiles larger, or raise maxVisibleTiles',
      );
      expect(moved, 'the call around [50, 0]').toThrow(refusal);
      expect(moved, 'the same call again, instead of the result around [0, 0]').toThrow(refusal);
    });

    test('a grid change a refused call saw reaches the next call that computes', () => {
      const area = new RectangularVisibilityArea(320, 240);
      // 4 × 4 tiles of 100 on grid A, ids -2 … 1 on both axes
      const gridA = new Map2DTileCoordsUtil(100, 100);
      // 8 × 6 tiles of 50 on grid B, whose ids cover those of grid A
      const gridB = new Map2DTileCoordsUtil(50, 50);
      area.maxVisibleTiles = 16;

      // copied: the list of the result is written again by the next call that computes
      const previousTiles = [...area.computeVisibleTiles([], [0, 0], gridA, matrixWorld)!.tiles];
      const previousIds = ids(previousTiles);
      expect(previousTiles, 'the tiles on grid A').toHaveLength(16);

      expect(() => area.computeVisibleTiles(previousTiles, [0, 0], gridB, matrixWorld), 'the call on grid B').toThrow(RangeError);

      area.maxVisibleTiles = 100;
      const result = area.computeVisibleTiles(previousTiles, [0, 0], gridB, matrixWorld)!;
      // given no tiles: a fresh area has no grid before it to tell the tiles of grid A apart
      const fresh = new RectangularVisibilityArea(320, 240).computeVisibleTiles([], [0, 0], gridB, matrixWorld)!;

      expect(result.reuseTiles, 'no tile of grid A is reused on grid B').toHaveLength(0);
      expect(ids(result.removeTiles)).toEqual(previousIds);
      expect(result.changed).toBe(true);
      // by id and by view: the ids of grid A recur on grid B, the views of its tiles do not
      expect(views(result.tiles)).toEqual(views(fresh.tiles));
    });

    test('a return to the grid of the last result after a refused grid change lays every tile out again', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const gridA = new Map2DTileCoordsUtil(100, 100);
      const gridB = new Map2DTileCoordsUtil(50, 50);
      area.maxVisibleTiles = 16;

      const previousTiles = [...area.computeVisibleTiles([], [0, 0], gridA, matrixWorld)!.tiles];
      expect(() => area.computeVisibleTiles(previousTiles, [0, 0], gridB, matrixWorld), 'the call on grid B').toThrow(RangeError);

      // the area knows the grid of its last result only from the snapshot the refused call has
      // overwritten, and takes the return for a change: no tile is reused by mistake
      const result = area.computeVisibleTiles(previousTiles, [0, 0], gridA, matrixWorld)!;
      const fresh = new RectangularVisibilityArea(320, 240);
      fresh.maxVisibleTiles = 16;
      const expected = fresh.computeVisibleTiles([], [0, 0], gridA, matrixWorld)!;

      expect(result.reuseTiles).toHaveLength(0);
      expect(ids(result.removeTiles)).toEqual(ids(previousTiles));
      expect(result.changed).toBe(true);
      expect(views(result.tiles)).toEqual(views(expected.tiles));
    });

    test('a grid change a refused call saw survives a switch-off', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const gridA = new Map2DTileCoordsUtil(100, 100);
      const gridB = new Map2DTileCoordsUtil(50, 50);
      area.maxVisibleTiles = 16;

      const previousTiles = [...area.computeVisibleTiles([], [0, 0], gridA, matrixWorld)!.tiles];
      expect(() => area.computeVisibleTiles(previousTiles, [0, 0], gridB, matrixWorld), 'the call on grid B').toThrow(RangeError);

      area.width = 0;
      area.computeVisibleTiles(previousTiles, [0, 0], gridB, matrixWorld);
      area.width = 320;
      area.maxVisibleTiles = 100;

      // the snapshot shows grid B; only the note of the refused call still says that the tiles come from grid A
      const result = area.computeVisibleTiles(previousTiles, [0, 0], gridB, matrixWorld)!;

      expect(result.reuseTiles).toHaveLength(0);
      expect(ids(result.removeTiles)).toEqual(ids(previousTiles));
      expect(result.changed).toBe(true);
    });

    test.each([
      [0, '0'],
      [-1, '-1'],
      [1.5, '1.5'],
      [NaN, 'NaN'],
      ['5', '"5"'],
    ])('the setter refuses %p and keeps the value it had', (value, written) => {
      const area = new RectangularVisibilityArea();
      area.maxVisibleTiles = 50;
      const write = () => {
        area.maxVisibleTiles = value as number;
      };

      expect(write).toThrow(
        new RangeError(
          `RectangularVisibilityArea: maxVisibleTiles must be a whole number of 1 or more, or Infinity, got ${written}`,
        ),
      );
      expect(area.maxVisibleTiles).toBe(50);
    });

    test('the setter takes Infinity', () => {
      const area = new RectangularVisibilityArea();
      area.maxVisibleTiles = Infinity;

      expect(area.maxVisibleTiles).toBe(Infinity);
    });
  });

  describe('atLimit', () => {
    let tileCoords: Map2DTileCoordsUtil;
    let matrixWorld: Matrix4;

    beforeEach(() => {
      tileCoords = new Map2DTileCoordsUtil(100, 100);
      matrixWorld = new Matrix4();
    });

    const tileIds = (left: number, top: number, columns: number, rows: number): string[] => {
      const all: string[] = [];
      for (let y = top; y < top + rows; y++) for (let x = left; x < left + columns; x++) all.push(`${x},${y}`);
      return all.sort();
    };

    test('atLimit takes "throw" and "cap", and refuses anything else, keeping the value it had', () => {
      const area = new RectangularVisibilityArea();
      expect(area.atLimit).toBe('throw');

      area.atLimit = 'cap';
      expect(area.atLimit).toBe('cap');
      area.atLimit = 'throw';
      expect(area.atLimit).toBe('throw');

      // a new value recomputes on the next call, the value it holds does not
      area.needsUpdate = false;
      area.atLimit = 'throw';
      expect(area.needsUpdate).toBe(false);
      area.atLimit = 'cap';
      expect(area.needsUpdate).toBe(true);
      area.atLimit = 'throw';

      for (const [value, got] of [
        ['clip', '"clip"'],
        [undefined, 'undefined'],
        [1, '1'],
      ] as const) {
        expect(() => {
          area.atLimit = value as unknown as 'cap';
        }).toThrow(new TypeError(`RectangularVisibilityArea: atLimit must be "throw" or "cap", got ${got}`));
        expect(area.atLimit).toBe('throw');
      }
    });

    test('under atLimit "cap" an area over maxVisibleTiles keeps the tiles of a rectangle in its middle, no more than maxVisibleTiles, and warns once', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        // 20 × 10 tiles of 100, from (0, 0)
        const area = new RectangularVisibilityArea(2000, 1000);
        area.maxVisibleTiles = 50;
        area.atLimit = 'cap';

        const result = area.computeVisibleTiles([], [1000, 500], tileCoords, matrixWorld)!;

        // 10 × 5 tiles: (20 - 10) / 2 columns and floor((10 - 5) / 2) rows in
        expect(ids(result.tiles)).toEqual(tileIds(5, 2, 10, 5));
        expect(result.createTiles).toHaveLength(50);
        expect(views(result.tiles)).toContain('5,2 500 200 100 100');
        expect(warn).toHaveBeenCalledOnce();
        expect(warn).toHaveBeenCalledWith(
          'RectangularVisibilityArea: the area covers 200 tiles of the grid, more than maxVisibleTiles (50), so only the 50 in its middle are kept. Raise maxVisibleTiles, make the area smaller or the tiles larger, if the tiles further out should be drawn. This warning is shown once per area.',
        );

        // another call over the limit warns no more
        const moved = area.computeVisibleTiles(result.tiles, [1100, 500], tileCoords, matrixWorld)!;
        expect(ids(moved.tiles)).toEqual(tileIds(6, 2, 10, 5));
        expect(warn).toHaveBeenCalledOnce();
      } finally {
        warn.mockRestore();
      }
    });

    test('under atLimit "cap" a capped area hands its result back while nothing changes', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const area = new RectangularVisibilityArea(2000, 1000);
        area.maxVisibleTiles = 50;
        area.atLimit = 'cap';
        const first = area.computeVisibleTiles([], [1000, 500], tileCoords, matrixWorld)!;
        const serial = first.serial;

        const second = area.computeVisibleTiles(first.tiles, [1000, 500], tileCoords, matrixWorld)!;

        expect(second.changed).toBe(false);
        expect(second.createTiles).toBeUndefined();
        expect(second.removeTiles).toBeUndefined();
        expect(second.reuseTiles).toBe(second.tiles);
        expect(second.serial).toBe(serial);
        expect(ids(second.tiles)).toEqual(tileIds(5, 2, 10, 5));
      } finally {
        warn.mockRestore();
      }
    });

    test('under atLimit "cap" a narrow area keeps a strip of at most maxVisibleTiles', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        // 200 × 1 tiles of 100, from (0, 0)
        const area = new RectangularVisibilityArea(20_000, 100);
        area.maxVisibleTiles = 50;
        area.atLimit = 'cap';

        const result = area.computeVisibleTiles([], [10_000, 50], tileCoords, matrixWorld)!;

        expect(ids(result.tiles)).toEqual(tileIds(75, 0, 50, 1));
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('switched off', () => {
    let tileCoords: Map2DTileCoordsUtil;
    let matrixWorld: Matrix4;

    beforeEach(() => {
      tileCoords = new Map2DTileCoordsUtil(100, 100);
      matrixWorld = new Matrix4();
    });

    for (const side of ['width', 'height'] as const) {
      test(`${side} 0 hands every tile back in removeTiles and lays out none`, () => {
        const area = new RectangularVisibilityArea(320, 240);
        const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
        const previousIds = ids(first.tiles);
        // read now: the next call writes the same result object again
        const firstSerial = first.serial!;
        expect(previousIds.length).toBeGreaterThan(0);

        area[side] = 0;
        const result = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld);

        expect(result).toBeDefined();
        expect(result!.tiles).toHaveLength(0);
        expect(ids(result!.removeTiles)).toEqual(previousIds);
        expect(result!.createTiles).toBeUndefined();
        expect(result!.reuseTiles).toBeUndefined();
        expect(result!.serial).toBeGreaterThan(firstSerial);

        expect(area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld), 'nothing left to take down').toBeUndefined();
      });
    }

    test('a switched-off call writes the result object of the recomputation before again, with no offset, no translate and changed false', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const firstTiles = first.tiles;
      expect(first.offset).toBeDefined();
      expect(first.translate).toBeDefined();
      expect(first.changed, 'the first result').toBe(true);

      area.width = 0;
      const off = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;

      expect(off).toBe(first);
      expect(off.tiles).toBe(firstTiles);
      expect(off.offset).toBeUndefined();
      expect(off.translate).toBeUndefined();
      expect(off.changed).toBe(false);
    });

    test('a size after 0 lays out the whole set again', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const first = area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)!;
      const firstIds = ids(first.tiles);

      area.width = 0;
      const off = area.computeVisibleTiles(first.tiles, [0, 0], tileCoords, matrixWorld)!;

      area.width = 320;
      const on = area.computeVisibleTiles(off.tiles, [0, 0], tileCoords, matrixWorld)!;

      expect(ids(on.createTiles)).toEqual(firstIds);
      expect(on.reuseTiles).toHaveLength(0);
    });
  });

  describe('width and height', () => {
    test.each([-1, NaN, Infinity, -Infinity])('the constructor refuses a width of %s', (v) => {
      const create = () => new RectangularVisibilityArea(v, 240);

      expect(create).toThrow(new RangeError(`RectangularVisibilityArea: width must be a finite number of 0 or more, got ${v}`));
    });

    test.each([-1, NaN, Infinity, -Infinity])('the constructor refuses a height of %s', (v) => {
      const create = () => new RectangularVisibilityArea(320, v);

      expect(create).toThrow(new RangeError(`RectangularVisibilityArea: height must be a finite number of 0 or more, got ${v}`));
    });

    test('a width that is a string is quoted in the message', () => {
      const create = () => new RectangularVisibilityArea('5' as unknown as number, 240);

      expect(create).toThrow(new RangeError('RectangularVisibilityArea: width must be a finite number of 0 or more, got "5"'));
    });

    test('a refused width leaves the width as it was', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const write = () => (area.width = -1);

      expect(write).toThrow(new RangeError('RectangularVisibilityArea: width must be a finite number of 0 or more, got -1'));
      expect(area.width).toBe(320);
    });

    test('a refused height leaves the height as it was', () => {
      const area = new RectangularVisibilityArea(320, 240);
      const write = () => (area.height = -1);

      expect(write).toThrow(new RangeError('RectangularVisibilityArea: height must be a finite number of 0 or more, got -1'));
      expect(area.height).toBe(240);
    });

    test('0 switches the area off and a size above 0 switches it on again', () => {
      const tileCoords = new Map2DTileCoordsUtil(100, 100);
      const matrixWorld = new Matrix4();
      const area = new RectangularVisibilityArea(320, 240);

      expect(() => (area.width = 0)).not.toThrow();
      expect(area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)).toBeUndefined();

      area.width = 320;
      expect(area.computeVisibleTiles([], [0, 0], tileCoords, matrixWorld)).toBeDefined();
    });
  });
});
