import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import type {IMap2DTileDataProvider} from './types.js';

export type RepeatingTilesPatternType = number | number[] | number[][];
export type LimitToAxisType = 'horizontal' | 'vertical' | 'none';

// Lifts every integer index, a negative one too, into `[0, n)` — the pattern repeats from `(0, 0)`
// on in both directions.
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

// the largest value a cell of the Uint32Array of getTileIdsWithin() holds: an id above it, a fraction
// or a negative one would be answered as another id there than by getTileIdAt()
const MAX_TILE_ID = 0xffffffff;

const isLimitToAxis = (value: unknown): value is LimitToAxisType =>
  value === 'horizontal' || value === 'vertical' || value === 'none';

/**
 * The `RepeatingTilesProvider` repeats a 2D pattern of tile IDs endlessly.
 * If you want you can limit the repeat to only horizontal or only vertical.
 *
 * The tile IDs pattern always starts at (0,0)
 */
export class RepeatingTilesProvider implements IMap2DTileDataProvider {
  /**
   * The axis the pattern repeats along: `'horizontal'` repeats it along the x axis only (outside
   * its rows every id is `0`), `'vertical'` along the y axis only (outside its columns every id
   * is `0`), and `'none'` along both. Another value moves {@link contentSerial}. Any value but
   * these three throws a `TypeError` and leaves the axis as it was.
   */
  get limitToAxis(): LimitToAxisType {
    return this.#limitToAxis;
  }

