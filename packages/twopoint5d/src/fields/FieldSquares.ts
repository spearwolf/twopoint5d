import type {Object3D} from 'three/webgpu';
import type {IMap2DTileCoords, IMapTileFactory} from '../map2d/types.js';
import {Scatter, type ScatterPlace} from '../scatter/Scatter.js';
import type {ScatterJob} from '../scatter/ScatterJob.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';
import {ImpostorField, type ImpostorFieldHandle, ImpostorFieldInternals, type ImpostorFieldPlace} from './ImpostorField.js';
import {PlantingBudget, PlantingBudgetInternals, type PlantingWork} from './PlantingBudget.js';
import {SpriteField, type SpriteFieldHandle, SpriteFieldInternals, type SpriteFieldPlace} from './SpriteField.js';

const WHERE = 'FieldSquares';
const NEW = 'new FieldSquares()';
const DESTROY = 'FieldSquares#destroyTile()';
const DISPOSE = 'FieldSquares#dispose()';

/** An object a {@link FieldSquares} planted: a handle of its field. */
export type FieldSquaresHandle<Field> =
  Field extends ImpostorField<never, infer Api>
    ? ImpostorFieldHandle<Api>
    : Field extends SpriteField<infer Api>
      ? SpriteFieldHandle<Api>
      : never;

/** A place a {@link FieldSquares} plants: a place of its field, which for an `ImpostorField` names its species. */
export type FieldSquaresPlace<Field> =
  Field extends ImpostorField<never, object> ? ImpostorFieldPlace & {readonly species: string} : SpriteFieldPlace;

/**
 * Where the places of a square come from, in the local space of the field. The square `(col, row)`
 * covers `[col · chunkSize, (col + 1) · chunkSize)` on X and `[row · chunkSize, (row + 1) · chunkSize)`
 * on Z.
 *
 * - **A function** `(col, row) => places`. One that answers the same places for the same square every
 *   time gives back the same field wherever the camera returns.
 * - **`{scatter, species?}`**: the places of the square are those of `scatter.squareJob()`, worked row by
 *   row under the budget, so a dense square spreads over frames. `species`, a list of names, keeps the
 *   places of those species: one scatter's grass and its lanterns go to two fields. Each factory works
 *   its own job, so two fields of one scatter work its squares twice.
 */
export type FieldSquaresPlaces<Field> =
  | ((col: number, row: number) => readonly FieldSquaresPlace<Field>[])
  | {readonly scatter: Scatter; readonly species?: readonly string[]};

/**
 * The options of a {@link FieldSquares}. `Place` is what `init` is handed: the place of the field, and
 * with a `{scatter}` the `ScatterPlace`.
 */
export interface FieldSquaresOptions<Field, Place = FieldSquaresPlace<Field>> {
  /** The milliseconds a frame shares with the other factories handed the same budget; one of its own, of 3 ms, without it. */
  readonly budget?: PlantingBudget;
  /** Called with each object planted and its place, in the order of the places of its square. */
  readonly init?: (handle: FieldSquaresHandle<Field>, place: Place) => void;
  /** Called with each object of a square before it is freed, while its handle is still alive. */
  readonly onFree?: (handle: FieldSquaresHandle<Field>) => void;
}

// what the factory reads of a handle and a place, whatever the field
type Handle = {readonly alive: boolean};
type Place = SpriteFieldPlace & {readonly species?: unknown};

// a square the map handed in: pending until it is planted, failed when its places could not be
interface Square {
  readonly col: number;
  readonly row: number;
  state: 'pending' | 'planted' | 'failed';
  // the places, once worked out and until they are planted
  places: readonly Place[] | undefined;
  // a Scatter's job, from its first step until its places are whole
  job: ScatterJob | undefined;
  // the objects planted for the square, wherever they stand now
  handles: readonly Handle[];
}

/**
 * The factory of a `Map2D` that makes a field endless: it plants the squares the map hands in into a
 * `SpriteField` or an `ImpostorField` and frees the objects of the squares the map takes back. A
 * square handed in is planted later, by the {@link budget}, nearest first and in steps, within the
 * milliseconds of a frame; `createTile()` only takes note of it, and never answers `noTileCapacity`.
 *
 * Once per frame, in this order: `map.update()`, `budget.update(delta)`, then the fields' `update()`.
 *
 * - **The grid is the field's.** `tileWidth` and `tileHeight` of the map are the field's `chunkSize`,
 *   and `xOffset` and `yOffset` 0, so that a cell of the map is a square of the field. The sizes are
 *   checked with every square handed in; the offsets do not show in the tiles and are not checked.
 * - **The field stays where you put it.** The factory puts nothing into the node of its renderer, and
 *   the places are in the local space of the field. Set the map's `centerX` and `centerY` to the
 *   camera's `x` and `z` in that space.
 * - **It frees only what it planted**: objects planted into the field outside the map are left alone,
 *   and an object goes with the square it was planted for, wherever it was moved since.
 *
 * The field, the budget and the functions handed in stay the caller's. After {@link dispose},
 * `createTile()` answers `undefined`, and `destroyTile()`, `updateTile()`, `update()` and a second
 * `dispose()` do nothing.
 */
