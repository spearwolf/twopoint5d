import {BoxGeometry, DataTexture, Mesh, MeshBasicNodeMaterial, RenderTarget, Vector3} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

import {AABB2} from '../map2d/AABB2.js';
import {Map2DTileCoords} from '../map2d/Map2DTileCoords.js';
import {Scatter, type ScatterPlace} from '../scatter/Scatter.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares, type FieldSquaresHandle} from './FieldSquares.js';
import {ImpostorField} from './ImpostorField.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SpriteField, type SpriteFieldHandle, type SpriteFieldPlace} from './SpriteField.js';

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Dissolve]});
type Handle = SpriteFieldHandle<NonNullable<(typeof Kind)['__api']>>;

const Plain = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});

// the clock of performance.now(), advanced only by the work under test
let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const makeField = () => new SpriteField(Kind, {chunkSize: 10, extent: 1});

// a budget that plants every square pending in one frame
const roomy = () => new PlantingBudget(1000);

// the 2 × 2 lattice of a square of 10
const latticeOf = (col: number, row: number): SpriteFieldPlace[] => [
  {x: 10 * col + 2.5, y: 0, z: 10 * row + 2.5},
  {x: 10 * col + 7.5, y: 0, z: 10 * row + 2.5},
  {x: 10 * col + 2.5, y: 0, z: 10 * row + 7.5},
  {x: 10 * col + 7.5, y: 0, z: 10 * row + 7.5},
];

// the lattice moved one unit along X, and along Z for the third places
const shiftedOf = (col: number, row: number) => latticeOf(col, row).map((place) => ({...place, x: place.x + 1}));
const thirdOf = (col: number, row: number) => latticeOf(col, row).map((place) => ({...place, z: place.z + 1}));

const tile = (col: number, row: number) => new Map2DTileCoords(col, row, new AABB2(10 * col, 10 * row, 10, 10));

const dissolvesOf = (handles: readonly Handle[]) => handles.map((handle) => handle.dissolve);

// the places of the objects alive in the field, ordered
const standing = <Api extends object>(field: SpriteField<Api>) => {
  const places: SpriteFieldPlace[] = [];
  field.forEachWithin(0, 0, 1000, (handle) => {
    const {x, y, z} = handle as unknown as SpriteFieldPlace;
    places.push({x, y, z});
  });
  return places.sort((a, b) => a.x - b.x || a.z - b.z);
};

const sorted = (places: readonly SpriteFieldPlace[]) =>
  places.map(({x, y, z}) => ({x, y, z})).sort((a, b) => a.x - b.x || a.z - b.z);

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

