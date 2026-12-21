import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {AABB2} from '../map2d/AABB2.js';
import {Map2DTileCoords} from '../map2d/Map2DTileCoords.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares} from './FieldSquares.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SpriteField} from './SpriteField.js';

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});

let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

describe('PlantingBudget', () => {
  test('takes 3 ms a frame by default and refuses a budget that is not positive and finite', () => {
    expect(new PlantingBudget().ms).toBe(3);
    expect(new PlantingBudget(0.5).ms).toBe(0.5);
    for (const [ms, shown] of [
      [0, '0'],
      [-1, '-1'],
      [Number.NaN, 'NaN'],
      [Number.POSITIVE_INFINITY, 'Infinity'],
    ] as const) {
      const error = errorOf(() => new PlantingBudget(ms));
      expect(error).toBeInstanceOf(RangeError);
      expect(error.message).toBe(`new PlantingBudget(): ms must be a finite number above 0, got ${shown}`);
    }
  });

  test('update() refuses seconds that are negative or not finite', () => {
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const placesOf = vi.fn(() => [{x: 5, y: 0, z: 5}]);
    const squares = new FieldSquares(field, placesOf);
    squares.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 10, 10)));

    for (const [seconds, shown] of [
      [-0.1, '-0.1'],
      [Number.NaN, 'NaN'],
      [Number.POSITIVE_INFINITY, 'Infinity'],
    ] as const) {
      const error = errorOf(() => squares.budget.update(seconds));
      expect(error).toBeInstanceOf(RangeError);
      expect(error.message).toBe(`PlantingBudget#update(): seconds must be a finite number of 0 or more, got ${shown}`);
    }
    expect(placesOf).not.toHaveBeenCalled();
    expect(field.chunks).toHaveLength(0);

    squares.budget.update(0);
    expect(field.chunks).toHaveLength(1);
    field.dispose();
  });

  test('a frame with every square planted reads the clock once, for its deadline', () => {
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const squares = new FieldSquares(field, (col) => [{x: 10 * col + 5, y: 0, z: 5}]);
    squares.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 10, 10)));
    squares.createTile(new Map2DTileCoords(1, 0, new AABB2(10, 0, 10, 10)));
    squares.budget.update(1 / 60);
    expect(field.chunks).toHaveLength(2);

    const now = vi.mocked(performance.now);
    now.mockClear();
    squares.budget.update(1 / 60);
    expect(now).toHaveBeenCalledTimes(1);
    field.dispose();
  });

  test('a factory disposed by an init before the current position does not make the last one miss the frame', () => {
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const budget = new PlantingBudget(10);
    const places = () => [{x: 5, y: 0, z: 5}];
    const first: FieldSquares<typeof field> = new FieldSquares(field, places, {budget, init: () => first.dispose()});
    const second = new FieldSquares(field, places, {budget});
    const third = new FieldSquares(field, places, {budget});
    for (const squares of [first, second, third]) squares.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 10, 10)));

    budget.update(1 / 60);
    // the first one's square was freed with it; the second and the third are planted
    expect(field.chunks[0]!.spritePool!.usedCount).toBe(2);
    field.dispose();
  });

  test('an update() called from an init plants the other factories once, and the frames after go on', () => {
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const budget = new PlantingBudget(10);
    const places = (col: number) => [{x: 10 * col + 5, y: 0, z: 5}];
    let nested = 0;
    const first = new FieldSquares(field, places, {budget, init: () => nested++ === 0 && budget.update(0)});
    const second = new FieldSquares(field, places, {budget});
    const third = new FieldSquares(field, places, {budget});
    for (const squares of [first, second, third]) squares.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 10, 10)));

    budget.update(1 / 60);
    expect(nested).toBe(1);
    expect(field.chunks[0]!.spritePool!.usedCount).toBe(3);

    second.createTile(new Map2DTileCoords(1, 0, new AABB2(10, 0, 10, 10)));
    budget.update(1 / 60);
    expect(field.chunks.reduce((sum, chunk) => sum + chunk.spritePool!.usedCount, 0)).toBe(4);
    field.dispose();
  });

  test('update() names no square in the message of several failures', () => {
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const squares = new FieldSquares(field, () => {
      throw new Error('boom');
    });
    squares.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 10, 10)));
    squares.createTile(new Map2DTileCoords(1, 0, new AABB2(10, 0, 10, 10)));
    const error = errorOf(() => squares.budget.update(1 / 60));
    expect(error).toBeInstanceOf(AggregateError);
    expect(error.message).toBe('PlantingBudget#update(): more than one step of the frame failed');
    field.dispose();
  });

  test('ms can be set between frames and refuses what the constructor refuses', () => {
    const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
    const budget = new PlantingBudget(3);
    const squares = new FieldSquares(
      field,
      (col) => {
        clock += 2;
        return [{x: 10 * col + 5, y: 0, z: 5}];
      },
      {budget},
    );
    for (let col = 0; col < 20; col++) squares.createTile(new Map2DTileCoords(col, 0, new AABB2(10 * col, 0, 10, 10)));

    budget.ms = 7;
    expect(budget.ms).toBe(7);
    const start = clock;
    budget.update(1 / 60);
    expect(clock - start).toBeGreaterThan(3 + 2);
    expect(clock - start).toBeLessThanOrEqual(7 + 2);

    for (const [ms, shown] of [
      [0, '0'],
      [-1, '-1'],
      [Number.NaN, 'NaN'],
      [Number.POSITIVE_INFINITY, 'Infinity'],
    ] as const) {
      const error = errorOf(() => {
        budget.ms = ms;
      });
      expect(error).toBeInstanceOf(RangeError);
      expect(error.message).toBe(`PlantingBudget#ms: ms must be a finite number above 0, got ${shown}`);
      expect(budget.ms).toBe(7);
    }
    field.dispose();
  });

  test('settled is true without factories', () => {
    expect(new PlantingBudget().settled).toBe(true);
  });
});
