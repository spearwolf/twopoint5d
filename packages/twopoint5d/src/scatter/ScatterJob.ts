import {describeValue} from '../utils/describeValue.js';
import {drawIndex, groveCell, groveSpeciesIndex} from './groves.js';
import {hashUnit, SALT} from './hash.js';
import type {Scatter, ScatterData, ScatterPlace} from './Scatter.js';

const NO_PLACES: readonly ScatterPlace[] = Object.freeze([]);
const NO_CELLS = new Float64Array(0);

/** The candidate of a grid cell that the density lets stand, with the density's spacing there. */
export interface Candidate {
  x: number;
  z: number;
  spacing: number;
  /** Against the thinning: of two candidates too close, the higher priority stands. */
  priority: number;
}

/**
 * Makes the candidate of grid cell `ix`, `iz` into `out` from the hashes of the cell and the density
 * at its point alone, and answers whether the density lets it stand. The one place a candidate is
 * made, so that `ScatterJob` and `Scatter#findPlace()` try the same bits. Not part of the public API.
 */
export function candidateOf(scatter: Scatter, data: ScatterData, ix: number, iz: number, out: Candidate): boolean {
  const {seed, spacingMin, spacingMax} = data;
  const cell = spacingMin / Math.SQRT2;
  const x = (ix + hashUnit(ix, iz, seed, SALT.candidateX)) * cell;
  const z = (iz + hashUnit(ix, iz, seed, SALT.candidateZ)) * cell;
  const density = scatter.densityAt(x, z);
  if (!(hashUnit(ix, iz, seed, SALT.stand) < density)) return false;
  out.x = x;
  out.z = z;
  // the expression of Scatter#spacingAt(), so that both answer the same bits
  out.spacing = spacingMax + (spacingMin - spacingMax) * density;
  out.priority = hashUnit(ix, iz, seed, SALT.priority);
  return true;
}

/**
 * The index, into `data.species`, of the species a candidate of grid cell `ix`, `iz` at (x, z) has —
 * of its grove, within `mix` of a border perhaps of the grove across it. Read from the hashes of
 * the cell and the groves at the point alone, so it is known before the candidate is thinned. The
 * one place the species is drawn: `placeOf()` and the layers of a species both ask here. Not part of the public API.
 */
export function speciesIndexOf(data: ScatterData, x: number, z: number, ix: number, iz: number): number {
  const {seed, groves} = data;
  if (groves === undefined) return drawIndex(data.species.cumulative, hashUnit(ix, iz, seed, SALT.placeSpecies));
  const {cellX, cellZ, nextX, nextZ, border} = groveCell(x, z, groves.size, seed);
  const mixed = border < groves.mix && hashUnit(ix, iz, seed, SALT.mix) < 0.5 * (1 - border / groves.mix);
  return mixed ? groveSpeciesIndex(groves, nextX, nextZ, seed) : groveSpeciesIndex(groves, cellX, cellZ, seed);
}

/**
 * The place a candidate of grid cell `ix`, `iz` becomes at (x, z): its turn, its species, its age,
 * size and height. Read from the hashes of the cell and the fields at the point alone. Not part of
 * the public API.
 */
export function placeOf(data: ScatterData, x: number, z: number, ix: number, iz: number): ScatterPlace {
  const {seed, groves, scale} = data;
  const species = data.species.names[speciesIndexOf(data, x, z, ix, iz)]!;
  const age = groves === undefined ? 0 : groveCell(x, z, groves.size, seed).age;
  let y = 0;
  if (data.heightAt !== undefined) {
    y = data.heightAt(x, z);
    if (!Number.isFinite(y)) throw new RangeError(`Scatter: heightAt must answer a finite number, got ${describeValue(y)}`);
  }
  const unit = hashUnit(ix, iz, seed, SALT.scale);
  const t = scale.byAge ? 0.75 * age + 0.25 * unit : unit;
  return {
    x,
    y,
    z,
    yaw: hashUnit(ix, iz, seed, SALT.yaw) * 2 * Math.PI,
    scale: scale.min + (scale.max - scale.min) * t,
    species,
    age,
  };
}

/**
 * The places of a rectangle, worked grid row by grid row so that the work spreads over frames. Made
 * by `Scatter#squareJob()`; answers what `Scatter#placesOfSquare()` does, bit for bit.
 *
 * Phase 1 makes the candidate of every cell of the rectangle widened by `spacing[1]`; phase 2 thins
 * the candidates inside the rectangle against those around them (§2.2 of `natural-scatter.md`).
 */
export class ScatterJob {
  readonly #scatter: Scatter;
  readonly #data: ScatterData;
  readonly #x0: number;
  readonly #z0: number;
  readonly #x1: number;
  readonly #z1: number;
  /** How many cells away a candidate within `spacing[1]` may lie. */
  readonly #reach: number;
  /** The widened grid: its first cell and its size in cells. */
  readonly #ix0: number;
  readonly #iz0: number;
  readonly #width: number;
  readonly #height: number;
  /** The grid rows phase 2 works: those whose candidates may lie inside the rectangle. */
  readonly #thinRow0: number;
  readonly #thinRows: number;
  /**
   * Per cell of the widened grid; `x` is NaN where the density turned the candidate down. Made by the
   * first step and let go once the job is done or a step threw: a queue of jobs holds no grid but
   * the one it works on.
   */
  #x = NO_CELLS;
  #z = NO_CELLS;
  #spacing = NO_CELLS;
  #priority = NO_CELLS;
  readonly #places: ScatterPlace[] = [];
  #rowsWorked = 0;
  #done = false;
  #threw = false;

