import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {AABB2} from '../map2d/AABB2.js';
import {Map2DTileCoords} from '../map2d/Map2DTileCoords.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares} from './FieldSquares.js';
import {type BudgetWork, PlantingBudget} from './PlantingBudget.js';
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

  describe('join() and leave()', () => {
    /** A work of `steps` steps of `cost` ms each, which notes `name` for every one. */
    const workOf = (name: string, steps: number, cost: number, log: string[]) => {
      const work = {
        left: steps,
        step(_deadline: number) {
          clock += cost;
          log.push(name);
          this.left--;
        },
        get settled() {
          return this.left === 0;
        },
      };
      return work satisfies BudgetWork;
    };

    test('steps a work while the milliseconds last, and settled counts it in', () => {
      const budget = new PlantingBudget(3);
      const log: string[] = [];
      budget.join(workOf('a', 5, 1, log));
      expect(budget.settled).toBe(false);
      budget.update(1 / 60);
      expect(log).toHaveLength(3);
      expect(budget.settled).toBe(false);
      budget.update(1 / 60);
      expect(log).toHaveLength(5);
      expect(budget.settled).toBe(true);
      budget.update(1 / 60);
      expect(log).toHaveLength(5);
    });

    test('hands each step the deadline of the frame', () => {
      const budget = new PlantingBudget(3);
      const step = vi.fn(() => {
        clock += 2;
      });
      budget.join({step, settled: false});
      clock = 100;
      budget.update(0);
      expect(step.mock.calls).toEqual([[103], [103]]);
    });

    test('a work of the page and a FieldSquares take turns within one budget', () => {
      const field = new SpriteField(Kind, {chunkSize: 10, extent: 1});
      const budget = new PlantingBudget(3);
      const log: string[] = [];
      budget.join(workOf('work', 100, 3, log));
      const squares = new FieldSquares(
        field,
        (col) => {
          clock += 3;
          log.push('field');
          return [{x: 10 * col + 5, y: 0, z: 5}];
        },
        {budget},
      );
      for (let col = 0; col < 9; col++) squares.createTile(new Map2DTileCoords(col, 0, new AABB2(10 * col, 0, 10, 10)));
      const frames = [];
      for (let i = 0; i < 4; i++) {
        const start = clock;
        log.length = 0;
        budget.update(1 / 60);
        frames.push(log.join());
        expect(clock - start).toBeLessThanOrEqual(6);
      }
      expect(frames).toEqual(['work', 'field', 'work', 'field']);
      field.dispose();
    });

    test('a work whose step throws gets no further step in the frame, the others go on, and it is asked again in the next', () => {
      const budget = new PlantingBudget(3);
      const log: string[] = [];
      const broken = vi.fn(() => {
        throw new Error('boom');
      });
      budget.join({step: broken, settled: false});
      budget.join(workOf('b', 2, 1, log));
      expect(() => budget.update(0)).toThrow('boom');
      expect(broken).toHaveBeenCalledTimes(1);
      expect(log).toEqual(['b', 'b']);
      expect(() => budget.update(0)).toThrow('boom');
      expect(broken).toHaveBeenCalledTimes(2);
    });

    test('a work that leaves in its own step gets no other, and one that joins during update() starts with the next frame', () => {
      const budget = new PlantingBudget(3);
      const log: string[] = [];
      const late = workOf('late', 1, 0, log);
      const leaving: BudgetWork = {
        step() {
          log.push('leaving');
          budget.leave(leaving);
          budget.join(late);
        },
        settled: false,
      };
      budget.join(leaving);
      budget.update(0);
      expect(log).toEqual(['leaving']);
      budget.update(0);
      expect(log).toEqual(['leaving', 'late']);
      expect(budget.settled).toBe(true);
    });

    test('joining twice and leaving without having joined do nothing', () => {
      const budget = new PlantingBudget(1);
      const log: string[] = [];
      const work = workOf('a', 2, 1, log);
      budget.leave(work);
      budget.join(work);
      budget.join(work);
      budget.update(0);
      expect(log).toEqual(['a']);
      budget.leave(work);
      budget.leave(work);
      budget.update(0);
      expect(log).toEqual(['a']);
      expect(budget.settled).toBe(true);
    });

    test('join() refuses what is no work', () => {
      const budget = new PlantingBudget();
      const refused = 'PlantingBudget#join(): work must be an object with a step() and a settled of true or false, got';
      for (const [work, shown] of [
        [undefined, 'undefined'],
        [() => {}, 'a function'],
        [{settled: false}, '{"settled": false}'],
        [{step: 1, settled: true}, '{"step": 1, "settled": true}'],
      ] as const) {
        const error = errorOf(() => budget.join(work as unknown as BudgetWork));
        expect(error).toBeInstanceOf(TypeError);
        expect(error.message.startsWith(refused), `${error.message} for ${shown}`).toBe(true);
      }
      expect(() => budget.join({step() {}, settled: 1} as unknown as BudgetWork)).toThrow(refused);
      expect(budget.settled).toBe(true);
    });
  });
});
