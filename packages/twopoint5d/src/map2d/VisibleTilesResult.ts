// The result a visibilitor hands out — the `IMap2DVisibleTiles` of `CameraBasedVisibility` and of
// `RectangularVisibilityArea` — and the lists it carries, written again by every call. Which tile
// goes into which list is the visibilitor's to decide; this module writes the fields of the
// contract for each way a call ends: the last result handed back as it stands, a result with no
// tile to place, and a recomputation. This module is not in `public-api.ts`: only the two
// visibilitors reach it.

import type {Vector2, Vector3} from 'three/webgpu';
import {truncateArray} from '../utils/truncateArray.js';
import type {IMap2DTileCoords, IMap2DVisibleTiles} from './types.js';

/** @internal */
export class VisibleTilesResult {
  // The lists the result hands out, written again by the next call, as `IMap2DVisibleTiles` allows.
  // A visibilitor writes the lists here and never through the result: the cache path puts `tiles`
  // into the `reuseTiles` of the result.
  readonly tiles: IMap2DTileCoords[] = [];
  readonly reuseTiles: IMap2DTileCoords[] = [];
  readonly createTiles: IMap2DTileCoords[] = [];
  readonly removeTiles: IMap2DTileCoords[] = [];

  readonly #result: IMap2DVisibleTiles = {tiles: this.tiles};

  // whether a result stands; false before the first result and after `answerNone()`, the one way
  // it falls — an `undefined` a visibilitor hands back without it leaves the last result standing
  #stands = false;

  /**
   * Whether a result stands: one was written, and no `answerNone()` came after it. An `undefined`
   * a visibilitor answers without `answerNone()` leaves the last result standing.
   */
  get stands(): boolean {
    return this.#stands;
  }

  /**
   * Whether `previousTiles` is the `tiles` list of the result handed out last — the one list that
   * result stands for. `false` while no result stands.
   */
  isTilesOfLast(previousTiles: IMap2DTileCoords[]): boolean {
    return this.#stands && previousTiles === this.#result.tiles;
  }

  /**
   * Hands the result of the last call back as it stands, `serial` included: every tile reused,
   * none to create or to remove, no view to write again. `undefined` while no result stands.
   */
  serveFromCache(): IMap2DVisibleTiles | undefined {
    if (!this.#stands) return undefined;
    const result = this.#result;
    result.createTiles = undefined;
    result.reuseTiles = result.tiles;
    result.removeTiles = undefined;
    result.changed = false;
    return result;
  }

  /**
   * A call without an answer: no result stands afterwards. Answers `undefined`, for the
   * visibilitor to hand on.
   */
  answerNone(): undefined {
    this.#stands = false;
    return undefined;
  }

  /**
   * The result of a call with no tile to place, written after the visibilitor has put every tile
   * of `previousTiles` that goes out into `removeTiles` — `previousTiles` can be the `tiles` list,
   * which this empties together with `createTiles` and `reuseTiles`. The result lists no tile, has
   * none to create or to reuse and places no grid.
   */
  writeEmpty(changed: boolean, serial: number): IMap2DVisibleTiles {
    truncateArray(this.tiles);
    truncateArray(this.createTiles);
    truncateArray(this.reuseTiles);
    const result = this.#result;
    result.tiles = this.tiles;
    result.removeTiles = this.removeTiles;
    // nothing of the result before may stand: this way out has no tiles to place
    result.createTiles = undefined;
    result.reuseTiles = undefined;
    result.offset = undefined;
    result.translate = undefined;
    result.changed = changed;
    result.serial = serial;
    this.#stands = true;
    return result;
  }

  /**
   * The result of a recomputation, written after the visibilitor has filled the four lists;
   * `offset` and `translate` are the instances the visibilitor reuses.
   */
  writeComputed(offset: Vector2, translate: Vector3, changed: boolean, serial: number): IMap2DVisibleTiles {
    const result = this.#result;
    result.tiles = this.tiles;
    result.createTiles = this.createTiles;
    result.reuseTiles = this.reuseTiles;
    result.removeTiles = this.removeTiles;
    result.offset = offset;
    result.translate = translate;
    result.changed = changed;
    result.serial = serial;
    this.#stands = true;
    return result;
  }
}