  /** @internal */
  constructor(scatter: Scatter, data: ScatterData, x0: number, z0: number, x1: number, z1: number) {
    this.#scatter = scatter;
    this.#data = data;
    this.#x0 = x0;
    this.#z0 = z0;
    this.#x1 = x1;
    this.#z1 = z1;
    const cell = data.spacingMin / Math.SQRT2;
    this.#reach = Math.ceil(data.spacingMax / cell);
    const empty = !(x0 < x1 && z0 < z1);
    this.#ix0 = Math.floor((x0 - data.spacingMax) / cell);
    this.#iz0 = Math.floor((z0 - data.spacingMax) / cell);
    this.#width = empty ? 0 : Math.floor((x1 + data.spacingMax) / cell) - this.#ix0 + 1;
    this.#height = empty ? 0 : Math.floor((z1 + data.spacingMax) / cell) - this.#iz0 + 1;
    // one row early: far from the origin, a candidate's z may round onto the top edge of its cell
    this.#thinRow0 = Math.floor(z0 / cell) - 1 - this.#iz0;
    this.#thinRows = empty ? 0 : Math.floor(z1 / cell) - Math.floor(z0 / cell) + 2;
    this.#done = empty;
  }

  /** The places once `step()` answered true; an empty array before. */
  get places(): readonly ScatterPlace[] {
    return this.#done ? this.#places : NO_PLACES;
  }

  get done(): boolean {
    return this.#done;
  }

  /**
   * Works grid row by grid row, reading `performance.now()` once after each, until a read is at or
   * past `deadline`; answers true when done. Works at least one row per call.
   */
  step(deadline: number): boolean {
    if (typeof deadline !== 'number' || Number.isNaN(deadline)) {
      throw new TypeError(`ScatterJob#step(): deadline must be a number, got ${describeValue(deadline)}`);
    }
    if (this.#threw) {
      throw new Error('ScatterJob#step(): the job threw in an earlier step and cannot go on — start a new squareJob()');
    }
    if (this.#done) return true;
    if (this.#rowsWorked === 0) {
      const cells = this.#width * this.#height;
      this.#x = new Float64Array(cells);
      this.#z = new Float64Array(cells);
      this.#spacing = new Float64Array(cells);
      this.#priority = new Float64Array(cells);
    }
    for (;;) {
      const row = this.#rowsWorked++;
      try {
        if (row < this.#height) this.#standRow(row);
        else this.#thinRow(this.#thinRow0 + row - this.#height);
      } catch (error) {
        // the row is counted but not worked: going on would leave its cells at zero, phantom places
        this.#threw = true;
        this.#releaseGrid();
        throw error;
      }
      const now = performance.now();
      if (this.#rowsWorked === this.#height + this.#thinRows) {
        this.#done = true;
        this.#releaseGrid();
        return true;
      }
      if (now >= deadline) return false;
    }
  }

  #releaseGrid(): void {
    this.#x = this.#z = this.#spacing = this.#priority = NO_CELLS;
  }

  #standRow(row: number): void {
    const candidate: Candidate = {x: 0, z: 0, spacing: 0, priority: 0};
    const iz = this.#iz0 + row;
    let i = row * this.#width;
    for (let ix = this.#ix0, end = ix + this.#width; ix < end; ix++, i++) {
      if (candidateOf(this.#scatter, this.#data, ix, iz, candidate)) {
        this.#x[i] = candidate.x;
        this.#z[i] = candidate.z;
        this.#spacing[i] = candidate.spacing;
        this.#priority[i] = candidate.priority;
      } else {
        this.#x[i] = Number.NaN;
      }
    }
  }

  #thinRow(row: number): void {
    const xs = this.#x;
    const zs = this.#z;
    const spacings = this.#spacing;
    const priorities = this.#priority;
    const width = this.#width;
    const reach = this.#reach;
    const rowFrom = Math.max(0, row - reach);
    const rowTo = Math.min(this.#height - 1, row + reach);
    for (let col = 0; col < width; col++) {
      const i = row * width + col;
      const x = xs[i]!;
      const z = zs[i]!;
      // NaN, a candidate turned down, fails both
      if (!(x >= this.#x0 && x < this.#x1 && z >= this.#z0 && z < this.#z1)) continue;
      const spacing = spacings[i]!;
      const priority = priorities[i]!;
      const colFrom = Math.max(0, col - reach);
      const colTo = Math.min(width - 1, col + reach);
      let stands = true;
      search: for (let r = rowFrom; r <= rowTo; r++) {
        for (let j = r * width + colFrom, end = r * width + colTo; j <= end; j++) {
          // only a candidate of higher priority beats this one; the cell index breaks a tie
          const other = priorities[j]!;
          if (other < priority || (other === priority && j >= i)) continue;
          const dx = xs[j]! - x;
          const dz = zs[j]! - z;
          const reachOf = Math.max(spacing, spacings[j]!);
          // NaN for a candidate turned down: never closer
          if (dx * dx + dz * dz < reachOf * reachOf) {
            stands = false;
            break search;
          }
        }
      }
      if (stands) this.#places.push(placeOf(this.#data, x, z, this.#ix0 + col, this.#iz0 + row));
    }
  }
}
