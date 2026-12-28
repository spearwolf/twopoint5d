import type {Object3D} from 'three/webgpu';
import type {IMap2DTileCoords, IMapTileFactory} from '../map2d/types.js';
import {Scatter, type ScatterPlace} from '../scatter/Scatter.js';
import type {ScatterJob} from '../scatter/ScatterJob.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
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
const REPLANT = 'FieldSquares#replant()';
const FOCUS = 'FieldSquares#setFocus()';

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
  /** Called with each object of a square before any of them is freed, while its handle is still alive. */
  readonly onFree?: (handle: FieldSquaresHandle<Field>) => void;
  /**
   * The seconds a new object dissolves in over: its `dissolve` is set to 1 before `init` and run
   * down to 0 by the budget's `update()`, whatever `init` wrote to it. Needs `Dissolve` among the
   * features of the field's kind. 0 dissolves nothing in.
   */
  readonly growIn?: number;
}

/** The options of {@link FieldSquares#replant}. */
export interface FieldSquaresReplantOptions {
  /**
   * The seconds of the swap: each object dissolves out over half of them, after a delay of up to the
   * other half by its distance from {@link from}. 0, or a field whose kind lists no `Dissolve`,
   * swaps at once.
   */
  readonly seconds: number;
  /**
   * The point the old field dissolves out from, in the local space of the field. Without it, the
   * point of {@link FieldSquares#setFocus} while one is set, else the middle of the squares held —
   * the camera's square under a `RectangularVisibilityArea` around the camera, but a point out in the
   * view under `CameraBasedVisibility`, which sets the focus to the camera.
   */
  readonly from?: {readonly x: number; readonly z: number};
  /**
   * The distance on the ground from {@link from} at which an object waits the whole delay: the
   * delay is `seconds / 2 · min(1, d / reach)`, so objects of fields of different extent stagger
   * alike. Without it, the farthest object of the squares held is the reach.
   */
  readonly reach?: number;
}

// what the factory reads and writes of a handle and a place, whatever the field; `dissolve` only
// where the kind lists Dissolve
type Handle = {readonly alive: boolean; readonly x: number; readonly z: number; dissolve: number};
type Place = SpriteFieldPlace & {readonly species?: unknown};

// where the places of the squares come from: a function, or the job of a scatter and the species kept
interface PlacesSource {
  readonly fn: ((col: number, row: number) => unknown) | undefined;
  readonly scatter: Scatter | undefined;
  readonly species: ReadonlySet<string> | undefined;
}

// a square the map handed in: pending until it is planted, failed when its places could not be,
// leaving while its objects dissolve out for a replant, pending again once they are gone
interface Square {
  readonly col: number;
  readonly row: number;
  state: 'pending' | 'planted' | 'failed' | 'leaving';
  // the places, once worked out and until they are planted
  places: readonly Place[] | undefined;
  // a Scatter's job, from its first step until its places are whole
  job: ScatterJob | undefined;
  // the objects planted for the square, wherever they stand now
  handles: readonly Handle[];
  // the seconds its next objects dissolve in over, undefined for none
  fadeIn: number | undefined;
  // while leaving, how many of its objects still dissolve out
  running: number;
}

// a dissolve of one object from `from` to `to` over `duration` seconds once `delay` has passed; one
// out names its leaving square, which it counts down when it ends
interface DissolveRun {
  readonly handle: Handle;
  readonly square: Square | undefined;
  readonly from: number;
  readonly to: number;
  readonly delay: number;
  readonly duration: number;
  elapsed: number;
}

