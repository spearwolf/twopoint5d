import {on} from '@spearwolf/eventize';
import {
  BoxGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Vector3,
} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, expectTypeOf, test, vi} from 'vitest';

import {OnFieldChange} from '../events.js';
import {AABB2} from '../map2d/AABB2.js';
import {noTileCapacity} from '../map2d/constants.js';
import {Map2D} from '../map2d/Map2D.js';
import {Map2DTileCoords} from '../map2d/Map2DTileCoords.js';
import {Map2DTileRenderer} from '../map2d/Map2DTileRenderer.js';
import {RectangularVisibilityArea} from '../map2d/RectangularVisibilityArea.js';
import type {ScatterPlace} from '../scatter/Scatter.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares, type FieldSquaresPlace, type FieldSquaresPlaces} from './FieldSquares.js';
import {ImpostorField, type ImpostorFieldHandle} from './ImpostorField.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SpriteField, type SpriteFieldHandle, type SpriteFieldPlace} from './SpriteField.js';

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
type Api = NonNullable<(typeof Kind)['__api']>;
type Handle = SpriteFieldHandle<Api>;

// the clock of performance.now(), advanced only by the work under test
let clock = 0;
// the squares placesOf() was asked for, in the order of the calls
let calls: [number, number][] = [];

beforeEach(() => {
  clock = 0;
  calls = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const makeField = () => new SpriteField(Kind, {chunkSize: 10, extent: 1});

// the 2 × 2 lattice of a square of 10
const latticeOf = (col: number, row: number): SpriteFieldPlace[] => [
  {x: 10 * col + 2.5, y: 0, z: 10 * row + 2.5},
  {x: 10 * col + 7.5, y: 0, z: 10 * row + 2.5},
  {x: 10 * col + 2.5, y: 0, z: 10 * row + 7.5},
  {x: 10 * col + 7.5, y: 0, z: 10 * row + 7.5},
];

// the places of a square, two milliseconds of work each
const placesOf = (col: number, row: number): SpriteFieldPlace[] => {
  calls.push([col, row]);
  clock += 2;
  return latticeOf(col, row);
};

const tile = (col: number, row: number, width = 10, height = 10) =>
  new Map2DTileCoords(col, row, new AABB2(10 * col, 10 * row, width, height));

// frames enough to plant every square pending
const settle = (budget: PlantingBudget, frames = 100) => {
  for (let i = 0; i < frames; i++) budget.update(1 / 60);
};

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

const expectRefusal = (fn: () => unknown, type: new (...args: never[]) => Error, message: string) => {
  const error = errorOf(fn);
  expect(error).toBeInstanceOf(type);
  expect(error.message).toBe(message);
};

const positionsOf = (handles: readonly Handle[]) =>
  handles.map(({x, y, z}) => ({x, y, z})).sort((a, b) => a.z - b.z || a.x - b.x);

const spritesIn = (field: SpriteField<Api>) => field.chunks.reduce((sum, chunk) => sum + chunk.spritePool!.usedCount, 0);

// a sheet as bakeImpostor() builds it, without a renderer
const makeSheet = () =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center: new Vector3(0, 3, 4),
    radius: 2,
  });

const makeParts = () => new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial());

const forestField = () => {
  const field = new ImpostorField({features: [Dissolve], chunkSize: 10, nearLimit: 4, reach: 9});
  field.addSpecies('oak', {sheet: makeSheet(), parts: makeParts()});
  field.addSpecies('fir', {sheet: makeSheet(), parts: makeParts()});
  return field;
};

const objectsIn = (field: ImpostorField<readonly [typeof Dissolve]>) => {
  let count = 0;
  field.forEach(() => count++);
  return count;
};