describe('FieldSquares growing in and replanting', () => {
  test('growIn sets dissolve 1 on each new object before init and runs it to 0 over growIn seconds', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const inInit: number[] = [];
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      growIn: 1,
      init: (handle) => {
        inInit.push(handle.dissolve);
        handles.push(handle);
      },
    });
    squares.createTile(tile(0, 0));

    squares.budget.update(0.25);
    expect(inInit).toEqual([1, 1, 1, 1]);
    // the frame that plants leaves 1
    expect(dissolvesOf(handles)).toEqual([1, 1, 1, 1]);
    for (const expected of [0.75, 0.5, 0.25, 0]) {
      squares.budget.update(0.25);
      expect(dissolvesOf(handles)).toEqual(Array(4).fill(expected));
    }

    const writes = handles.map((handle) => vi.spyOn(handle, 'dissolve', 'set'));
    squares.budget.update(0.25);
    for (const write of writes) expect(write).not.toHaveBeenCalled();
    field.dispose();
  });

  test('growIn overwrites what init wrote to dissolve', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      growIn: 1,
      init: (handle) => {
        handle.dissolve = 0.2;
        handles.push(handle);
      },
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.25);
    squares.budget.update(0.25);
    expect(dissolvesOf(handles)).toEqual([0.75, 0.75, 0.75, 0.75]);
    field.dispose();
  });

  test('growIn needs Dissolve', () => {
    const message = "new FieldSquares(): options.growIn needs Dissolve among the features of the field's kind";
    const plain = new SpriteField(Plain, {chunkSize: 10, extent: 1});
    expectRefusal(() => new FieldSquares(plain, latticeOf, {growIn: 1}), TypeError, message);
    const forest = new ImpostorField({chunkSize: 10, nearLimit: 4});
    expectRefusal(() => new FieldSquares(forest, () => [], {growIn: 1}), TypeError, message);

    const dissolving = new ImpostorField({features: [Dissolve], chunkSize: 10, nearLimit: 4});
    expect(() => new FieldSquares(dissolving, () => [], {growIn: 1}).dispose()).not.toThrow();
    for (const field of [plain, forest, dissolving]) field.dispose();
  });

  test('refuses a growIn that is negative or not finite', () => {
    const field = makeField();
    for (const [growIn, shown] of [
      [-1, '-1'],
      [Number.NaN, 'NaN'],
      [Number.POSITIVE_INFINITY, 'Infinity'],
    ] as const) {
      expectRefusal(
        () => new FieldSquares(field, latticeOf, {growIn}),
        RangeError,
        `new FieldSquares(): options.growIn must be a finite number of 0 or more, got ${shown}`,
      );
    }
    field.dispose();
  });

  test('replant dissolves out from the point outwards, then plants the new places and dissolves them in', () => {
    const field = makeField();
    let handles: Handle[] = [];
    const onFree = vi.fn();
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      growIn: 1,
      init: (handle) => handles.push(handle),
      onFree,
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    squares.budget.update(1);
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    const old = handles;
    handles = [];

    // the four objects stand 0, 5, 5 and 5√2 from the point
    squares.replant(shiftedOf, {seconds: 2, from: {x: 2.5, z: 2.5}});
    squares.budget.update(0.5);
    expect(dissolvesOf(old)).toEqual([0.5, 0, 0, 0]);
    squares.budget.update(0.5);
    squares.budget.update(0.5);
    expect(old[0]!.alive).toBe(true);
    expect(old[0]!.dissolve).toBe(1);
    expect(old[3]!.dissolve).toBeCloseTo(0.5, 6);
    expect(handles).toHaveLength(0);

    // at 2 s the farthest is gone: the square is freed and planted anew in the same frame
    squares.budget.update(0.5);
    expect(old.every((handle) => !handle.alive)).toBe(true);
    expect(onFree.mock.calls.map(([handle]) => handle)).toEqual(old);
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    expect(dissolvesOf(handles)).toEqual([1, 1, 1, 1]);
    squares.budget.update(0.5);
    expect(dissolvesOf(handles)).toEqual([0.5, 0.5, 0.5, 0.5]);
    squares.budget.update(0.5);
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    field.dispose();
  });

  test('replant dissolves in over half its seconds without growIn', () => {
    const field = makeField();
    let handles: Handle[] = [];
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), init: (handle) => handles.push(handle)});
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    // nothing written without growIn
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    handles = [];

    // the four objects stand alike around the middle of the square: they start at 1 s and are gone at 2 s
    squares.replant(shiftedOf, {seconds: 2});
    for (let i = 0; i < 4; i++) squares.budget.update(0.5);
    expect(dissolvesOf(handles)).toEqual([1, 1, 1, 1]);
    squares.budget.update(0.5);
    expect(dissolvesOf(handles)).toEqual([0.5, 0.5, 0.5, 0.5]);
    squares.budget.update(0.5);
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    field.dispose();
  });

  test('replant from defaults to the middle of the squares held', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), init: (handle) => handles.push(handle)});
    for (let col = 0; col < 3; col++) squares.createTile(tile(col, 0));
    squares.budget.update(0.5);
    expect(handles).toHaveLength(12);

    squares.replant(shiftedOf, {seconds: 2});
    squares.budget.update(0.5);
    const middle = handles.filter((handle) => handle.x > 10 && handle.x < 20);
    const others = handles.filter((handle) => !middle.includes(handle));
    expect(middle).toHaveLength(4);
    expect(middle.every((handle) => handle.dissolve > 0)).toBe(true);
    expect(others.every((handle) => handle.dissolve === 0)).toBe(true);
    field.dispose();
  });

  test('replant without from dissolves out from the focus, and from the middle again once it is cleared', () => {
    const field = makeField();
    const squares = new FieldSquares(field, latticeOf, {budget: roomy()});
    for (let col = 0; col < 3; col++) squares.createTile(tile(col, 0));
    // the objects standing once every swap is done, in no particular order
    const settled = () => {
      for (let i = 0; i < 20; i++) squares.budget.update(0.5);
      const handles: Handle[] = [];
      field.forEachWithin(0, 0, 1000, (handle) => handles.push(handle));
      expect(handles).toHaveLength(12);
      expect(dissolvesOf(handles)).toEqual(Array(12).fill(0));
      return handles;
    };
    const started = (handles: readonly Handle[]) => handles.filter((handle) => handle.dissolve > 0);

    // the object at the focus starts at once; the nearest others, 5 units off, after 1 · 5 / 25.5 s
    let handles = settled();
    squares.setFocus(2.5, 2.5);
    squares.replant(shiftedOf, {seconds: 2});
    squares.budget.update(0.1);
    expect(started(handles).map(({x, z}) => ({x, z}))).toEqual([{x: 2.5, z: 2.5}]);

    // a from handed in wins over the focus
    handles = settled();
    squares.replant(latticeOf, {seconds: 2, from: {x: 28.5, z: 7.5}});
    squares.budget.update(0.1);
    expect(started(handles).map(({x, z}) => ({x, z}))).toEqual([{x: 28.5, z: 7.5}]);

    // cleared, the middle of the squares held: the middle square's objects start first
    handles = settled();
    squares.clearFocus();
    squares.replant(shiftedOf, {seconds: 2});
    squares.budget.update(0.5);
    const middle = handles.filter((handle) => handle.x > 10 && handle.x < 20);
    expect(middle).toHaveLength(4);
    expect(started(handles)).toEqual(middle);
    field.dispose();
  });

  test('an object dissolves out from where its grow-in left it', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), growIn: 1, init: (handle) => handles.push(handle)});
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    squares.budget.update(0.5);
    expect(dissolvesOf(handles)).toEqual([0.5, 0.5, 0.5, 0.5]);
    const [near, , , far] = handles as [Handle, Handle, Handle, Handle];

    // near starts at once, far after 1 s; both from 0.5 to 1 over 1 s
    squares.replant(shiftedOf, {seconds: 2, from: {x: 2.5, z: 2.5}});
    squares.budget.update(0.5);
    expect(near.dissolve).toBe(0.75);
    // its grow-in writes stopped: far holds 0.5 through its delay
    expect(far.dissolve).toBe(0.5);
    squares.budget.update(0.5);
    expect(near.dissolve).toBe(1);
    expect(far.dissolve).toBe(0.5);
    squares.budget.update(0.5);
    expect(far.dissolve).toBe(0.75);
    field.dispose();
  });

  test('a replant on a kind without Dissolve swaps the squares at once', () => {
    const field = new SpriteField(Plain, {chunkSize: 10, extent: 1});
    const handles: {alive: boolean}[] = [];
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), init: (handle) => handles.push(handle)});
    squares.createTile(tile(0, 0));
    squares.budget.update(1 / 60);
    const old = [...handles];

    squares.replant(shiftedOf, {seconds: 2});
    squares.budget.update(1 / 60);
    expect(old.every((handle) => !handle.alive)).toBe(true);
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    field.dispose();
  });

  test('replant with seconds 0 swaps at once', () => {
    const field = makeField();
    let handles: Handle[] = [];
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), init: (handle) => handles.push(handle)});
    squares.createTile(tile(0, 0));
    squares.budget.update(1 / 60);
    const old = handles;
    handles = [];

    squares.replant(shiftedOf, {seconds: 0});
    squares.budget.update(1 / 60);
    expect(old.every((handle) => !handle.alive)).toBe(true);
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    // nothing to dissolve in over: the new objects stand as planted
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    field.dispose();
  });

  test('pending squares and a started job are planted from the new places', () => {
    let slowCalls = 0;
    const slow = new Scatter({
      seed: 3,
      density: {
        scale: 30,
        fn: (_x, _z, d) => {
          slowCalls++;
          clock += 0.01;
          return d;
        },
      },
      spacing: [1, 2],
      species: {grass: 1},
    });
    const other = new Scatter({seed: 9, density: {scale: 30}, spacing: [1, 2], species: {grass: 1}});
    const field = makeField();
    const seen: ScatterPlace[] = [];
    const squares = new FieldSquares(
      field,
      {scatter: slow},
      {budget: new PlantingBudget(1), init: (_handle, place) => seen.push(place)},
    );
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));
    squares.budget.update(1 / 60);
    // a job is started, nothing planted yet
    expect(slowCalls).toBeGreaterThan(0);
    expect(field.chunks).toHaveLength(0);

    squares.replant({scatter: other}, {seconds: 1});
    const calls = slowCalls;
    for (let frame = 0; frame < 10; frame++) squares.budget.update(1 / 60);
    expect(slowCalls).toBe(calls);
    for (const col of [0, 1]) {
      expect(seen.filter((place) => Math.floor(place.x / 10) === col)).toEqual(other.placesOfSquare(col, 0, 10));
    }
    field.dispose();
  });

  test('a replant during a replant plants the newest places', () => {
    const field = makeField();
    const handles: Handle[] = [];
    let secondCalls = 0;
    const second = (col: number, row: number) => {
      secondCalls++;
      return shiftedOf(col, row);
    };
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), init: (handle) => handles.push(handle)});
    squares.createTile(tile(0, 0));
    squares.createTile(tile(1, 0));
    squares.budget.update(0.5);
    const old = [...handles];

    // around the middle (10, 5): the inner column starts after about 0.45 s, the outer after 1 s
    squares.replant(second, {seconds: 2});
    squares.budget.update(0.5);
    squares.budget.update(0.5);
    const before = dissolvesOf(old);
    expect(before.some((value) => value > 0)).toBe(true);

    squares.replant(thirdOf, {seconds: 2});
    let last = before;
    for (let frame = 0; frame < 4; frame++) {
      squares.budget.update(0.25);
      const now = old.filter((handle) => handle.alive);
      if (now.length < old.length) break;
      const values = dissolvesOf(old);
      // the objects already dissolving go on from where they are
      values.forEach((value, i) => expect(value).toBeGreaterThanOrEqual(last[i]!));
      last = values;
    }
    for (let frame = 0; frame < 20; frame++) squares.budget.update(0.25);
    expect(old.every((handle) => !handle.alive)).toBe(true);
    expect(secondCalls).toBe(0);
    expect(standing(field)).toEqual(sorted([...thirdOf(0, 0), ...thirdOf(1, 0)]));
    field.dispose();
  });

  test('a square taken back while it dissolves out is freed at once', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const onFree = vi.fn();
    let newCalls = 0;
    const squares = new FieldSquares(field, latticeOf, {budget: roomy(), init: (handle) => handles.push(handle), onFree});
    const square = squares.createTile(tile(0, 0))!;
    squares.budget.update(0.5);

    squares.replant(
      (col, row) => {
        newCalls++;
        return shiftedOf(col, row);
      },
      {seconds: 2, from: {x: 2.5, z: 2.5}},
    );
    squares.budget.update(0.5);
    expect(handles[0]!.dissolve).toBe(0.5);

    squares.destroyTile(square);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(onFree.mock.calls.map(([handle]) => handle)).toEqual(handles);
    for (let frame = 0; frame < 10; frame++) squares.budget.update(0.5);
    expect(onFree).toHaveBeenCalledTimes(4);
    expect(newCalls).toBe(0);
    expect(field.chunks).toHaveLength(0);
    // nothing is left pending: a frame reads the clock once, for its deadline
    const now = vi.mocked(performance.now);
    now.mockClear();
    squares.budget.update(0.5);
    expect(now).toHaveBeenCalledTimes(1);
    field.dispose();
  });

  test('a handle the page freed is passed over by the dissolves', () => {
    const field = makeField();
    let handles: Handle[] = [];
    const onFree = vi.fn();
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      growIn: 1,
      init: (handle) => handles.push(handle),
      onFree,
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.25);

    // freed while it grows in
    field.freeInstance(handles[0]!);
    expect(() => squares.budget.update(0.25)).not.toThrow();
    expect(dissolvesOf(handles.slice(1))).toEqual([0.75, 0.75, 0.75]);
    for (let frame = 0; frame < 3; frame++) squares.budget.update(0.25);
    const old = handles;
    handles = [];

    // freed while it dissolves out
    squares.replant(shiftedOf, {seconds: 2, from: {x: 2.5, z: 2.5}});
    squares.budget.update(0.5);
    field.freeInstance(old[1]!);
    for (let frame = 0; frame < 6; frame++) expect(() => squares.budget.update(0.5)).not.toThrow();
    expect(old.every((handle) => !handle.alive)).toBe(true);
    expect(onFree.mock.calls.map(([handle]) => handle)).toEqual([old[2], old[3]]);
    // the square completed: planted anew
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    expect(handles).toHaveLength(4);
    field.dispose();
  });

  test('a growIn of 0 dissolves nothing in, and neither does a replant whose fade-in comes out 0', () => {
    const field = makeField();
    let handles: Handle[] = [];
    const inInit: number[] = [];
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      growIn: 0,
      init: (handle) => {
        inInit.push(handle.dissolve);
        handles.push(handle);
      },
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.25);
    // no dissolve 1 written: the new objects show from their first frame
    expect(inInit).toEqual([0, 0, 0, 0]);
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    handles = [];

    squares.replant(shiftedOf, {seconds: 2});
    for (let frame = 0; frame < 4; frame++) squares.budget.update(0.5);
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    expect(dissolvesOf(handles)).toEqual([0, 0, 0, 0]);
    field.dispose();
  });

  test('an impostor field grows in and is replanted through the dissolve of its handles', () => {
    const forest = new ImpostorField({features: [Dissolve], chunkSize: 10, nearLimit: 4, reach: 9});
    forest.addSpecies('oak', {sheet: makeSheet(), parts: new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial())});
    const oaksOf = (lattice: (col: number, row: number) => SpriteFieldPlace[]) => (col: number, row: number) =>
      lattice(col, row).map((place) => ({...place, species: 'oak'}));
    let trees: FieldSquaresHandle<typeof forest>[] = [];
    const squares = new FieldSquares(forest, oaksOf(latticeOf), {
      budget: roomy(),
      growIn: 1,
      init: (handle) => trees.push(handle),
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    expect(trees.map((tree) => tree.dissolve)).toEqual([1, 1, 1, 1]);
    squares.budget.update(0.5);
    expect(trees.map((tree) => tree.dissolve)).toEqual([0.5, 0.5, 0.5, 0.5]);
    squares.budget.update(0.5);
    expect(trees.map((tree) => tree.dissolve)).toEqual([0, 0, 0, 0]);
    const old = trees;
    trees = [];

    squares.replant(oaksOf(shiftedOf), {seconds: 2, from: {x: 2.5, z: 2.5}});
    squares.budget.update(0.5);
    expect(old.map((tree) => tree.dissolve)).toEqual([0.5, 0, 0, 0]);
    for (let frame = 0; frame < 3; frame++) squares.budget.update(0.5);
    expect(old.every((tree) => !tree.alive)).toBe(true);
    expect(trees.map(({x, z}) => ({x, z}))).toEqual(shiftedOf(0, 0).map(({x, z}) => ({x, z})));
    expect(trees.map((tree) => tree.dissolve)).toEqual([1, 1, 1, 1]);
    squares.budget.update(0.5);
    expect(trees.map((tree) => tree.dissolve)).toEqual([0.5, 0.5, 0.5, 0.5]);
    squares.dispose();
    forest.dispose();
  });

  test('an onFree that throws while a replant swaps at once frees the whole square and throws out of replant()', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const thrown = new Error('onFree threw');
    let throwing = true;
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      init: (handle) => handles.push(handle),
      onFree: (handle) => {
        if (throwing && handle === handles[1]) throw thrown;
      },
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    const old = [...handles];

    expect(errorOf(() => squares.replant(shiftedOf, {seconds: 0}))).toBe(thrown);
    expect(old.every((handle) => !handle.alive)).toBe(true);
    throwing = false;
    squares.budget.update(0.5);
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    field.dispose();
  });

  test('an onFree that throws after a square dissolved out frees the whole square, plants the new places and throws out of update()', () => {
    const field = makeField();
    const handles: Handle[] = [];
    const thrown = new Error('onFree threw');
    const squares = new FieldSquares(field, latticeOf, {
      budget: roomy(),
      init: (handle) => handles.push(handle),
      onFree: (handle) => {
        if (handle === old[1]) throw thrown;
      },
    });
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    const old = [...handles];

    squares.replant(shiftedOf, {seconds: 2});
    for (let frame = 0; frame < 3; frame++) squares.budget.update(0.5);
    expect(old.every((handle) => handle.alive)).toBe(true);
    // at 2 s the square has dissolved out: freed, and planted anew in the same frame
    expect(errorOf(() => squares.budget.update(0.5))).toBe(thrown);
    expect(old.every((handle) => !handle.alive)).toBe(true);
    expect(standing(field)).toEqual(sorted(shiftedOf(0, 0)));
    field.dispose();
  });

  test('replant refuses what it cannot use, leaving everything as it was', () => {
    const field = makeField();
    const squares = new FieldSquares(field, latticeOf, {budget: roomy()});
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    const REPLANT = 'FieldSquares#replant()';
    const refusals: [() => void, new (...args: never[]) => Error, string][] = [
      [
        () => squares.replant(shiftedOf, {seconds: -1}),
        RangeError,
        `${REPLANT}: seconds must be a finite number of 0 or more, got -1`,
      ],
      [
        () => squares.replant(shiftedOf, {seconds: Number.NaN}),
        RangeError,
        `${REPLANT}: seconds must be a finite number of 0 or more, got NaN`,
      ],
      [
        () => squares.replant(shiftedOf, undefined as never),
        TypeError,
        `${REPLANT}: options must be an object {seconds, from?, reach?}, got undefined`,
      ],
      [
        () => squares.replant(shiftedOf, {seconds: 1, from: 1 as never}),
        TypeError,
        `${REPLANT}: from must be an object {x, z}, got 1`,
      ],
      [
        () => squares.replant(shiftedOf, {seconds: 1, from: {x: Number.NaN, z: 0}}),
        RangeError,
        `${REPLANT}: from.x must be a finite number, got NaN`,
      ],
      [
        () => squares.replant(shiftedOf, {seconds: 1, from: {x: 0, z: Number.POSITIVE_INFINITY}}),
        RangeError,
        `${REPLANT}: from.z must be a finite number, got Infinity`,
      ],
      [
        () => squares.replant(42 as never, {seconds: 1}),
        TypeError,
        `${REPLANT}: places must be a function (col, row) => places or {scatter}, got 42`,
      ],
      [
        () => squares.replant({scatter: {}} as never, {seconds: 1}),
        TypeError,
        `${REPLANT}: places.scatter must be a Scatter, got {}`,
      ],
    ];
    for (const [fn, type, message] of refusals) {
      expectRefusal(fn, type, message);
      for (let frame = 0; frame < 4; frame++) squares.budget.update(0.5);
      expect(standing(field)).toEqual(sorted(latticeOf(0, 0)));
    }

    squares.dispose();
    expectRefusal(() => squares.replant(shiftedOf, {seconds: 1}), Error, `${REPLANT}: the squares are disposed`);
    field.dispose();
  });

  test('a factory built from {scatter} refuses a replant from a function, leaving its places planted', () => {
    const field = makeField();
    const meadow = new Scatter({seed: 9, density: {scale: 30}, spacing: [1, 2], species: {grass: 1}});
    const squares = new FieldSquares(field, {scatter: meadow}, {budget: roomy()});
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    const before = standing(field);
    // the field holds its places as 32-bit floats: the count is compared now, the places after the refusal
    expect(before).toHaveLength(meadow.placesOfSquare(0, 0, 10).length);
    expect(before.length).toBeGreaterThan(0);

    expectRefusal(
      () => squares.replant(shiftedOf, {seconds: 1}),
      TypeError,
      'FieldSquares#replant(): a FieldSquares built from {scatter} is replanted from a {scatter}, got [Function: shiftedOf]',
    );
    for (let frame = 0; frame < 4; frame++) squares.budget.update(0.5);
    expect(standing(field)).toEqual(before);
    field.dispose();
  });

  test('settled waits for the grow-in and the replant', () => {
    const field = makeField();
    const budget = roomy();
    const squares = new FieldSquares(field, latticeOf, {budget, growIn: 1});
    squares.createTile(tile(0, 0));
    budget.update(0.25);
    expect(budget.settled).toBe(false);
    // the first frame planted; the grow-in runs a second from there
    for (let i = 0; i < 3; i++) budget.update(0.25);
    expect(budget.settled).toBe(false);
    budget.update(0.25);
    expect(budget.settled).toBe(true);

    squares.replant(shiftedOf, {seconds: 2});
    expect(budget.settled).toBe(false);
    for (let i = 0; i < 4; i++) budget.update(0.5);
    // the old squares are gone and the new ones stand, still growing in
    expect(budget.settled).toBe(false);
    for (let i = 0; i < 2; i++) budget.update(0.5);
    expect(budget.settled).toBe(true);
    field.dispose();
  });

  test('replant with reach staggers by the distance up to reach and waits the most beyond', () => {
    const field = new SpriteField(Kind, {chunkSize: 40, extent: 1});
    const handles: Handle[] = [];
    const wide = (col: number, row: number) => [0, 5, 10, 20].map((x) => ({x: 40 * col + x, y: 0, z: 40 * row}));
    const squares = new FieldSquares(field, wide, {budget: roomy(), init: (handle) => handles.push(handle)});
    squares.createTile(new Map2DTileCoords(0, 0, new AABB2(0, 0, 40, 40)));
    squares.budget.update(0);

    squares.replant(wide, {seconds: 2, from: {x: 0, z: 0}, reach: 10});
    squares.budget.update(0.75);
    expect(dissolvesOf(handles)).toEqual([0.75, 0.25, 0, 0]);
    field.dispose();
  });

  test('replant refuses a reach that is not positive and finite', () => {
    const field = makeField();
    const squares = new FieldSquares(field, latticeOf, {budget: roomy()});
    squares.createTile(tile(0, 0));
    squares.budget.update(0.5);
    const before = standing(field);
    for (const [reach, shown] of [
      [0, '0'],
      [-1, '-1'],
      [Number.NaN, 'NaN'],
      [Number.POSITIVE_INFINITY, 'Infinity'],
    ] as const) {
      expectRefusal(
        () => squares.replant(shiftedOf, {seconds: 2, reach}),
        RangeError,
        `FieldSquares#replant(): reach must be a finite number above 0, got ${shown}`,
      );
    }
    for (let frame = 0; frame < 4; frame++) squares.budget.update(0.5);
    expect(standing(field)).toEqual(before);
    field.dispose();
  });
});
