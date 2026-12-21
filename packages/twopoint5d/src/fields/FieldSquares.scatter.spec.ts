import {BoxGeometry, DataTexture, Mesh, MeshBasicNodeMaterial, RenderTarget, Vector3} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, expectTypeOf, test, vi} from 'vitest';

import {AABB2} from '../map2d/AABB2.js';
import {Map2DTileCoords} from '../map2d/Map2DTileCoords.js';
import {Scatter, type ScatterPlace} from '../scatter/Scatter.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {FieldSquares} from './FieldSquares.js';
import {ImpostorField} from './ImpostorField.js';
import {PlantingBudget} from './PlantingBudget.js';
import {SpriteField} from './SpriteField.js';

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});

const SIZE = 40;
const CELL = 1 / Math.SQRT2;

// the clock of performance.now(), advanced only by the density of the scatter under work
let clock = 0;
// the x of each density call, in the order of the calls
let xs: number[] = [];
let densityAnswer: number | undefined;

beforeEach(() => {
  clock = 0;
  xs = [];
  densityAnswer = undefined;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ten milliseconds for a thousand cells: a row costs 0.01 ms of its width in cells
const density = {
  scale: 30,
  fn: (x: number, _z: number, d: number) => {
    clock += 0.01;
    xs.push(x);
    return densityAnswer ?? d;
  },
};

const makeScatter = () => new Scatter({seed: 3, density, spacing: [1, 2], species: {grass: 4, lantern: 1}});

const makeField = () => new SpriteField(Kind, {chunkSize: SIZE, extent: 1});

const tile = (col: number, row: number) => new Map2DTileCoords(col, row, new AABB2(SIZE * col, SIZE * row, SIZE, SIZE));

// the cost of one grid row of the square (col, 0)
const rowCost = (col: number) => 0.01 * (Math.floor((SIZE * (col + 1) + 2) / CELL) - Math.floor((SIZE * col - 2) / CELL) + 1);

// the places of a square, worked out beforehand without leaving the clock moved
const expectedPlaces = (scatter: Scatter, col: number, row = 0) => {
  const places = scatter.placesOfSquare(col, row, SIZE);
  clock = 0;
  xs = [];
  return places;
};

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

const makeSheet = () =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center: new Vector3(0, 3, 4),
    radius: 2,
  });