describe('FieldSquares', () => {
  test("createTile() answers a square at once and plants nothing before the budget's update()", () => {
    const field = makeField();
    const squares = new FieldSquares(field, placesOf);
    const square = squares.createTile(tile(0, 0));
    expect(square).toBeTypeOf('object');
    expect(square).not.toBe(noTileCapacity);
    expect(field.chunks).toHaveLength(0);
    expect(calls).toHaveLength(0);

    const handles: Handle[] = [];
    field.forEachWithin(5, 5, 10, (handle) => handles.push(handle));
    expect(handles).toHaveLength(0);

    squares.budget.update(1 / 60);
    expect(field.chunks).toHaveLength(1);
    expect(field.chunks[0]!.spritePool!.usedCount).toBe(4);
    field.forEachWithin(5, 5, 10, (handle) => handles.push(handle));
    expect(positionsOf(handles)).toEqual(latticeOf(0, 0));
    field.dispose();
  });

  test('destroyTile() frees the objects of the square and its empty chunk goes', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle)});
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    expect(handles).toHaveLength(4);

    squares.destroyTile(square);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('a square taken back before it is planted is never planted', () => {
    const field = makeField();
    const squares = new FieldSquares(field, placesOf);
    squares.destroyTile(squares.createTile(tile(0, 0))!);
    settle(squares.budget);
    expect(calls).toHaveLength(0);
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('the pending square nearest to the middle of the squares held is planted first', () => {
    const field = makeField();
    // 1 ms: one call of placesOf() a frame
    const budget = new PlantingBudget(1);
    const squares = new FieldSquares(field, placesOf, {budget});
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) squares.createTile(tile(col, row));
    }
    budget.update(1 / 60);
    expect(calls).toEqual([[2, 2]]);

    settle(budget, 30);
    expect(calls).toHaveLength(25);
    const ring = (col: number, row: number) => Math.max(Math.abs(col - 2), Math.abs(row - 2));
    expect(calls.slice(1, 9).map(([col, row]) => ring(col, row))).toEqual(Array(8).fill(1));
    expect(calls.slice(9).every(([col, row]) => ring(col, row) === 2)).toBe(true);
    expect(field.chunks).toHaveLength(25);
    field.dispose();
  });

  describe('a focus', () => {
    // a 5 × 5 block of squares under a budget of 1 ms: one call of placesOf() a frame
    const block = () => {
      const field = makeField();
      const budget = new PlantingBudget(1);
      const squares = new FieldSquares(field, placesOf, {budget});
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 5; col++) squares.createTile(tile(col, row));
      }
      return {field, budget, squares};
    };

    test('plants the pending square nearest to it first, its neighbours before the far corner', () => {
      const {field, budget, squares} = block();
      squares.setFocus(1, 1);
      budget.update(1 / 60);
      expect(calls).toEqual([[0, 0]]);

      settle(budget, 30);
      expect(calls).toHaveLength(25);
      expect(calls.slice(1, 3).sort()).toEqual([
        [0, 1],
        [1, 0],
      ]);
      expect(calls[3]).toEqual([1, 1]);
      expect(calls[24]).toEqual([4, 4]);
      field.dispose();
    });

    test('a focus moved between frames moves the start of the planting with it', () => {
      const {field, budget, squares} = block();
      squares.setFocus(1, 1);
      budget.update(1 / 60);
      squares.setFocus(49, 49);
      budget.update(1 / 60);
      expect(calls).toEqual([
        [0, 0],
        [4, 4],
      ]);
      field.dispose();
    });

    test('clearFocus() plants from the middle of the squares held again', () => {
      const {field, budget, squares} = block();
      squares.setFocus(1, 1);
      squares.clearFocus();
      budget.update(1 / 60);
      expect(calls).toEqual([[2, 2]]);
      field.dispose();
    });

    test('setFocus() refuses a coordinate that is not finite and keeps the focus it had', () => {
      const {field, budget, squares} = block();
      squares.setFocus(1, 1);
      const FOCUS = 'FieldSquares#setFocus()';
      expectRefusal(() => squares.setFocus(Number.NaN, 49), RangeError, `${FOCUS}: x must be a finite number, got NaN`);
      expectRefusal(
        () => squares.setFocus(Number.POSITIVE_INFINITY, 49),
        RangeError,
        `${FOCUS}: x must be a finite number, got Infinity`,
      );
      expectRefusal(() => squares.setFocus(49, Number.NaN), RangeError, `${FOCUS}: z must be a finite number, got NaN`);
      expectRefusal(
        () => squares.setFocus(49, Number.NEGATIVE_INFINITY),
        RangeError,
        `${FOCUS}: z must be a finite number, got -Infinity`,
      );
      expectRefusal(() => squares.setFocus('49' as never, 49), RangeError, `${FOCUS}: x must be a finite number, got "49"`);
      budget.update(1 / 60);
      expect(calls).toEqual([[0, 0]]);
      field.dispose();
    });

    test('setFocus() and clearFocus() do nothing once disposed, and a focus that is not finite is still refused', () => {
      const {field, budget, squares} = block();
      squares.dispose();
      expect(() => squares.setFocus(1, 1)).not.toThrow();
      expect(() => squares.setFocus(Number.NaN, 1)).toThrow(RangeError);
      expect(() => squares.clearFocus()).not.toThrow();
      settle(budget);
      expect(calls).toHaveLength(0);
      field.dispose();
    });
  });

  test('no frame works past the budget by more than one step', () => {
    const field = makeField();
    const budget = new PlantingBudget(3);
    const squares = new FieldSquares(field, placesOf, {budget});
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) squares.createTile(tile(col, row));
    }
    let past = 0;
    for (let frame = 0; frame < 40; frame++) {
      const start = clock;
      budget.update(1 / 60);
      expect(clock - start).toBeLessThanOrEqual(3 + 2);
      if (clock - start > 3) past++;
    }
    expect(past).toBeGreaterThan(0);
    expect(field.chunks).toHaveLength(20);
    // places worked out past the deadline are planted in the next frame, not asked again
    expect(calls).toHaveLength(20);
    field.dispose();
  });

  test('two factories handed one budget share its milliseconds, taking turns to go first', () => {
    const budget = new PlantingBudget(3);
    const log: string[] = [];
    const placesBy = (name: string) => (col: number, row: number) => {
      log.push(name);
      return placesOf(col, row);
    };
    const fieldA = makeField();
    const fieldB = makeField();
    const a = new FieldSquares(fieldA, placesBy('A'), {budget});
    const b = new FieldSquares(fieldB, placesBy('B'), {budget});
    for (let col = 0; col < 10; col++) {
      a.createTile(tile(col, 0));
      b.createTile(tile(col, 0));
    }
    const firsts: string[] = [];
    for (let frame = 0; frame < 3; frame++) {
      const start = clock;
      const before = log.length;
      budget.update(1 / 60);
      expect(clock - start).toBeLessThanOrEqual(5);
      firsts.push(log[before]!);
    }
    expect(firsts).toEqual(['A', 'B', 'A']);
    fieldA.dispose();
    fieldB.dispose();
  });

  test('a factory without a budget works under one of its own of 3 ms', () => {
    const field = makeField();
    const squares = new FieldSquares(field, placesOf);
    const other = new FieldSquares(makeField(), placesOf);
    expect(squares.budget).toBeInstanceOf(PlantingBudget);
    expect(squares.budget.ms).toBe(3);
    expect(other.budget).not.toBe(squares.budget);

    squares.createTile(tile(0, 0));
    settle(other.budget);
    expect(calls).toHaveLength(0);
    squares.budget.update(1 / 60);
    expect(field.chunks).toHaveLength(1);
    field.dispose();
    other.field.dispose();
  });

  test('init is called with each handle and its place, onFree before each handle is freed', () => {
    const field = makeField();
    let answered: SpriteFieldPlace[] = [];
    const init = vi.fn<(handle: Handle, place: SpriteFieldPlace) => void>();
    const aliveInOnFree: boolean[] = [];
    const onFree = vi.fn((handle: Handle) => {
      aliveInOnFree.push(handle.alive);
    });
    const squares = new FieldSquares(
      field,
      (col, row) => {
        answered = placesOf(col, row);
        return answered;
      },
      {init, onFree},
    );
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);

    expect(init).toHaveBeenCalledTimes(4);
    const handles = init.mock.calls.map(([handle]) => handle);
    init.mock.calls.forEach(([handle, place], i) => {
      expect(place).toBe(answered[i]);
      expect({x: handle.x, y: handle.y, z: handle.z}).toEqual(place);
    });

    squares.destroyTile(square);
    expect(onFree.mock.calls.map(([handle]) => handle)).toEqual(handles);
    expect(aliveInOnFree).toEqual([true, true, true, true]);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    field.dispose();
  });

  test('objects planted outside the map are left alone', () => {
    const field = makeField();
    const [outside] = field.plant([{x: 5, y: 0, z: 5}]);
    const squares = new FieldSquares(field, placesOf);
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    expect(spritesIn(field)).toBe(5);

    squares.destroyTile(square);
    expect(outside!.alive).toBe(true);
    expect(field.chunks).toHaveLength(1);
    expect(field.chunks[0]!.spritePool!.usedCount).toBe(1);
    field.dispose();
  });

  test('a handle moved into another square goes with the square it was planted for', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle)});
    const first = squares.createTile(tile(0, 0))!;
    squares.createTile(tile(1, 0));
    settle(squares.budget);
    const moved = handles.find((handle) => handle.x < 10)!;
    const ofSecond = handles.filter((handle) => handle.x >= 10);
    expect(ofSecond).toHaveLength(4);

    moved.setPosition(15, 0, 5);
    field.update();
    squares.destroyTile(first);
    expect(moved.alive).toBe(false);
    expect(ofSecond.every((handle) => handle.alive)).toBe(true);
    expect(spritesIn(field)).toBe(4);
    field.dispose();
  });

  test('a handle the page freed is passed over by the free and onFree', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const onFree = vi.fn();
    const squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle), onFree});
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);

    field.freeInstance(handles[1]!);
    expect(() => squares.destroyTile(square)).not.toThrow();
    expect(onFree).toHaveBeenCalledTimes(3);
    expect(onFree).not.toHaveBeenCalledWith(handles[1]);
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('a square goes in one piece: no sprite moves into a freed slot, and every handle keeps its last values', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, placesOf, {
      init: (handle) => {
        handle.setSize(handles.length + 1, 2);
        handles.push(handle);
      },
    });
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    const freeSprite = vi.spyOn(FeatureSprites.prototype, 'freeSprite');

    squares.destroyTile(square);
    expect(freeSprite).not.toHaveBeenCalled();
    expect(field.chunks).toHaveLength(0);
    expect(positionsOf(handles)).toEqual(latticeOf(0, 0));
    expect(handles.map(({width}) => width)).toEqual([1, 2, 3, 4]);
    expect(() => handles[0]!.setSize(1, 1)).toThrow('the handle was freed');
    field.dispose();
  });

  test('a square that shares its chunk with a sprite of the page leaves that one standing', () => {
    const field = makeField();
    const squares = new FieldSquares(field, placesOf);
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    const [own] = field.plant([{x: 5, y: 1, z: 6}]);

    squares.destroyTile(square);
    expect(spritesIn(field)).toBe(1);
    expect(own!.alive).toBe(true);
    expect(positionsOf([own!])).toEqual([{x: 5, y: 1, z: 6}]);
    field.dispose();
  });

  test('a square of an impostor field goes with the near models of its objects, and the field tells of each', () => {
    const field = forestField();
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(5, 3, 5);
    camera.updateMatrixWorld();
    const handles: ImpostorFieldHandle[] = [];
    const species = ['oak', 'oak', 'fir', 'oak'];
    const squares = new FieldSquares(
      field,
      (col, row) => latticeOf(col, row).map((place, i) => ({...place, species: species[i]!})),
      {
        init: (handle) => handles.push(handle),
      },
    );
    const square = squares.createTile(tile(0, 0))!;
    const other = squares.createTile(tile(1, 0))!;
    settle(squares.budget);
    field.update(camera);
    let near = 0;
    field.forEachNear(() => near++);
    expect(near).toBe(4);

    const freed: unknown[] = [];
    on(field, OnFieldChange, (change) => freed.push(...change.freed));
    squares.destroyTile(square);
    field.update(camera);
    expect(freed).toHaveLength(4);
    expect(handles.filter(({alive}) => alive)).toHaveLength(4);
    expect(objectsIn(field)).toBe(4);
    field.forEachNear((handle) => expect(handle.alive).toBe(true));
    squares.destroyTile(other);
    expect(objectsIn(field)).toBe(0);
    field.dispose();
  });

  test('a square returned to is planted as before', () => {
    const field = makeField();
    let handles: Handle[] = [];
    const squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle)});
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    const before = handles;
    const positions = positionsOf(before);

    squares.destroyTile(square);
    handles = [];
    squares.createTile(tile(0, 0));
    settle(squares.budget);
    expect(positionsOf(handles)).toEqual(positions);
    expect(handles.some((handle) => before.includes(handle))).toBe(false);
    field.dispose();
  });

  test('an onFree that throws frees the whole square and throws after', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const thrown: Error[] = [];
    let throwFor = new Set<number>();
    const squares = new FieldSquares(field, placesOf, {
      init: (handle) => handles.push(handle),
      onFree: (handle) => {
        const index = handles.indexOf(handle);
        if (!throwFor.has(index)) return;
        const error = new Error(`onFree ${index}`);
        thrown.push(error);
        throw error;
      },
    });

    throwFor = new Set([2]);
    let square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    expect(errorOf(() => squares.destroyTile(square))).toBe(thrown[0]);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(field.chunks).toHaveLength(0);

    handles.length = 0;
    thrown.length = 0;
    throwFor = new Set([0, 3]);
    square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    const error = errorOf(() => squares.destroyTile(square));
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toEqual(thrown);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('an init that throws leaves the square planted and throws from update()', () => {
    const field = makeField();
    const budget = new PlantingBudget(10);
    const thrown = new Error('init threw');
    let throws = true;
    const squares = new FieldSquares(field, placesOf, {
      budget,
      init: () => {
        if (!throws) return;
        throws = false;
        throw thrown;
      },
    });
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));

    expect(errorOf(() => budget.update(1 / 60))).toBe(thrown);
    expect(field.chunks).toHaveLength(2);
    expect(spritesIn(field)).toBe(8);
    field.dispose();
  });

  test('a places function that throws leaves its square empty, plants the others, and comes out of update()', () => {
    const field = makeField();
    const budget = new PlantingBudget(10);
    const thrown = new Error('places threw');
    const squares = new FieldSquares(
      field,
      (col, row) => {
        const places = placesOf(col, row);
        if (col === 0) throw thrown;
        return places;
      },
      {budget},
    );
    const failing = squares.createTile(tile(0, 0))!;
    squares.createTile(tile(1, 0));

    expect(errorOf(() => budget.update(1 / 60))).toBe(thrown);
    expect(field.chunks).toHaveLength(1);
    expect(spritesIn(field)).toBe(4);

    settle(budget);
    expect(calls.filter(([col]) => col === 0)).toHaveLength(1);

    squares.destroyTile(failing);
    squares.createTile(tile(0, 0));
    expect(errorOf(() => budget.update(1 / 60))).toBe(thrown);
    expect(calls.filter(([col]) => col === 0)).toHaveLength(2);
    field.dispose();
  });

  test('places that are no list are refused', () => {
    const field = makeField();
    const squares = new FieldSquares(field, () => undefined as unknown as SpriteFieldPlace[]);
    squares.createTile(tile(0, 0));
    expectRefusal(
      () => squares.budget.update(1 / 60),
      TypeError,
      'FieldSquares: places(0, 0) must answer a list of places, got undefined',
    );
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('a refusal of plant() leaves the square empty and comes out of update()', () => {
    const field = makeField();
    const squares = new FieldSquares(field, () => [{x: Number.NaN, y: 0, z: 0}]);
    squares.createTile(tile(0, 0));
    expectRefusal(
      () => squares.budget.update(1 / 60),
      RangeError,
      'SpriteField#plant(): places[0].x must be a finite number, got NaN',
    );
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('errors of several squares in one frame come out as an AggregateError', () => {
    const field = makeField();
    const budget = new PlantingBudget(10);
    const squares = new FieldSquares(
      field,
      (col, row) => {
        placesOf(col, row);
        throw new Error(`places(${col}, ${row})`);
      },
      {budget},
    );
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));
    const error = errorOf(() => budget.update(1 / 60));
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors.map((each: Error) => each.message).sort()).toEqual(['places(0, 0)', 'places(1, 0)']);
    field.dispose();
  });

  describe('an impostor field', () => {
    const speciesOf = ['oak', 'fir', 'oak', 'fir'];
    const treesOf = (col: number, row: number): FieldSquaresPlace<ImpostorField<readonly [typeof Dissolve]>>[] =>
      placesOf(col, row).map((place, i) => ({...place, species: speciesOf[i]!}));

    test('an impostor field plants each place as its species', () => {
      const field = forestField();
      let answered: FieldSquaresPlace<typeof field>[] = [];
      const seen: {species: string; place: FieldSquaresPlace<typeof field>}[] = [];
      const squares = new FieldSquares(
        field,
        (col, row) => {
          answered = treesOf(col, row);
          return answered;
        },
        {init: (handle, place) => seen.push({species: handle.species, place})},
      );
      const square = squares.createTile(tile(0, 0))!;
      settle(squares.budget);

      expect(objectsIn(field)).toBe(4);
      expect(seen.map(({place}) => place)).toEqual(answered);
      seen.forEach(({species, place}, i) => {
        expect(place).toBe(answered[i]);
        expect(species).toBe(place.species);
      });

      squares.destroyTile(square);
      expect(objectsIn(field)).toBe(0);
      field.dispose();
    });

    test('a place of a species not added refuses the whole square', () => {
      const field = forestField();
      const squares = new FieldSquares(field, (col, row) =>
        treesOf(col, row).map((place, i) => (i === 1 ? {...place, species: 'elm'} : place)),
      );
      squares.createTile(tile(0, 0));
      expectRefusal(
        () => squares.budget.update(1 / 60),
        Error,
        'FieldSquares: places[1] of the square (0, 0) names the species "elm", which the field has not — the species are: "oak", "fir"',
      );
      expect(objectsIn(field)).toBe(0);
      field.dispose();
    });

    test('a place of a field with no species added says none is', () => {
      const field = new ImpostorField({features: [Dissolve], chunkSize: 10, nearLimit: 4, reach: 9});
      const squares = new FieldSquares(field, treesOf);
      squares.createTile(tile(0, 0));
      expectRefusal(
        () => squares.budget.update(1 / 60),
        Error,
        'FieldSquares: places[0] of the square (0, 0) names the species "oak", which the field has not — no species is added yet',
      );
      expect(objectsIn(field)).toBe(0);
      field.dispose();
    });

    test('a place without species is refused', () => {
      const field = forestField();
      const squares = new FieldSquares(field, (col, row) => placesOf(col, row) as FieldSquaresPlace<typeof field>[]);
      squares.createTile(tile(0, 0));
      expectRefusal(
        () => squares.budget.update(1 / 60),
        TypeError,
        'FieldSquares: places[0] of the square (0, 0) names no species — a place of an ImpostorField carries its species, got {x: 2.5, y: 0, z: 2.5}',
      );
      expect(objectsIn(field)).toBe(0);
      field.dispose();
    });

    test('a refusal of plant() for a later species leaves the whole square empty', () => {
      const field = forestField();
      const squares = new FieldSquares(field, (col, row) =>
        treesOf(col, row).map((place, i) => (i === 3 ? {...place, scale: -1} : place)),
      );
      squares.createTile(tile(0, 0));
      expectRefusal(
        () => squares.budget.update(1 / 60),
        RangeError,
        'ImpostorField#plant(): places[1].scale must be a finite number of 0 or more, got -1',
      );
      expect(objectsIn(field)).toBe(0);
      field.dispose();
    });
  });

  test('refuses another grid on the first square it is handed', () => {
    const field = makeField();
    const squares = new FieldSquares(field, placesOf);
    expectRefusal(
      () => squares.createTile(tile(0, 0, 12, 10)),
      RangeError,
      "FieldSquares: the tiles of the map are 12 × 10, the squares of the field 10 — set tileWidth and tileHeight of the map to the field's chunkSize, and xOffset and yOffset to 0",
    );
    settle(squares.budget);
    expect(calls).toHaveLength(0);
    field.dispose();
  });

  test('refuses what new FieldSquares() cannot use', () => {
    const field = makeField();
    const budget = new PlantingBudget();
    const NEW = 'new FieldSquares()';
    expectRefusal(
      () => new FieldSquares(new Group() as unknown as SpriteField<Api>, placesOf),
      TypeError,
      `${NEW}: field must be a SpriteField or an ImpostorField, got Group`,
    );
    expectRefusal(
      () => new FieldSquares({} as SpriteField<Api>, placesOf),
      TypeError,
      `${NEW}: field must be a SpriteField or an ImpostorField, got {}`,
    );
    expectRefusal(
      () => new FieldSquares(field, 42 as never),
      TypeError,
      `${NEW}: places must be a function (col, row) => places or {scatter}, got 42`,
    );
    expectRefusal(
      () => new FieldSquares(field, {species: ['grass']} as never),
      TypeError,
      `${NEW}: places must be a function (col, row) => places or {scatter}, got {species: ["grass"]}`,
    );
    expectRefusal(() => new FieldSquares(field, placesOf, 'x' as never), TypeError, `${NEW}: options must be an object, got "x"`);
    expectRefusal(
      () => new FieldSquares(field, placesOf, {budget: {} as never}),
      TypeError,
      `${NEW}: options.budget must be a PlantingBudget, got {}`,
    );
    expectRefusal(
      () => new FieldSquares(field, placesOf, {budget, init: 1 as never}),
      TypeError,
      `${NEW}: options.init must be a function, got 1`,
    );
    expectRefusal(
      () => new FieldSquares(field, placesOf, {budget, onFree: 1 as never}),
      TypeError,
      `${NEW}: options.onFree must be a function, got 1`,
    );
    // nothing joined the budget
    expect(() => budget.update(1 / 60)).not.toThrow();
    expect(calls).toHaveLength(0);
    field.dispose();
  });

  test('refuses a disposed field', () => {
    const field = makeField();
    field.dispose();
    expectRefusal(() => new FieldSquares(field, placesOf), Error, 'new FieldSquares(): the field is disposed');
    const forest = forestField();
    forest.dispose();
    expectRefusal(() => new FieldSquares(forest, () => []), Error, 'new FieldSquares(): the field is disposed');
  });

  test('dispose() frees what it planted and leaves its budget and the field', () => {
    const field = makeField();
    const [outside] = field.plant([{x: 55, y: 0, z: 55}]);
    const budget = new PlantingBudget();
    const handles: Handle[] = [];
    const onFree = vi.fn();
    const squares = new FieldSquares(field, placesOf, {budget, init: (handle) => handles.push(handle), onFree});
    squares.createTile(tile(0, 0));
    settle(budget);
    squares.createTile(tile(1, 0));

    squares.dispose();
    expect(onFree.mock.calls.map(([handle]) => handle)).toEqual(handles);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    const asked = calls.length;
    settle(budget);
    expect(calls).toHaveLength(asked);
    expect(squares.createTile(tile(2, 0))).toBeUndefined();

    squares.dispose();
    expect(onFree).toHaveBeenCalledTimes(4);
    expect(outside!.alive).toBe(true);
    expect(field.plant([{x: 1, y: 0, z: 1}])).toHaveLength(1);
    field.dispose();
  });

  test('dispose() with an onFree that throws frees every object and throws after', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const thrown: Error[] = [];
    let throwFor = new Set<number>();
    const onFree = (handle: Handle) => {
      const index = handles.indexOf(handle);
      if (!throwFor.has(index)) return;
      const error = new Error(`onFree ${index}`);
      thrown.push(error);
      throw error;
    };

    throwFor = new Set([1]);
    let squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle), onFree});
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));
    settle(squares.budget);
    expect(handles).toHaveLength(8);
    expect(errorOf(() => squares.dispose())).toBe(thrown[0]);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(field.chunks).toHaveLength(0);
    expect(() => squares.dispose()).not.toThrow();

    handles.length = 0;
    thrown.length = 0;
    throwFor = new Set([2, 5]);
    squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle), onFree});
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));
    settle(squares.budget);
    const error = errorOf(() => squares.dispose());
    expect(error).toBeInstanceOf(AggregateError);
    expect(error.message).toBe('FieldSquares#dispose(): more than one onFree threw');
    expect((error as AggregateError).errors).toEqual(thrown);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(field.chunks).toHaveLength(0);
    field.dispose();
  });

  test('a field disposed under its squares plants and frees nothing more', () => {
    const field = makeField();
    const onFree = vi.fn();
    const squares = new FieldSquares(field, placesOf, {onFree});
    const square = squares.createTile(tile(0, 0))!;
    settle(squares.budget);
    squares.createTile(tile(1, 0));

    field.dispose();
    expect(() => squares.destroyTile(square)).not.toThrow();
    expect(() => settle(squares.budget)).not.toThrow();
    expect(onFree).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  test('through a Map2D, the squares around the center are planted and freed as it moves', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, placesOf, {init: (handle) => handles.push(handle)});
    const map = new Map2D();
    map.tileWidth = map.tileHeight = 10;
    map.visibilitor = new RectangularVisibilityArea(30, 30);
    map.addTileRenderer(new Map2DTileRenderer(squares));

    map.update();
    settle(squares.budget);
    expect(map.tileStreamer.tiles.length).toBeGreaterThan(0);
    expect(field.chunks).toHaveLength(map.tileStreamer.tiles.length);

    const old = [...handles];
    map.centerX = 100;
    map.update();
    expect(old.every((handle) => !handle.alive)).toBe(true);
    settle(squares.budget);
    expect(field.chunks).toHaveLength(map.tileStreamer.tiles.length);
    map.dispose();
    field.dispose();
  });

  test('types the handle and the place by the field', () => {
    const field = makeField();
    const sprites = new FieldSquares(field, placesOf, {
      init: (handle, place) => {
        expectTypeOf(handle.setSize).toBeFunction();
        expectTypeOf(handle.alive).toBeBoolean();
        expectTypeOf(place).toEqualTypeOf<SpriteFieldPlace>();
      },
    });
    const forest = new ImpostorField({features: [Dissolve], chunkSize: 10, nearLimit: 4, reach: 9});
    const trees = new FieldSquares(forest, () => [{x: 0, y: 0, z: 0, species: 'oak'}], {
      init: (handle, place) => {
        expectTypeOf(handle.dissolve).toBeNumber();
        expectTypeOf(handle).toExtend<ImpostorFieldHandle>();
        expectTypeOf(place.species).toBeString();
      },
      onFree: (handle) => expectTypeOf(handle.species).toBeString(),
    });
    // @ts-expect-error a place of an impostor field carries its species
    const without = new FieldSquares(forest, () => [{x: 0, y: 0, z: 0}]);
    for (const squares of [sprites, trees, without]) squares.dispose();
    field.dispose();
    forest.dispose();
  });

  test('takes places typed as the union FieldSquaresPlaces', () => {
    const field = makeField();
    // a cast, so that the type is not narrowed to the function assigned
    const places = placesOf as FieldSquaresPlaces<typeof field>;
    const squares = new FieldSquares(field, places, {
      init: (_handle, place) => expectTypeOf(place).toEqualTypeOf<SpriteFieldPlace | ScatterPlace>(),
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(1 / 60);
    expect(spritesIn(field)).toBe(4);
    field.dispose();
  });

  test('an init that frees a handle of its square leaves the dead handle without init', () => {
    const field = makeField();
    const inited: number[] = [];
    const squares = new FieldSquares(field, placesOf, {
      init: (_handle, place) => {
        inited.push(place.x + 100 * place.z);
        if (inited.length === 1) field.forEachWithin(7.5, 2.5, 0.1, (other) => field.freeInstance(other));
      },
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(1 / 60);
    // the second place (7.5, 2.5) was freed by the first init
    expect(inited).toEqual([2.5 + 250, 2.5 + 750, 7.5 + 750]);
    field.dispose();
  });

  test('settled is false while a square waits for its plant and true once all are planted', () => {
    const field = makeField();
    const budget = new PlantingBudget(3);
    const squares = new FieldSquares(field, placesOf, {budget});
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));
    expect(budget.settled).toBe(false);
    budget.update(1 / 60);
    expect(budget.settled).toBe(false);
    settle(budget);
    expect(budget.settled).toBe(true);
    squares.createTile(tile(2, 0));
    expect(budget.settled).toBe(false);
    settle(budget);
    expect(budget.settled).toBe(true);
    field.dispose();
  });

  test('a square whose places failed leaves the budget settled', () => {
    const field = makeField();
    const budget = new PlantingBudget(3);
    const squares = new FieldSquares(
      field,
      () => {
        throw new Error('boom');
      },
      {budget},
    );
    squares.createTile(tile(0, 0));
    expect(() => budget.update(1 / 60)).toThrow('boom');
    expect(budget.settled).toBe(true);
    field.dispose();
  });

  test('a disposed factory leaves the budget settled', () => {
    const field = makeField();
    const budget = new PlantingBudget(3);
    const squares = new FieldSquares(field, placesOf, {budget});
    squares.createTile(tile(0, 0));
    expect(budget.settled).toBe(false);
    squares.dispose();
    expect(budget.settled).toBe(true);
    field.dispose();
  });
});