// the places handed to the constructor or replant(), checked
function placesSourceOf(places: unknown, where: string): PlacesSource {
  if (typeof places === 'function') {
    return {fn: places as (col: number, row: number) => unknown, scatter: undefined, species: undefined};
  }
  if (!isRecord(places) || !('scatter' in places)) {
    throw new TypeError(`${where}: places must be a function (col, row) => places or {scatter}, got ${describeValue(places)}`);
  }
  const scatter = places['scatter'];
  if (!(scatter instanceof Scatter)) {
    throw new TypeError(`${where}: places.scatter must be a Scatter, got ${describeValue(scatter)}`);
  }
  const names = places['species'];
  if (names !== undefined && (!Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === 'string'))) {
    throw new TypeError(`${where}: places.species must be a list of one or more species names, got ${describeValue(names)}`);
  }
  return {fn: undefined, scatter, species: names === undefined ? undefined : new Set<string>(names)};
}

/**
 * The factory of a `SquareWindow`, or of any `Map2D`, that makes a field endless: it plants the squares the map hands in into a
 * `SpriteField` or an `ImpostorField` and frees the objects of the squares the map takes back. A
 * square handed in is planted later, by the {@link budget}, nearest first and in steps, within the
 * milliseconds of a frame; `createTile()` only takes note of it, and never answers `noTileCapacity`.
 * Nearest is nearest to the point of {@link setFocus} while one is set, else to the middle of the
 * squares held: under a `RectangularVisibilityArea` around the camera the camera's own square, under
 * `CameraBasedVisibility` a point out in the view, since the squares held reach towards the horizon —
 * so there the page calls `setFocus()` with the camera's `x` and `z` every frame.
 *
 * Once per frame, in this order: `map.update()`, `budget.update(delta)`, then the fields' `update()`.
 *
 * - **The grid is the field's.** `tileWidth` and `tileHeight` of the map are the field's `chunkSize`,
 *   and `xOffset` and `yOffset` 0, so that a cell of the map is a square of the field. The sizes are
 *   checked with every square handed in; the offsets do not show in the tiles and are not checked.
 * - **The field stays where you put it.** The factory puts nothing into the node of its renderer, and
 *   the places are in the local space of the field. Under a `RectangularVisibilityArea`, set the map's
 *   `centerX` and `centerY` to the camera's `x` and `z` in that space: the rectangle is laid out around
 *   them. Under `CameraBasedVisibility` with `lookAtCenter = false`, its default, leave them at 0: the
 *   camera's own position already drives the squares handed in, and feeding it in scrolls the ground
 *   with the camera.
 * - **It frees only what it planted**: objects planted into the field outside the map are left alone,
 *   and an object goes with the square it was planted for, wherever it was moved since.
 *
 * With `growIn`, a new object dissolves in; {@link replant} dissolves the field out and the new one in.
 *
 * The field, the budget and the functions handed in stay the caller's. After {@link dispose},
 * `createTile()` answers `undefined`, `destroyTile()`, `updateTile()`, `update()`, `setFocus()`,
 * `clearFocus()` and a second `dispose()` do nothing, and `replant()` throws.
 */
// biome-ignore lint/suspicious/noExplicitAny: SpriteField is invariant in its API, so only `any` admits a field of any kind
export class FieldSquares<Field extends SpriteField<any> | ImpostorField<never, object>> implements IMapTileFactory<object> {
  /** The field the squares are planted into, handed to the constructor. */
  readonly field: Field;
  /** The budget the squares are planted under: the one handed in, or one of the factory's own of 3 ms. */
  readonly budget: PlantingBudget;

  #source: PlacesSource;
  readonly #init: ((handle: Handle, place: Place) => void) | undefined;
  readonly #onFree: ((handle: Handle) => void) | undefined;
  readonly #impostors: boolean;
  // whether the constructor was handed {scatter}: its init is typed for a ScatterPlace, so a replant takes
  // a {scatter} too
  readonly #fromScatter: boolean;
  readonly #growIn: number | undefined;
  // whether the field's kind lists Dissolve
  readonly #dissolves: boolean;
  // the dissolves running, in no order
  readonly #runs: DissolveRun[] = [];
  // the squares the map holds, in the order it handed them in
  readonly #squares = new Set<Square>();
  // the square whose places are worked out and wait for their plant: it keeps its turn
  #current: Square | undefined;
  // how many of the squares held are still pending: a frame with none ends without a scan
  #pending = 0;
  // the point of setFocus() in the local space of the field, while #focused
  #focused = false;
  #focusX = 0;
  #focusZ = 0;
  // the middle of the box of every square held, in squares and doubled, so in whole numbers, as
  // #findMiddle() left it
  #middleCol = 0;
  #middleRow = 0;
  readonly #work: PlantingWork;
  #disposed = false;