describe('FieldSquares with a Scatter', () => {
  test('a square of a Scatter is worked in steps across frames and planted once its places are whole', () => {
    const scatter = makeScatter();
    const expected = expectedPlaces(scatter, 0);
    const field = makeField();
    const seen: {x: number; z: number}[] = [];
    const squares = new FieldSquares(
      field,
      {scatter},
      {budget: new PlantingBudget(1), init: (handle) => seen.push({x: handle.x, z: handle.z})},
    );
    squares.createTile(tile(0, 0));

    let frames = 0;
    while (seen.length === 0 && frames < 1000) {
      squares.budget.update(1 / 60);
      frames++;
    }
    expect(frames).toBeGreaterThanOrEqual(3);
    expect(expected.length).toBeGreaterThan(0);
    expect(seen).toEqual(expected.map(({x, z}) => ({x: Math.fround(x), z: Math.fround(z)})));
    field.dispose();
  });

  test('never past the budget by more than one grid row', () => {
    const scatter = makeScatter();
    const field = makeField();
    const ms = 1;
    let planted = 0;
    const squares = new FieldSquares(field, {scatter}, {budget: new PlantingBudget(ms), init: () => planted++});
    squares.createTile(tile(0, 0));

    let frames = 0;
    while (planted === 0 && frames < 1000) {
      const start = clock;
      squares.budget.update(1 / 60);
      expect(clock - start).toBeLessThanOrEqual(ms + rowCost(0) + 1e-9);
      frames++;
    }
    expect(planted).toBeGreaterThan(0);
    field.dispose();
  });

  test('a started job keeps its turn until its square is planted', () => {
    const scatter = makeScatter();
    const field = makeField();
    const order: number[] = [];
    const squares = new FieldSquares(
      field,
      {scatter},
      {budget: new PlantingBudget(0.1), init: (_handle, place) => order.push(Math.floor(place.x / SIZE))},
    );
    squares.createTile(tile(3, 0));
    squares.budget.update(1 / 60);
    // (0, 0) is now the nearest to the middle of the squares held, (3, 0) is started
    squares.createTile(tile(0, 0));
    squares.createTile(tile(-4, 0));

    for (let frames = 0; order.length === 0 && frames < 2000; frames++) squares.budget.update(1 / 60);
    expect(order[0]).toBe(3);
    field.dispose();
  });

  test('a square taken back while its job runs drops the job', () => {
    const scatter = makeScatter();
    const expected = expectedPlaces(scatter, 3);
    const field = makeField();
    const seen: number[][] = [];
    const squares = new FieldSquares(
      field,
      {scatter},
      {budget: new PlantingBudget(0.1), init: (_handle, place) => seen.push([place.x, place.z])},
    );
    const far = squares.createTile(tile(3, 0))!;
    squares.budget.update(1 / 60);
    expect(xs.every((x) => x > 100)).toBe(true);

    squares.destroyTile(far);
    squares.createTile(tile(0, 0));
    xs = [];
    squares.budget.update(1 / 60);
    expect(xs.length).toBeGreaterThan(0);
    expect(xs.every((x) => x < 100)).toBe(true);

    // handed in again, the square starts fresh and ends with its own places
    squares.createTile(tile(3, 0));
    for (let frames = 0; frames < 3000; frames++) squares.budget.update(1 / 60);
    expect(seen.filter(([x]) => Math.floor(x! / SIZE) === 3)).toEqual(expected.map(({x, z}) => [x, z]));
    field.dispose();
  });

  test('species keeps the places of the species named', () => {
    const scatter = makeScatter();
    const expected = expectedPlaces(scatter, 0);
    expect(expected.some((place) => place.species === 'grass')).toBe(true);
    const lanterns = expected.filter((place) => place.species === 'lantern');
    expect(lanterns.length).toBeGreaterThan(0);

    const field = makeField();
    const planted: ScatterPlace[] = [];
    const squares = new FieldSquares(field, {scatter, species: ['lantern']}, {init: (_handle, place) => planted.push(place)});
    squares.createTile(tile(0, 0));
    for (let frames = 0; frames < 1000 && planted.length < lanterns.length; frames++) squares.budget.update(1 / 60);
    expect(planted).toEqual(lanterns);
    field.dispose();
  });

  test('an impostor field plants the places of a scatter as their species', () => {
    const scatter = new Scatter({seed: 5, density: {scale: 30}, spacing: [3, 6], groves: {size: 20, species: {oak: 1, fir: 1}}});
    const field = new ImpostorField({chunkSize: SIZE, nearLimit: 4});
    field.addSpecies('oak', {sheet: makeSheet(), parts: new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial())});
    field.addSpecies('fir', {sheet: makeSheet(), parts: new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial())});
    const pairs: [string, string][] = [];
    const squares = new FieldSquares(field, {scatter}, {init: (handle, place) => pairs.push([handle.species, place.species])});
    squares.createTile(tile(0, 0));
    for (let frames = 0; frames < 1000 && pairs.length === 0; frames++) squares.budget.update(1 / 60);

    expect(pairs.length).toBeGreaterThan(0);
    expect(new Set(pairs.map(([species]) => species)).size).toBe(2);
    for (const [handleSpecies, placeSpecies] of pairs) expect(handleSpecies).toBe(placeSpecies);
    squares.dispose();
    field.dispose();
  });

  test('a step that throws leaves its square empty and comes out of update()', () => {
    const wild = makeScatter();
    const calm = new Scatter({seed: 4, density: {scale: 30}, spacing: [3, 6], species: {grass: 1}});
    const budget = new PlantingBudget(1000);
    const wildField = makeField();
    const calmField = makeField();
    const wildSquares = new FieldSquares(wildField, {scatter: wild}, {budget});
    let calmPlanted = 0;
    const calmSquares = new FieldSquares(calmField, {scatter: calm}, {budget, init: () => calmPlanted++});
    wildSquares.createTile(tile(0, 0));
    calmSquares.createTile(tile(0, 0));

    densityAnswer = 2;
    const error = errorOf(() => budget.update(1 / 60));
    expect(error).toBeInstanceOf(RangeError);
    expect(error.message).toBe('Scatter: density.fn must answer a number from 0 to 1, got 2');
    // the other factory's square was planted in the same frame
    expect(calmPlanted).toBeGreaterThan(0);

    // not tried again
    const calls = xs.length;
    densityAnswer = undefined;
    budget.update(1 / 60);
    budget.update(1 / 60);
    expect(xs.length).toBe(calls);
    expect(wildField.chunks).toHaveLength(0);
    wildField.dispose();
    calmField.dispose();
  });

  test('refuses a scatter or species it cannot use', () => {
    const field = makeField();
    const scatter = makeScatter();
    const refused = (places: unknown) => errorOf(() => new FieldSquares(field, places as never));
    const bad = refused({scatter: {}});
    expect(bad).toBeInstanceOf(TypeError);
    expect(bad.message).toBe('new FieldSquares(): places.scatter must be a Scatter, got {}');
    for (const [species, shown] of [
      [[], '[]'],
      [['grass', 3], '["grass", 3]'],
    ] as const) {
      const error = refused({scatter, species});
      expect(error).toBeInstanceOf(TypeError);
      expect(error.message).toBe(`new FieldSquares(): places.species must be a list of one or more species names, got ${shown}`);
    }
    expect(refused({}).message).toBe('new FieldSquares(): places must be a function (col, row) => places or {scatter}, got {}');
    field.dispose();
  });

  test('init is handed a ScatterPlace under {scatter}', () => {
    const field = makeField();
    new FieldSquares(
      field,
      {scatter: makeScatter()},
      {
        init: (_handle, place) => {
          expectTypeOf(place).toEqualTypeOf<ScatterPlace>();
        },
      },
    );
    field.dispose();
  });

  test('settled stays false while a Scatter job runs', () => {
    const field = makeField();
    const budget = new PlantingBudget(1);
    const squares = new FieldSquares(field, {scatter: makeScatter()}, {budget});
    squares.createTile(tile(0, 0));
    budget.update(1 / 60);
    expect(field.chunks).toHaveLength(0);
    expect(budget.settled).toBe(false);
    for (let frames = 0; field.chunks.length === 0 && frames < 1000; frames++) budget.update(1 / 60);
    expect(field.chunks).toHaveLength(1);
    expect(budget.settled).toBe(true);
    field.dispose();
  });
});