// biome-ignore lint/suspicious/noExplicitAny: SpriteField is invariant in its API, so only `any` admits a field of any kind
export class FieldSquares<Field extends SpriteField<any> | ImpostorField<never, object>> implements IMapTileFactory<object> {
  /** The field the squares are planted into, handed to the constructor. */
  readonly field: Field;
  /** The budget the squares are planted under: the one handed in, or one of the factory's own of 3 ms. */
  readonly budget: PlantingBudget;

  readonly #places: ((col: number, row: number) => unknown) | undefined;
  readonly #scatter: Scatter | undefined;
  readonly #species: ReadonlySet<string> | undefined;
  readonly #init: ((handle: Handle, place: Place) => void) | undefined;
  readonly #onFree: ((handle: Handle) => void) | undefined;
  readonly #impostors: boolean;
  // the squares the map holds, in the order it handed them in
  readonly #squares = new Set<Square>();
  // the square whose places are worked out and wait for their plant: it keeps its turn
  #current: Square | undefined;
  // how many of the squares held are still pending: a frame with none ends without a scan
  #pending = 0;
  readonly #work: PlantingWork;
  #disposed = false;

  /**
   * @throws a `TypeError` for a field that is no `SpriteField` or `ImpostorField`, for `places` that
   *   are no function or `{scatter, species?}`, a `scatter` that is no `Scatter`, `species` that are no
   *   list of one or more names, for options that are no object, a `budget` that is no `PlantingBudget` and an
   *   `init` or `onFree` that is no function; an `Error` for a disposed field. Nothing is built then
   */
  constructor(
    field: Field,
    places: (col: number, row: number) => readonly FieldSquaresPlace<Field>[],
    options?: FieldSquaresOptions<Field>,
  );
  constructor(
    field: Field,
    places: {readonly scatter: Scatter; readonly species?: readonly string[]},
    options?: FieldSquaresOptions<Field, ScatterPlace>,
  );
  constructor(
    field: Field,
    places: FieldSquaresPlaces<Field>,
    options?: FieldSquaresOptions<Field, FieldSquaresPlace<Field> | ScatterPlace>,
  );
  constructor(field: Field, places: FieldSquaresPlaces<Field>, options: FieldSquaresOptions<Field, never> = {}) {
    const given: unknown = field;
    const impostors = given instanceof ImpostorField;
    if (!impostors && !(given instanceof SpriteField)) {
      throw new TypeError(
        `${NEW}: field must be a SpriteField or an ImpostorField, got ${describeThreeValue(given, 'isObject3D')}`,
      );
    }
    let scatter: Scatter | undefined;
    let species: ReadonlySet<string> | undefined;
    if (typeof places !== 'function') {
      const given: unknown = places;
      if (!isRecord(given) || !('scatter' in given)) {
        throw new TypeError(`${NEW}: places must be a function (col, row) => places or {scatter}, got ${describeValue(places)}`);
      }
      if (!(given['scatter'] instanceof Scatter)) {
        throw new TypeError(`${NEW}: places.scatter must be a Scatter, got ${describeValue(given['scatter'])}`);
      }
      scatter = given['scatter'];
      const names = given['species'];
      if (names !== undefined) {
        if (!Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === 'string')) {
          throw new TypeError(`${NEW}: places.species must be a list of one or more species names, got ${describeValue(names)}`);
        }
        species = new Set<string>(names);
      }
    }
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: options must be an object, got ${describeValue(options)}`);
    }
    const {budget, init, onFree} = options;
    if (budget !== undefined && !(budget instanceof PlantingBudget)) {
      throw new TypeError(`${NEW}: options.budget must be a PlantingBudget, got ${describeValue(budget)}`);
    }
    if (init !== undefined && typeof init !== 'function') {
      throw new TypeError(`${NEW}: options.init must be a function, got ${describeValue(init)}`);
    }
    if (onFree !== undefined && typeof onFree !== 'function') {
      throw new TypeError(`${NEW}: options.onFree must be a function, got ${describeValue(onFree)}`);
    }
    this.field = field;
    this.#impostors = impostors;
    if (this.#fieldDisposed()) throw new Error(`${NEW}: the field is disposed`);

    this.#places = typeof places === 'function' ? places : undefined;
    this.#scatter = scatter;
    this.#species = species;
    this.#init = init as ((handle: Handle, place: Place) => void) | undefined;
    this.#onFree = onFree as ((handle: Handle) => void) | undefined;
    this.budget = budget ?? new PlantingBudget();
    this.#work = {plant: (deadline, errors) => this.#plant(deadline, errors)};
    PlantingBudgetInternals.join(this.budget, this.#work);
  }

  /**
   * Takes note of the square of `tileCoords` and answers it at once; its places are worked out and
   * planted by the budget's `update()`. Answers `undefined` once disposed.
   *
   * @throws a `RangeError` for a tile whose width or height is not the field's `chunkSize`; nothing is
   *   noted then
   */
  createTile(tileCoords: IMap2DTileCoords): object | undefined {
    if (this.#disposed) return undefined;
    const {width, height} = tileCoords.view;
    const size = this.field.chunkSize;
    if (width !== size || height !== size) {
      throw new RangeError(
        `${WHERE}: the tiles of the map are ${describeValue(width)} × ${describeValue(height)}, the squares of the field ${describeValue(size)} — set tileWidth and tileHeight of the map to the field's chunkSize, and xOffset and yOffset to 0`,
      );
    }
    const square: Square = {
      col: tileCoords.x,
      row: tileCoords.y,
      state: 'pending',
      places: undefined,
      job: undefined,
      handles: [],
    };
    this.#squares.add(square);
    this.#pending++;
    return square;
  }

  /** Does nothing: a square keeps its place on the grid. */
  updateTile(_tile: object, _tileCoords: IMap2DTileCoords): void {}

  /**
   * Frees the objects planted for the square, `onFree` called before each; a square not planted yet
   * is never planted. An object the page freed already is passed over. Does nothing for an object
   * that is no square of this factory.
   *
   * @throws what `onFree` throws, once every object of the square is freed. Several as an `AggregateError`
   */
  destroyTile(tile: object): void {
    const square = tile as Square;
    if (!this.#squares.delete(square)) return;
    if (square.state === 'pending') this.#pending--;
    if (this.#current === square) this.#current = undefined;
    const errors = this.#free(square, undefined);
    if (errors !== undefined) throwCollected(errors, `${DESTROY}: more than one onFree threw`);
  }

  /** Does nothing: the squares are planted by the budget's `update()`. */
  update(): void {}

  /** Does nothing: the field stays where the page put it. */
  addToNode(_node: Object3D): void {}

  /** Does nothing: the field stays where the page put it. */
  removeFromNode(_node: Object3D): void {}

  /**
   * Frees every object the factory planted, `onFree` called before each, drops the squares not
   * planted yet and leaves the budget. The field and the budget stay the caller's. A second call
   * does nothing.
   *
   * @throws what `onFree` throws, once every object is freed. Several as an `AggregateError`
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    PlantingBudgetInternals.leave(this.budget, this.#work);
    let errors: unknown[] | undefined;
    for (const square of this.#squares) errors = this.#free(square, errors);
    this.#squares.clear();
    this.#pending = 0;
    this.#current = undefined;
    if (errors !== undefined) throwCollected(errors, `${DISPOSE}: more than one onFree threw`);
  }

  #fieldDisposed(): boolean {
    return this.#impostors
      ? ImpostorFieldInternals.isDisposed(this.field as ImpostorField<never, object>)
      : SpriteFieldInternals.isDisposed(this.field as SpriteField<object>);
  }

  // the work of a frame: one step at a time — the places of a square, or its plant — until the deadline
  #plant(deadline: number, errors: unknown[] | undefined): unknown[] | undefined {
    while (this.#pending > 0 && !this.#disposed && !this.#fieldDisposed() && performance.now() < deadline) {
      const square = this.#current ?? this.#nearestPending();
      if (square === undefined) break;
      if (square.places === undefined) {
        errors = this.#workOut(square, deadline, errors);
      } else {
        this.#current = undefined;
        errors = this.#plantSquare(square, errors);
      }
    }
    return errors;
  }

  // the pending square whose middle lies nearest to the middle of the box of every square held
  #nearestPending(): Square | undefined {
    let minCol = Number.POSITIVE_INFINITY;
    let maxCol = Number.NEGATIVE_INFINITY;
    let minRow = Number.POSITIVE_INFINITY;
    let maxRow = Number.NEGATIVE_INFINITY;
    for (const {col, row} of this.#squares) {
      if (col < minCol) minCol = col;
      if (col > maxCol) maxCol = col;
      if (row < minRow) minRow = row;
      if (row > maxRow) maxRow = row;
    }
    // twice the middles, in whole numbers
    const middleCol = minCol + maxCol + 1;
    const middleRow = minRow + maxRow + 1;
    let nearest: Square | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const square of this.#squares) {
      if (square.state !== 'pending') continue;
      const dc = 2 * square.col + 1 - middleCol;
      const dr = 2 * square.row + 1 - middleRow;
      const distance = dc * dc + dr * dr;
      if (distance < nearestDistance) {
        nearest = square;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  // one step: the places of a square, checked — a call of the function, or a step of the scatter's job,
  // which keeps its turn until its square is planted; a square whose places fail stays empty
  #workOut(square: Square, deadline: number, errors: unknown[] | undefined): unknown[] | undefined {
    try {
      let places: unknown;
      if (this.#scatter === undefined) {
        places = this.#places!(square.col, square.row);
        if (!Array.isArray(places)) {
          throw new TypeError(
            `${WHERE}: places(${square.col}, ${square.row}) must answer a list of places, got ${describeValue(places)}`,
          );
        }
      } else {
        const job = (square.job ??= this.#scatter.squareJob(square.col, square.row, this.field.chunkSize));
        this.#current = square;
        if (!job.step(deadline)) return errors;
        square.job = undefined;
        const species = this.#species;
        places = species === undefined ? job.places : job.places.filter((place) => species.has(place.species));
      }
      if (this.#impostors) this.#checkSpecies(square, places as readonly unknown[]);
      square.places = places as readonly Place[];
      this.#current = square;
    } catch (error) {
      if (this.#current === square) this.#current = undefined;
      square.job = undefined;
      square.state = 'failed';
      this.#pending--;
      (errors ??= []).push(error);
    }
    return errors;
  }

  // every place of a square of an impostor field names a species of the field, checked before any is planted
  #checkSpecies(square: Square, places: readonly unknown[]): void {
    const names = ImpostorFieldInternals.speciesNames(this.field as ImpostorField<never, object>);
    const of = `of the square (${square.col}, ${square.row})`;
    for (let i = 0; i < places.length; i++) {
      const place = places[i];
      const species = isRecord(place) ? place['species'] : undefined;
      if (typeof species !== 'string') {
        throw new TypeError(
          `${WHERE}: places[${i}] ${of} names no species — a place of an ImpostorField carries its species, got ${describeValue(place)}`,
        );
      }
      if (!names.includes(species)) {
        const known = names.length === 0 ? 'no species is added yet' : `the species are: ${names.map(describeValue).join(', ')}`;
        throw new Error(
          `${WHERE}: places[${i}] ${of} names the species ${describeValue(species)}, which the field has not — ${known}`,
        );
      }
    }
  }

  // one step: the places of a square planted, then init called with each object
  #plantSquare(square: Square, errors: unknown[] | undefined): unknown[] | undefined {
    const places = square.places!;
    square.places = undefined;
    let handles: readonly Handle[];
    try {
      handles = this.#impostors ? this.#plantImpostors(places) : (this.field as SpriteField<object>).plant(places);
    } catch (error) {
      square.state = 'failed';
      this.#pending--;
      (errors ??= []).push(error);
      return errors;
    }
    square.state = 'planted';
    this.#pending--;
    square.handles = handles;
    const init = this.#init;
    if (init !== undefined) {
      for (let i = 0; i < handles.length; i++) {
        // an init that freed the square, the factory or the field leaves the others dead
        if (!handles[i]!.alive) continue;
        try {
          init(handles[i]!, places[i]!);
        } catch (error) {
          // the object stays planted, and the others get their init
          (errors ??= []).push(error);
        }
      }
    }
    return errors;
  }

  // the places of an impostor field, species by species in the order they first appear; a refusal of
  // a later species takes the objects of the earlier ones away again
  #plantImpostors(places: readonly Place[]): Handle[] {
    const field = this.field as ImpostorField<never, object>;
    const bySpecies = new Map<string, number[]>();
    for (let i = 0; i < places.length; i++) {
      const species = places[i]!.species as string;
      const indices = bySpecies.get(species);
      if (indices === undefined) bySpecies.set(species, [i]);
      else indices.push(i);
    }
    const handles = new Array<ImpostorFieldHandle<object>>(places.length);
    try {
      for (const [species, indices] of bySpecies) {
        const planted = field.plant(
          species,
          indices.map((i) => places[i]!),
        );
        for (let k = 0; k < indices.length; k++) handles[indices[k]!] = planted[k]!;
      }
    } catch (error) {
      for (const handle of handles) if (handle !== undefined) field.freeInstance(handle);
      throw error;
    }
    return handles;
  }

  // frees the objects of a square, onFree before each; one the page freed is passed over
  #free(square: Square, errors: unknown[] | undefined): unknown[] | undefined {
    const field = this.field as {freeInstance(handle: Handle): void};
    const onFree = this.#onFree;
    for (const handle of square.handles) {
      if (!handle.alive) continue;
      if (onFree !== undefined) {
        try {
          onFree(handle);
        } catch (error) {
          (errors ??= []).push(error);
        }
      }
      field.freeInstance(handle);
    }
    square.handles = [];
    return errors;
  }
}