  set limitToAxis(limitToAxis: LimitToAxisType) {
    if (!isLimitToAxis(limitToAxis)) {
      throw new TypeError(
        `RepeatingTilesProvider: limitToAxis ${describeValue(limitToAxis)} is none of 'horizontal', 'vertical', 'none'`,
      );
    }
    if (this.#limitToAxis === limitToAxis) return;
    this.#limitToAxis = limitToAxis;
    this.#contentSerial += 1;
  }

  #limitToAxis: LimitToAxisType = 'none';

  #contentSerial = 0;

  /**
   * Moves with every pattern {@link tileIds} takes — one of the same content too — and with every
   * other {@link limitToAxis}, see `IMap2DTileDataProvider#contentSerial`. A refused value moves
   * nothing. The value itself means nothing, only its change.
   */
  get contentSerial(): number {
    return this.#contentSerial;
  }

  // Every path of the constructor writes this through the `tileIds` setter. The `!` stays
  // because TypeScript does not count an assignment through a setter as a definite one.
  #tileIds!: readonly (readonly number[])[];

  // `#rows` and `#cols` are taken from the very array that is indexed below, in the `tileIds`
  // setter, which lets a pattern in only when every row of it has the length of the first one,
  // and keeps a frozen copy of it that nobody can shorten afterwards. Every index into `#tileIds`
  // therefore passes through `wrap()` or through a range check against them first, and cannot
  // point past the pattern.
  #rows = 0;
  #cols = 0;

  /**
   * The pattern this provider holds, frozen: rows and the array of rows alike. A new pattern is
   * assigned, not written into.
   */
  get tileIds(): readonly (readonly number[])[] {
    return this.#tileIds;
  }

  /**
   * Takes a copy of every row of the pattern, so that what the caller changes on its arrays
   * afterwards does not reach the provider. Every row has the length of the first one, and there
   * is at least one; a pattern that breaks either rule throws an `Error` and leaves the pattern
   * the provider had. A pattern that is no array, or that holds a row that is none, throws a
   * `TypeError` naming the row, and leaves the pattern the provider had as well. Every tile id is a
   * whole number from 0 to 4294967295, the range of a cell of the `Uint32Array`
   * {@link getTileIdsWithin} writes; a pattern with any other value throws a `RangeError`, naming
   * row, column and value, and leaves the pattern the provider had as well. Every pattern taken
   * moves {@link contentSerial}.
   */
  set tileIds(tileIds: readonly (readonly number[])[]) {
    // the whole pattern is checked before the first field is written: a refused pattern leaves
    // the provider with the one it had rather than half of a new one
    if (!Array.isArray(tileIds)) {
      throw new TypeError(
        `RepeatingTilesProvider: a tile id pattern is an array of rows of tile ids, got ${describeValue(tileIds)}`,
      );
    }
    const rows = tileIds.length;
    if (rows === 0) {
      throw new Error('RepeatingTilesProvider: a tile id pattern needs at least one row');
    }
    for (let row = 0; row < rows; row++) {
      if (!Array.isArray(tileIds[row])) {
        throw new TypeError(
          `RepeatingTilesProvider: every row of a tile id pattern is an array of tile ids, but row ${row} is ${describeValue(tileIds[row])}`,
        );
      }
    }
    const cols = tileIds[0]!.length;
    for (let row = 1; row < rows; row++) {
      if (tileIds[row]!.length !== cols) {
        throw new Error(
          `RepeatingTilesProvider: every row of a tile id pattern has the same length, but row ${row} has ${tileIds[row]!.length} instead of ${cols}`,
        );
      }
    }
    for (let row = 0; row < rows; row++) {
      const cells = tileIds[row]!;
      for (let col = 0; col < cols; col++) {
        const id = cells[col];
        if (!Number.isInteger(id) || id! < 0 || id! > MAX_TILE_ID) {
          throw new RangeError(
            `RepeatingTilesProvider: a tile id is a whole number from 0 to ${MAX_TILE_ID}, but row ${row}, column ${col} holds ${describeValue(id)}`,
          );
        }
      }
    }
    this.#tileIds = Object.freeze(tileIds.map((row) => Object.freeze(row.slice())));
    this.#rows = rows;
    this.#cols = cols;
    // a comparison with the pattern before is not worth its cost: a pattern of the same content has
    // the tiles built again, nothing worse
    this.#contentSerial += 1;
  }

  /**
   * @param tileIds - the pattern: a tile id, a row of tile ids or an array of such rows. No pattern
   *   and an empty array are a pattern without cells, which every lookup answers with `0`. The
   *   pattern goes through the checks of the {@link tileIds} setter; a value of any other kind
   *   throws a `TypeError`.
   * @param limitToAxis - see {@link limitToAxis}; any value but its three throws a `TypeError`.
   */
  constructor(tileIds?: RepeatingTilesPatternType, limitToAxis: LimitToAxisType = 'none') {
    if (tileIds == null || (Array.isArray(tileIds) && tileIds.length === 0)) {
      // no pattern is a pattern without cells, which every lookup answers with 0
      this.tileIds = [[]];
    } else if (typeof tileIds === 'number') {
      this.tileIds = [[tileIds]];
    } else if (Array.isArray(tileIds)) {
      // an array of rows when every element is one, and one row otherwise: the setter refuses a
      // row of another length and an element that is no tile id, naming row and column
      this.tileIds = (tileIds as unknown[]).every((row) => Array.isArray(row)) ? (tileIds as number[][]) : [tileIds as number[]];
    } else {
      throw new TypeError(
        `RepeatingTilesProvider: a tile id pattern is a tile id, a row of tile ids or an array of such rows, got ${describeValue(tileIds)}`,
      );
    }
    this.limitToAxis = limitToAxis;
  }

  /**
   * The tile id at `(col, row)` of the repeated pattern, `0` outside the axis it repeats along and
   * for a pattern without cells. `col` and `row` are whole numbers in _tile space_; anything else
   * throws a `RangeError`.
   */
  getTileIdAt(col: number, row: number): number {
    // before the guard below: an invalid coordinate is invalid whatever pattern stands there. A
    // tile coordinate is a whole number
    assertWholeNumber(col, 'RepeatingTilesProvider#getTileIdAt()', 'col');
    assertWholeNumber(row, 'RepeatingTilesProvider#getTileIdAt()', 'row');

    // the guard `getTileIdsWithin()` opens with: a pattern without cells has no id to answer
    // with, and the `% 0` in `wrap()` would turn the index into NaN
    if (this.#cols === 0 || this.#rows === 0) return 0;

    switch (this.#limitToAxis) {
      case 'vertical':
        if (col >= 0 && col < this.#cols) {
          return this.#tileIds[wrap(row, this.#rows)]![col]!;
        }
        break;
      case 'horizontal':
        if (row >= 0 && row < this.#rows) {
          return this.#tileIds[row]![wrap(col, this.#cols)]!;
        }
        break;
      case 'none':
      default:
        return this.#tileIds[wrap(row, this.#rows)]![wrap(col, this.#cols)]!;
    }
    return 0;
  }

  /**
   * Writes one row of `target`, the one that starts at `rowOffset`, `width` cells long: the
   * cells `from` up to (not including) `to` take the pattern row `patternRow`, the cell `x` the
   * pattern column `left + x` wrapped into the pattern; every other cell of the row is `0`.
   */
  #writeRow(
    target: Uint32Array,
    rowOffset: number,
    patternRow: number,
    left: number,
    width: number,
    from: number,
    to: number,
  ): void {
    const row = this.#tileIds[patternRow]!;
    target.fill(0, rowOffset, rowOffset + from);
    let col = wrap(left + from, this.#cols);
    for (let x = from; x < to; x++) {
      target[rowOffset + x] = row[col]!;
      if (++col === this.#cols) col = 0;
    }
    target.fill(0, rowOffset + to, rowOffset + width);
  }

  /**
   * The tile ids of the rectangle of `width` × `height` tiles whose upper left corner is
   * `(left, top)`, row by row: the id of the tile `(left + i, top + j)` is at index
   * `j * width + i`, the value that {@link getTileIdAt} gives for that tile.
   *
   * All four numbers are whole numbers in _tile space_, `width` and `height` 0 or more; anything
   * else throws a `RangeError` before a cell is written.
   *
   * @param target - takes the ids; its first `width * height` cells are overwritten, the cells
   *   behind them stay as they are. A shorter one throws a `RangeError`.
   * @returns `target`, or a new `Uint32Array` of `width * height` ids without one.
   */
  getTileIdsWithin(left: number, top: number, width: number, height: number, target?: Uint32Array): Uint32Array {
    // a tile coordinate and a count of tiles are whole numbers, and a count starts at 0
    assertWholeNumber(left, 'RepeatingTilesProvider#getTileIdsWithin()', 'left');
    assertWholeNumber(top, 'RepeatingTilesProvider#getTileIdsWithin()', 'top');
    assertWholeNumber(width, 'RepeatingTilesProvider#getTileIdsWithin()', 'width', 0);
    assertWholeNumber(height, 'RepeatingTilesProvider#getTileIdsWithin()', 'height', 0);

    if (target === undefined) {
      target = new Uint32Array(width * height);
    } else if (target.length < width * height) {
      throw new RangeError(
        `RepeatingTilesProvider#getTileIdsWithin(): a target for ${width}x${height} tile ids needs ${width * height} cells, got ${target.length}`,
      );
    }

    if (this.#cols === 0 || this.#rows === 0) {
      target.fill(0, 0, width * height);
      return target;
    }

    switch (this.#limitToAxis) {
      case 'vertical': {
        // the columns the rectangle shares with the pattern — left and right of them the
        // pattern does not repeat along this axis, and there is nothing but 0; a rectangle
        // beside the pattern has `from === to`, and every row of it is 0
        const from = Math.min(Math.max(-left, 0), width);
        const to = Math.max(Math.min(this.#cols - left, width), from);
        for (let y = 0; y < height; y++) {
          this.#writeRow(target, y * width, wrap(top + y, this.#rows), left, width, from, to);
        }
        break;
      }

      case 'horizontal':
        for (let y = 0; y < height; y++) {
          const patternRow = top + y;
          if (patternRow >= 0 && patternRow < this.#rows) {
            this.#writeRow(target, y * width, patternRow, left, width, 0, width);
          } else {
            target.fill(0, y * width, (y + 1) * width);
          }
        }
        break;

      case 'none':
      default:
        for (let y = 0; y < height; y++) {
          this.#writeRow(target, y * width, wrap(top + y, this.#rows), left, width, 0, width);
        }
        break;
    }

    return target;
  }
}
