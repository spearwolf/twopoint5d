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
});
