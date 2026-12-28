import {Map2D} from '../map2d/Map2D.js';
import {Map2DTileRenderer} from '../map2d/Map2DTileRenderer.js';
import {RectangularVisibilityArea} from '../map2d/RectangularVisibilityArea.js';
import type {IMapTileFactory} from '../map2d/types.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';

const NEW = 'new SquareWindow()';
const FOLLOW = 'SquareWindow#follow()';

// what a RectangularVisibilityArea hands out at most
const MAX_SQUARES = 10_000;

// all that Map2DTileRenderer calls, whatever the squares are
const CALLS = ['addToNode', 'removeFromNode', 'createTile', 'updateTile', 'destroyTile', 'update'] as const;

/** The options of {@link SquareWindow}, named as those of a level of a `Terrain`. */
export interface SquareWindowOptions {
  /** The side of a square, in units of the scene; for `FieldSquares` the `chunkSize` of the field. */
  readonly tileSize: number;
  /** The side of the piece of ground around the point of `follow()` whose squares stand. */
  readonly view: number;
}

/**
 * The squares of the ground around whoever moves over it: hands each one that comes into its window to the factories —
 * `FieldSquares`, `ObjectSquares`, an `IMapTileFactory` of your own —, and takes it back as it falls behind.
 *
 * ```ts
 * const land = new SquareWindow([new FieldSquares(trees, {scatter}, {budget}), houses], {tileSize: 80, view: 900});
 *
 * // once per frame
 * land.follow(walker.x, walker.z);
 * budget.update(deltaTime);
 * ```
 *
 * Factories with the same squares share a window; one with squares of another size, or that should reach less far, takes a
 * window of its own.
 *
 * It is a `Map2D` with a `RectangularVisibilityArea` and a `Map2DTileRenderer` for each factory, which draws nothing and
 * stands in no scene. Where a rectangle around a point is not enough — what a camera sees on the ground —, build that map
 * yourself; {@link map} is this one.
 *
 * It owns its map. The factories stay the caller's.
 */
export class SquareWindow {
  /** The map behind the window: its `visibilitor` sets another view while the page runs, its `clearTiles()` has all squares made again. */
  readonly map = new Map2D();
  readonly #renderers: readonly Map2DTileRenderer[];
  #disposed = false;

  /**
   * @param factories one factory, or several that are handed the same squares
   * @throws a `TypeError` for what is no factory, a list of none and options that are no object; a `RangeError` for a
   *   `tileSize` or a `view` that is no finite number above 0
   */
  constructor(factories: IMapTileFactory | readonly IMapTileFactory[], options: SquareWindowOptions) {
    const list: readonly unknown[] = Array.isArray(factories) ? factories : [factories];
    if (list.length === 0) throw new TypeError(`${NEW}: factories must hold one factory or more, got []`);
    for (const factory of list) {
      const given = (factory ?? {}) as Partial<IMapTileFactory>;
      const missing = CALLS.filter((call) => typeof given[call] !== 'function');
      if (missing.length > 0) {
        throw new TypeError(
          `${NEW}: a factory must be an IMapTileFactory such as FieldSquares or ObjectSquares, got ${describeValue(factory)} without ${missing.map((call) => `${call}()`).join(', ')}`,
        );
      }
    }
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object {tileSize, view}, got ${describeValue(options)}`);
    }
    const {tileSize, view} = options;
    assertPositiveFinite(tileSize, NEW, 'tileSize');
    assertPositiveFinite(view, NEW, 'view');
    this.map.tileWidth = this.map.tileHeight = tileSize;
    this.map.visibilitor = new RectangularVisibilityArea(view, view);
    this.#renderers = list.map((factory) => new Map2DTileRenderer(factory as IMapTileFactory));
    for (const renderer of this.#renderers) this.map.addTileRenderer(renderer);
  }

  /** Whether {@link dispose} has been called. */
  get isDisposed(): boolean {
    return this.#disposed;
  }

  /**
   * Moves the window to `(x, z)`, the place of a walker, a car or the camera: the squares that fell behind are given back at
   * once, the new ones handed in, to be planted and made by the budget of the factories. Call it once per frame, before the
   * `update()` of that budget. Once disposed it does nothing.
   *
   * @throws a `RangeError` for an `x` or a `z` that is not finite, with the window where it was, and for a `view` of more
   *   than 10 000 squares; what the factories throw as they take a square or give one back
   */
  follow(x: number, z: number): void {
    assertFinite(x, FOLLOW, 'x');
    assertFinite(z, FOLLOW, 'z');
    if (this.#disposed) return;
    this.map.centerX = x;
    this.map.centerY = z;
    this.map.update();
  }

  /**
   * Gives every square back to the factories, which stay the caller's to dispose, before or after. A second call does nothing.
   *
   * @throws what the factories throw as they take a square back, once all of them have every square; several as an
   *   `AggregateError`
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    const errors: unknown[] = [];
    for (const renderer of this.#renderers) {
      // one that throws goes on behind that square with the next call, so there are no more rounds than squares
      for (let round = 0; round <= MAX_SQUARES && renderer.tileFactory !== null; round++) {
        try {
          renderer.dispose();
        } catch (error) {
          errors.push(error);
        }
      }
    }
    this.map.dispose(); // its renderers are spent, so nothing throws here
    throwCollected(errors, 'SquareWindow#dispose(): more than one square threw as it was given back');
  }
}