  /**
   * @throws a `TypeError` for a field that is no `SpriteField` or `ImpostorField`, for `places` that
   *   are no function or `{scatter, species?}`, a `scatter` that is no `Scatter`, `species` that are no
   *   list of one or more names, for options that are no object, a `budget` that is no `PlantingBudget`, an
   *   `init` or `onFree` that is no function and a `growIn` on a kind without `Dissolve`; a `RangeError` for a
   *   `growIn` that is no finite number of 0 or more; an `Error` for a disposed field. Nothing is built then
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
    const source = placesSourceOf(places, NEW);
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: options must be an object, got ${describeValue(options)}`);
    }
    const {budget, init, onFree, growIn} = options;
    if (budget !== undefined && !(budget instanceof PlantingBudget)) {
      throw new TypeError(`${NEW}: options.budget must be a PlantingBudget, got ${describeValue(budget)}`);
    }
    if (init !== undefined && typeof init !== 'function') {
      throw new TypeError(`${NEW}: options.init must be a function, got ${describeValue(init)}`);
    }
    if (onFree !== undefined && typeof onFree !== 'function') {
      throw new TypeError(`${NEW}: options.onFree must be a function, got ${describeValue(onFree)}`);
    }
    if (growIn !== undefined) assertFiniteAtLeast(growIn, NEW, 'options.growIn', 0);
    this.field = field;
    this.#impostors = impostors;
    if (this.#fieldDisposed()) throw new Error(`${NEW}: the field is disposed`);
    const features = impostors
      ? ImpostorFieldInternals.kindOf(field as ImpostorField<never, object>).features
      : (field as SpriteField<object>).kind.features;
    this.#dissolves = features.includes(Dissolve);
    if (growIn !== undefined && !this.#dissolves) {
      throw new TypeError(`${NEW}: options.growIn needs Dissolve among the features of the field's kind`);
    }

    this.#source = source;
    this.#fromScatter = source.scatter !== undefined;
    this.#growIn = growIn;
    this.#init = init as ((handle: Handle, place: Place) => void) | undefined;
    this.#onFree = onFree as ((handle: Handle) => void) | undefined;
    this.budget = budget ?? new PlantingBudget();
    this.#work = {
      advance: (seconds, errors) => this.#advance(seconds, errors),
      plant: (deadline, errors) => this.#plant(deadline, errors),
      settled: () => this.#pending === 0 && this.#runs.length === 0,
    };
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
      fadeIn: this.#growIn,
      running: 0,
    };
    this.#squares.add(square);
    this.#pending++;
    return square;
  }

  /** Does nothing: a square keeps its place on the grid. */
  updateTile(_tile: object, _tileCoords: IMap2DTileCoords): void {}

