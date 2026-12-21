import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {Map2D} from '../map2d/Map2D.js';
import {Map2DTileRenderer} from '../map2d/Map2DTileRenderer.js';
import {RectangularVisibilityArea} from '../map2d/RectangularVisibilityArea.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares} from './FieldSquares.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SpriteField, type SpriteFieldHandle, type SpriteFieldPlace} from './SpriteField.js';

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
type Api = NonNullable<(typeof Kind)['__api']>;
type Handle = SpriteFieldHandle<Api>;

const SQUARE = 100;
const BUDGET_MS = 3;
// what one call of placesOf() costs on the clock: one step
const STEP_MS = 2;

// the clock of performance.now(), advanced only by placesOf()
let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// a 4 × 4 lattice in each square of 100, two milliseconds of work each
const placesOf = (col: number, row: number): SpriteFieldPlace[] => {
  clock += STEP_MS;
  const places: SpriteFieldPlace[] = [];
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) places.push({x: SQUARE * col + 12.5 + 25 * i, y: 0, z: SQUARE * row + 12.5 + 25 * j});
  }
  return places;
};

const positionsOf = (handles: readonly Handle[]) =>
  handles.map(({x, y, z}) => ({x, y, z})).sort((a, b) => a.z - b.z || a.x - b.x);

const spritesIn = (field: SpriteField<Api>) => field.chunks.reduce((sum, chunk) => sum + chunk.spritePool!.usedCount, 0);

describe('FieldSquares — the flight', () => {
  test('a camera flying 10 km in a straight line meets a field all around it, frees what lies behind, works past the budget by one step at most, and finds a square it returns to as it left it', () => {
    const field = new SpriteField(Kind, {chunkSize: SQUARE, extent: 1});
    const live = new Set<Handle>();
    // the handles of each plant of the square (2, 0), with their positions as planted
    const plantsOf20: {handles: Handle[]; positions: {x: number; y: number; z: number}[]}[] = [];
    const budget = new PlantingBudget(BUDGET_MS);
    const squares = new FieldSquares(field, placesOf, {
      budget,
      init: (handle) => {
        live.add(handle);
        if (Math.floor(handle.x / SQUARE) !== 2 || Math.floor(handle.z / SQUARE) !== 0) return;
        let plant = plantsOf20.at(-1);
        if (plant === undefined || plant.handles.length === 16) plantsOf20.push((plant = {handles: [], positions: []}));
        plant.handles.push(handle);
        plant.positions.push({x: handle.x, y: handle.y, z: handle.z});
      },
      onFree: (handle) => {
        expect(live.delete(handle), 'onFree is called once with each handle planted').toBe(true);
      },
    });
    const map = new Map2D();
    map.tileWidth = map.tileHeight = SQUARE;
    map.visibilitor = new RectangularVisibilityArea(500, 500);
    map.addTileRenderer(new Map2DTileRenderer(squares));

    // the longest a frame's planting took on the clock
    let worst = 0;
    const frame = (x: number) => {
      map.centerX = x;
      map.update();
      const start = clock;
      budget.update(1 / 60);
      worst = Math.max(worst, clock - start);
      field.update();
    };

    const expectFieldAround = (x: number) => {
      // 20 frames standing still, enough to plant every square the map holds
      for (let i = 0; i < 20; i++) frame(x);
      const {tiles} = map.tileStreamer;
      expect(tiles.length, `the tiles around ${x}`).toBeGreaterThanOrEqual(25);
      for (const tile of tiles) {
        let count = 0;
        // the lattice of a square lies within 53 of its middle, the nearest sprite of a neighbour at 63.7
        field.forEachWithin(SQUARE * tile.x + SQUARE / 2, SQUARE * tile.y + SQUARE / 2, 55, () => count++);
        expect(count, `the sprites of the square (${tile.x}, ${tile.y}) around ${x}`).toBe(16);
      }
      expect(field.chunks, `the chunks around ${x}`).toHaveLength(tiles.length);
      expect(live.size, `the live handles around ${x}`).toBe(16 * tiles.length);
      expect(spritesIn(field), `the sprites of the field around ${x}`).toBe(live.size);
      for (const handle of live) expect(handle.x, `a sprite behind the camera at ${x}`).toBeGreaterThanOrEqual(x - 350);
    };

    expectFieldAround(0);
    for (let n = 1; n <= 500; n++) {
      frame(20 * n);
      if (n % 50 === 0) expectFieldAround(20 * n);
    }
    expect(plantsOf20, 'the square (2, 0) planted at the start and freed once behind').toHaveLength(1);
    const [first] = plantsOf20;
    expect(first!.handles.every((handle) => !handle.alive)).toBe(true);

    for (let n = 499; n >= 0; n--) {
      frame(20 * n);
      if (n % 50 === 0) expectFieldAround(20 * n);
    }
    expect(plantsOf20, 'the square (2, 0) planted again on the way back').toHaveLength(2);
    const last = plantsOf20[1]!;
    expect(last.handles.every((handle) => handle.alive)).toBe(true);
    expect(positionsOf(last.handles)).toEqual(first!.positions.sort((a, b) => a.z - b.z || a.x - b.x));
    expect(last.handles.some((handle) => first!.handles.includes(handle))).toBe(false);

    // no frame worked past the budget by more than one step, and the frames did reach it
    expect(worst).toBeLessThanOrEqual(BUDGET_MS + STEP_MS);
    expect(worst).toBeGreaterThan(BUDGET_MS);

    map.dispose();
    squares.dispose();
    expect(live.size).toBe(0);
    field.dispose();
  });
});
