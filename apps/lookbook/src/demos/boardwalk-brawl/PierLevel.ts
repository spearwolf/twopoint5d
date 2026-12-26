import type {IMap2DTileDataProvider} from '@spearwolf/twopoint5d';
import {type JsonCheck, JsonCheckError} from '../utils/checkJson';

export interface PierColumn {
  /** how high the deck stands */
  readonly height: number;
  /** the missing planks: from and to, in units of depth */
  readonly holes: readonly (readonly [from: number, to: number])[];
}

/** `pier.json`, as `assets-src/boardwalk-brawl/pier.mjs` writes it. */
export interface PierData {
  /** the size of a tile and the width of a column */
  readonly tile: number;
  /** the depth of the deck, from its front edge to the railing */
  readonly depth: number;
  /** how far a point stands to the right per unit it lies deeper */
  readonly shear: number;
  /** the first row of `tiles` on the grid of the map, whose rows run down from y = 0 */
  readonly top: number;
  readonly cols: number;
  readonly rows: number;
  readonly columns: readonly PierColumn[];
  /** the tile ids, row by row; 0 is clear */
  readonly tiles: readonly number[];
}

export const checkPier: JsonCheck<PierData> = (value) => {
  const data = value as PierData | null;
  if (data == null || typeof data !== 'object') throw new JsonCheckError('the pier is no object');
  for (const key of ['tile', 'depth', 'shear', 'top', 'cols', 'rows'] as const) {
    if (!Number.isFinite(data[key])) throw new JsonCheckError(`${key} is no number`);
  }
  if (!Array.isArray(data.columns) || data.columns.length !== data.cols)
    throw new JsonCheckError('columns does not hold a column per col');
  if (!Array.isArray(data.tiles) || data.tiles.length !== data.cols * data.rows)
    throw new JsonCheckError('tiles does not hold cols × rows ids');
  return data;
};

/**
 * The pier, the one truth about it: the map draws the tile ids it answers, and the feet of everybody
 * ask it for the deck under them. Both come out of one plan (`assets-src/boardwalk-brawl/pier-plan.mjs`).
 *
 * A place on the deck is `along` the pier and `deep` into it, from the front edge to the railing. The
 * picture slants: a place lies `deep` higher and `deep * shear` further right than the front edge.
 */
export class PierLevel implements IMap2DTileDataProvider {
  readonly length: number;
  readonly depth: number;
  readonly tile: number;

  /** the lowest line of the picture */
  readonly bottom: number;

  readonly #data: PierData;

  constructor(data: PierData) {
    this.#data = data;
    this.tile = data.tile;
    this.depth = data.depth;
    this.length = data.cols * data.tile;
    this.bottom = -(data.top + data.rows) * data.tile;
  }

  getTileIdAt(col: number, row: number): number {
    const {cols, rows, top, tiles} = this.#data;
    const line = row - top;
    if (col < 0 || col >= cols || line < 0 || line >= rows) return 0;
    return tiles[line * cols + col] ?? 0;
  }

  getTileIdsWithin(
    left: number,
    top: number,
    width: number,
    height: number,
    target = new Uint32Array(width * height),
  ): Uint32Array {
    if (target.length < width * height) throw new RangeError('PierLevel#getTileIdsWithin(): the target is too short');
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) target[j * width + i] = this.getTileIdAt(left + i, top + j);
    }
    return target;
  }

  /** The height of the deck at a place, `undefined` over a hole. Beyond the ends the last column goes on. */
  deckAt(along: number, deep: number): number | undefined {
    const {columns, tile} = this.#data;
    const column = columns[Math.min(columns.length - 1, Math.max(0, Math.floor(along / tile)))];
    if (column == null) return undefined;
    for (const [from, to] of column.holes) {
      if (deep >= from && deep < to) return undefined;
    }
    return column.height;
  }

  /** Where a place of the deck lies in the picture. */
  xOf(along: number, deep: number): number {
    return along + deep * this.#data.shear;
  }

  alongOf(x: number, deep: number): number {
    return x - deep * this.#data.shear;
  }
}