  /**
   * Frees the objects planted for the square, `onFree` called with each of them before the first is freed, at once also while they
   * dissolve out for a replant; a square not planted yet is never planted. An object the page freed
   * already is passed over. Does nothing for an object that is no square of this factory.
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

  /**
   * Swaps the places of the squares for `places`, which take the forms of the constructor's. Each
   * object dissolves from the `dissolve` it holds to 1 over `seconds / 2`, starting after
   * `seconds / 2 · min(1, d / reach)` — `d` its distance on the ground from `from`, by default the point
   * of {@link setFocus} or the middle of the squares held, `reach` by default the farthest object —, so the old field
   * dissolves out from that point. A square whose last object is gone is freed, `onFree` first, and
   * planted anew from `places` by the budget, dissolving in over `growIn`, else over `seconds / 2`.
   * Squares not planted yet, a started `Scatter` job and squares whose places failed are planted from
   * `places`. Objects already dissolving out for an earlier replant keep their run; the newest places
   * win. On a kind without `Dissolve`, and with `seconds` 0, every square is freed at once. A factory
   * built from `{scatter}` is replanted from a `{scatter}`, since its `init` is handed a
   * `ScatterPlace`; one built from a function may be replanted from either.
   *
   * @throws an `Error` once disposed; a `TypeError` for `places` the constructor refuses, for a
   *   function handed to a factory built from `{scatter}`, and for options that are no object or a
   *   `from` that is none; a `RangeError` for `seconds` that are no finite number of 0 or more, a
   *   `from.x` or `from.z` that is not finite and a `reach` that is no finite number above 0. Nothing
   *   changes then. What `onFree` throws while squares are freed at once, once every one is freed;
   *   several as an `AggregateError`
   */
  replant(places: FieldSquaresPlaces<Field>, options: FieldSquaresReplantOptions): void {
    if (this.#disposed) throw new Error(`${REPLANT}: the squares are disposed`);
    const source = placesSourceOf(places, REPLANT);
    if (this.#fromScatter && source.scatter === undefined) {
      throw new TypeError(
        `${REPLANT}: a FieldSquares built from {scatter} is replanted from a {scatter}, got ${describeValue(places)}`,
      );
    }
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${REPLANT}: options must be an object {seconds, from?, reach?}, got ${describeValue(options)}`);
    }
    const seconds = assertFiniteAtLeast(options.seconds, REPLANT, 'seconds', 0);
    const reach = options.reach === undefined ? undefined : assertPositiveFinite(options.reach, REPLANT, 'reach');
    let fromX: number;
    let fromZ: number;
    const from: unknown = options.from;
    if (from === undefined && this.#focused) {
      fromX = this.#focusX;
      fromZ = this.#focusZ;
    } else if (from === undefined) {
      this.#findMiddle();
      fromX = (this.#middleCol / 2) * this.field.chunkSize;
      fromZ = (this.#middleRow / 2) * this.field.chunkSize;
    } else {
      if (!isRecord(from)) throw new TypeError(`${REPLANT}: from must be an object {x, z}, got ${describeValue(from)}`);
      fromX = assertFinite(from['x'], REPLANT, 'from.x');
      fromZ = assertFinite(from['z'], REPLANT, 'from.z');
    }

    this.#source = source;
    this.#current = undefined;
    const half = seconds / 2;
    const atOnce = !this.#dissolves || seconds === 0;
    const fadeIn = this.#growIn ?? (atOnce ? undefined : half);
    // the dissolves in end here: an object dissolves out from where its grow-in left it
    const runs = this.#runs;
    let kept = 0;
    for (const run of runs) if (run.square !== undefined) runs[kept++] = run;
    runs.length = kept;

    let farthest = 0;
    if (!atOnce && reach === undefined) {
      for (const square of this.#squares) {
        if (square.state !== 'planted') continue;
        for (const {alive, x, z} of square.handles) if (alive) farthest = Math.max(farthest, Math.hypot(x - fromX, z - fromZ));
      }
    }
    let errors: unknown[] | undefined;
    for (const square of this.#squares) {
      square.places = undefined;
      square.job = undefined;
      square.fadeIn = fadeIn;
      if (square.state === 'pending' || (square.state === 'leaving' && !atOnce)) continue;
      if (square.state === 'planted' && !atOnce) {
        for (const handle of square.handles) {
          if (!handle.alive) continue;
          const d = Math.hypot(handle.x - fromX, handle.z - fromZ);
          const delay = reach !== undefined ? half * Math.min(1, d / reach) : farthest === 0 ? 0 : (half * d) / farthest;
          runs.push({handle, square, from: handle.dissolve, to: 1, delay, duration: half, elapsed: 0});
          square.running++;
        }
        if (square.running > 0) {
          square.state = 'leaving';
          continue;
        }
      }
      // a square whose places failed, one without objects left, or one freed at once
      square.state = 'pending';
      square.running = 0;
      this.#pending++;
      errors = this.#free(square, errors);
    }
    if (errors !== undefined) throwCollected(errors, `${REPLANT}: more than one onFree threw`);
  }

  /**
   * Sets the point the squares are planted from, in the local space of the field — `x` and `z` on the
   * ground: while it is set, the pending square nearest to it is planted first, and a {@link replant}
   * without `from` dissolves out from it. Under `CameraBasedVisibility` call it every frame with the
   * camera's `x` and `z`, so the squares at the camera come first; it allocates nothing. Does nothing
   * once disposed.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite; the focus stays as it was
   */
  setFocus(x: number, z: number): void {
    assertFinite(x, FOCUS, 'x');
    assertFinite(z, FOCUS, 'z');
    if (this.#disposed) return;
    this.#focusX = x;
    this.#focusZ = z;
    this.#focused = true;
  }

  /**
   * Clears the point of {@link setFocus}: the squares are planted from the middle of the squares held
   * again, and a {@link replant} without `from` dissolves out from it. Does nothing once disposed.
   */
  clearFocus(): void {
    this.#focused = false;
  }

  /** Does nothing: the squares are planted by the budget's `update()`. */
  update(): void {}

  /** Does nothing: the field stays where the page put it. */
  addToNode(_node: Object3D): void {}

  /** Does nothing: the field stays where the page put it. */
  removeFromNode(_node: Object3D): void {}

  /**
   * Frees every object the factory planted, `onFree` called with each of a square before the first of it is freed, drops the squares not
   * planted yet and the dissolves running, and leaves the budget. The field and the budget stay the
   * caller's. A second call does nothing; `replant()` throws afterwards.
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
    this.#runs.length = 0;
    this.#pending = 0;
    this.#current = undefined;
    if (errors !== undefined) throwCollected(errors, `${DISPOSE}: more than one onFree threw`);
  }

  #fieldDisposed(): boolean {
    return this.#impostors
      ? ImpostorFieldInternals.isDisposed(this.field as ImpostorField<never, object>)
      : SpriteFieldInternals.isDisposed(this.field as SpriteField<object>);
  }

  // the dissolves of a frame, advanced by its seconds: a run ended is swap-removed, and a leaving square
  // whose last run ends is freed and pending again
  #advance(seconds: number, errors: unknown[] | undefined): unknown[] | undefined {
    const runs = this.#runs;
    let i = 0;
    while (i < runs.length) {
      const run = runs[i]!;
      const {handle} = run;
      // a handle freed by the page, with its square or with the field ends its run unwritten
      let ended = !handle.alive;
      if (!ended) {
        run.elapsed += seconds;
        const t = run.elapsed - run.delay;
        if (t >= run.duration) {
          handle.dissolve = run.to;
          ended = true;
        } else if (t > 0) {
          handle.dissolve = run.from + ((run.to - run.from) * t) / run.duration;
        }
      }
      if (!ended) {
        i++;
        continue;
      }
      // the last run, not advanced yet, takes its place
      runs[i] = runs[runs.length - 1]!;
      runs.pop();
      const square = run.square;
      // a square freed at once or taken back while it was leaving counts nothing down: its runs are stale
      if (square !== undefined && square.state === 'leaving' && --square.running === 0 && this.#squares.has(square)) {
        square.state = 'pending';
        this.#pending++;
        errors = this.#free(square, errors);
      }
    }
    return errors;
  }

  // the work of a frame: one step at a time — the places of a square, or its plant — until the deadline
  #plant(deadline: number, errors: unknown[] | undefined): unknown[] | undefined {
    // the point nearest is measured from, in squares and doubled, worked out at the first square the
    // frame looks for: the focus, or the middle of the squares held
    let fromCol = Number.NaN;
    let fromRow = Number.NaN;
    while (this.#pending > 0 && !this.#disposed && !this.#fieldDisposed() && performance.now() < deadline) {
      let square = this.#current;
      if (square === undefined) {
        if (Number.isNaN(fromCol)) {
          if (this.#focused) {
            const size = this.field.chunkSize;
            fromCol = (2 * this.#focusX) / size;
            fromRow = (2 * this.#focusZ) / size;
          } else {
            this.#findMiddle();
            fromCol = this.#middleCol;
            fromRow = this.#middleRow;
          }
        }
        square = this.#nearestPending(fromCol, fromRow);
      }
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

  // the middle of the box of every square held into #middleCol and #middleRow, two fields rather than
  // an object answered, so that a frame allocates nothing for it
  #findMiddle(): void {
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
    this.#middleCol = minCol + maxCol + 1;
    this.#middleRow = minRow + maxRow + 1;
  }

  // the pending square whose middle lies nearest to (fromCol, fromRow), in squares and doubled: the
  // middle of the square (col, row) lies at (2 · col + 1, 2 · row + 1)
  #nearestPending(fromCol: number, fromRow: number): Square | undefined {
    let nearest: Square | undefined;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const square of this.#squares) {
      if (square.state !== 'pending') continue;
      const dc = 2 * square.col + 1 - fromCol;
      const dr = 2 * square.row + 1 - fromRow;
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
      const {fn, scatter, species} = this.#source;
      if (scatter === undefined) {
        places = fn!(square.col, square.row);
        if (!Array.isArray(places)) {
          throw new TypeError(
            `${WHERE}: places(${square.col}, ${square.row}) must answer a list of places, got ${describeValue(places)}`,
          );
        }
      } else {
        const job = (square.job ??= scatter.squareJob(square.col, square.row, this.field.chunkSize));
        this.#current = square;
        if (!job.step(deadline)) return errors;
        square.job = undefined;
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

  // one step: the places of a square planted, dissolve 1 written to each object where it dissolves in,
  // then init called with each object
  #plantSquare(square: Square, errors: unknown[] | undefined): unknown[] | undefined {
    const places = square.places!;
    square.places = undefined;
    let handles: readonly Handle[];
    try {
      // a handle of either field stands somewhere, and holds a dissolve where the kind lists Dissolve
      handles = this.#impostors
        ? this.#plantImpostors(places)
        : ((this.field as SpriteField<object>).plant(places) as unknown as readonly Handle[]);
    } catch (error) {
      square.state = 'failed';
      this.#pending--;
      (errors ??= []).push(error);
      return errors;
    }
    square.state = 'planted';
    this.#pending--;
    square.handles = handles;
    const fadeIn = square.fadeIn;
    // a fade-in of 0 seconds dissolves nothing in, so the new objects show from their first frame
    if (fadeIn !== undefined && fadeIn > 0) {
      for (const handle of handles) {
        handle.dissolve = 1;
        this.#runs.push({handle, square: undefined, from: 1, to: 0, delay: 0, duration: fadeIn, elapsed: 0});
      }
    }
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
    return handles as unknown as Handle[];
  }

  // frees the objects of a square in one piece, onFree called with each before; one the page freed is passed over
  #free(square: Square, errors: unknown[] | undefined): unknown[] | undefined {
    const {handles} = square;
    square.handles = [];
    const onFree = this.#onFree;
    if (onFree !== undefined) {
      for (const handle of handles) {
        if (!handle.alive) continue;
        try {
          onFree(handle);
        } catch (error) {
          (errors ??= []).push(error);
        }
      }
    }
    if (this.#impostors) {
      ImpostorFieldInternals.free(this.field as ImpostorField<never, object>, handles as unknown as ImpostorFieldHandle[]);
    } else {
      SpriteFieldInternals.free(this.field as SpriteField<object>, handles as unknown as SpriteFieldHandle<object>[]);
    }
    return errors;
  }
}
