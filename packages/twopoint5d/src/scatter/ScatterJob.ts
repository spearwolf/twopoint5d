import {describeValue} from '../utils/describeValue.js';
import {drawIndex, groveCell, groveSpeciesIndex} from './groves.js';
import {fractalNoise, hashUnit, SALT} from './hash.js';
import type {Scatter, ScatterData, ScatterPlace, ScatterUnder} from './Scatter.js';

const NO_PLACES: readonly ScatterPlace[] = Object.freeze([]);
const NO_CELLS = new Float64Array(0);

/**
 * The density of a scatter at a point before any `under`: the noise, 0 below `clearings` and rising
 * from there, then shaped by `density.fn`; 1 without `density`. Not part of the public API.
 */
export function ownDensityOf(data: ScatterData, x: number, z: number): number {
  const {noise, densityFn, seed} = data;
  let density = 1;
  if (noise !== undefined) {
    const n = fractalNoise(x, z, noise.scale, noise.octaves, seed);
    density = noise.clearings > 0 ? (noise.clearings >= 1 ? 0 : Math.max(0, (n - noise.clearings) / (1 - noise.clearings))) : n;
  }
  if (densityFn === undefined) return density;
  const shaped = densityFn(x, z, density);
  if (typeof shaped !== 'number' || !(shaped >= 0 && shaped <= 1)) {
    throw new RangeError(`Scatter: density.fn must answer a number from 0 to 1, got ${describeValue(shaped)}`);
  }
  return shaped;
}

/** `density` shaded by `under`: `min(1, density · (1 − shade · the density of its scatter))`. Not part of the public API. */
export function shaded(density: number, under: ScatterUnder | undefined, x: number, z: number): number {
  return under === undefined ? density : Math.min(1, density * (1 - under.shade * under.scatter.densityAt(x, z)));
}

/**
 * The places of another scatter over a rectangle, their x and z sorted into square buckets at least
 * twice as wide as the farthest a layer reads them: whatever the rounding, a place within reach of a
 * point lies in the bucket of the point or in one of the eight around it. Not part of the public API.
 */
export interface NearPlaces {
  readonly x0: number;
  readonly z0: number;
  readonly size: number;
  readonly cols: number;
  readonly rows: number;
  /** The places of bucket `b` are `start[b]` to `start[b + 1] − 1` in `xs` and `zs`. */
  readonly start: Int32Array;
  readonly xs: Float64Array;
  readonly zs: Float64Array;
}

/**
 * The rectangle of another scatter's places that the candidates of the grid cells `ix0 … ix1 − 1`,
 * `iz0 … iz1 − 1` may read with a layer of `reach`: one cell more on each side, so that a candidate
 * whose point rounded onto the far edge of its cell still finds them all. Not part of the public API.
 */
export function nearRectangle(
  data: ScatterData,
  ix0: number,
  iz0: number,
  ix1: number,
  iz1: number,
  reach: number,
): [number, number, number, number] {
  const cell = data.spacingMin / Math.SQRT2;
  const margin = reach + cell;
  return [ix0 * cell - margin, iz0 * cell - margin, ix1 * cell + margin, iz1 * cell + margin];
}

/** Sorts `places`, all within the rectangle, into the buckets of `NearPlaces`. Not part of the public API. */
export function nearPlaces(
  places: readonly ScatterPlace[],
  [x0, z0, x1, z1]: readonly [number, number, number, number],
  reach: number,
): NearPlaces {
  const count = places.length;
  // about one place to a bucket, and one bucket without places, so that a near reach over a wide
  // rectangle makes no more buckets than places; the size changes no answer
  const size = Math.max(2 * reach, count === 0 ? Math.max(x1 - x0, z1 - z0) : Math.sqrt(((x1 - x0) * (z1 - z0)) / count));
  const cols = Math.floor((x1 - x0) / size) + 1;
  const rows = Math.floor((z1 - z0) / size) + 1;
  const start = new Int32Array(cols * rows + 1);
  const bucketOf = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const {x, z} = places[i]!;
    const col = Math.min(cols - 1, Math.max(0, Math.floor((x - x0) / size)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((z - z0) / size)));
    bucketOf[i] = row * cols + col;
    start[row * cols + col + 1]!++;
  }
  for (let b = 0; b < cols * rows; b++) start[b + 1]! += start[b]!;
  const fill = start.slice(0, cols * rows);
  const xs = new Float64Array(count);
  const zs = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const j = fill[bucketOf[i]!]!++;
    xs[j] = places[i]!.x;
    zs[j] = places[i]!.z;
  }
  return {x0, z0, size, cols, rows, start, xs, zs};
}

/**
 * Whether a place of `near` lies at a squared distance from `from2` to `to2` of (x, z), `from2` itself
 * in and `to2` in where `toIncluded`. Not part of the public API.
 */
export function placeInRing(near: NearPlaces, x: number, z: number, from2: number, to2: number, toIncluded: boolean): boolean {
  const {x0, z0, size, cols, rows, start, xs, zs} = near;
  const col = Math.floor((x - x0) / size);
  const row = Math.floor((z - z0) / size);
  for (let r = Math.max(0, row - 1), rowTo = Math.min(rows - 1, row + 1); r <= rowTo; r++) {
    for (let c = Math.max(0, col - 1), colTo = Math.min(cols - 1, col + 1); c <= colTo; c++) {
      for (let j = start[r * cols + c]!, end = start[r * cols + c + 1]!; j < end; j++) {
        const dx = xs[j]! - x;
        const dz = zs[j]! - z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= from2 && (d2 < to2 || (toIncluded && d2 === to2))) return true;
      }
    }
  }
  return false;
}

/** The index into `data.others` of the scatter a layer names. */
function otherIndex(data: ScatterData, scatter: Scatter): number {
  const {others} = data;
  let i = 0;
  while (others[i]!.scatter !== scatter) i++;
  return i;
}

/** The candidate of a grid cell that the density lets stand, with the density's spacing there. */
export interface Candidate {
  x: number;
  z: number;
  spacing: number;
  /** Against the thinning: of two candidates too close, the higher priority stands. */
  priority: number;
}

/**
 * Makes the candidate of grid cell `ix`, `iz` into `out` from the hashes of the cell, the density at
 * its point and, for the layers of its species, the places of the other scatters in `near` (one per
 * `data.others`), and answers whether it may stand. The stand test: the density with the species'
 * `under`, raised by its `around`, against the stand hash, then turned down by its `avoid`. The
 * spacing is that of `Scatter#spacingAt()`. The one place a candidate is made, so that `ScatterJob`
 * and `Scatter#findPlace()` try the same bits. Not part of the public API.
 */
export function candidateOf(
  scatter: Scatter,
  data: ScatterData,
  ix: number,
  iz: number,
  out: Candidate,
  near: readonly NearPlaces[],
): boolean {
  const {seed, spacingMin, spacingMax} = data;
  const cell = spacingMin / Math.SQRT2;
  const x = (ix + hashUnit(ix, iz, seed, SALT.candidateX)) * cell;
  const z = (iz + hashUnit(ix, iz, seed, SALT.candidateZ)) * cell;
  const {under, avoid, around} = data.sharedLayers ?? data.speciesLayers[speciesIndexOf(data, x, z, ix, iz)]!;
  // the density of the scatter, that of densityAt(), which sets the spacing
  let level: number;
  // the density the stand hash is held against
  let density: number;
  if (under === data.under) {
    level = density = scatter.densityAt(x, z);
  } else {
    // a species' own under replaces the scatter's for the stand test
    const own = ownDensityOf(data, x, z);
    level = shaded(own, data.under, x, z);
    density = shaded(own, under, x, z);
  }
  if (around !== undefined && density < 1) {
    const {from, to} = around;
    if (placeInRing(near[otherIndex(data, around.scatter)]!, x, z, from * from, to * to, true)) {
      density = Math.min(1, density + around.weight);
    }
  }
  if (!(hashUnit(ix, iz, seed, SALT.stand) < density)) return false;
  if (avoid !== undefined) {
    const {radius} = avoid;
    if (placeInRing(near[otherIndex(data, avoid.scatter)]!, x, z, 0, radius * radius, false)) return false;
  }
  out.x = x;
  out.z = z;
  // the expression of Scatter#spacingAt(), so that both answer the same bits
  out.spacing = spacingMax + (spacingMin - spacingMax) * level;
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
 * A scatter whose layers read the places of other scatters (`avoid`, `around`) first works one inner
 * job per other scatter over the rectangle those layers reach, row by row under the same deadline,
 * and sorts its places into buckets. Phase 1 then makes the candidate of every cell of the rectangle
 * widened by `spacing[1]`; phase 2 thins the candidates inside the rectangle against those around
 * them (§2.2 and §2.4 of `natural-scatter.md`).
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
   * Per cell of the widened grid; `x` is NaN where the stand test turned the candidate down. Made by
   * the first step and let go once the job is done or a step threw: a queue of jobs holds no grid but
   * the one it works on.
   */
  #x = NO_CELLS;
  #z = NO_CELLS;
  #spacing = NO_CELLS;
  #priority = NO_CELLS;
  /** Per `data.others`: the inner job until it is done, then the buckets of its places. */
  #inner: (ScatterJob | undefined)[] = [];
  #near: NearPlaces[] = [];
  readonly #places: ScatterPlace[] = [];
  #started = false;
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
   * Works grid row by grid row — the rows of its inner jobs among them —, reading `performance.now()`
   * once after each, until a read is at or past `deadline`; answers true when done. Works at least one
   * row per call.
   */
  step(deadline: number): boolean {
    if (typeof deadline !== 'number' || Number.isNaN(deadline)) {
      throw new TypeError(`ScatterJob#step(): deadline must be a number, got ${describeValue(deadline)}`);
    }
    if (this.#threw) {
      throw new Error('ScatterJob#step(): the job threw in an earlier step and cannot go on — start a new squareJob()');
    }
    if (this.#done) return true;
    for (;;) {
      try {
        this.#workRow();
      } catch (error) {
        // the row is counted but not worked: going on would leave its cells at zero, phantom places
        this.#threw = true;
        this.#release();
        throw error;
      }
      const now = performance.now();
      if (this.#done) return true;
      if (now >= deadline) return false;
    }
  }

  /** One row: of the first inner job not yet done, else of phase 1 or 2. */
  #workRow(): void {
    if (!this.#started) this.#start();
    const pending = this.#near.length;
    if (pending < this.#inner.length) {
      const inner = this.#inner[pending]!;
      inner.#workRow();
      if (inner.#done) {
        const {reach} = this.#data.others[pending]!;
        this.#near.push(nearPlaces(inner.#places, [inner.#x0, inner.#z0, inner.#x1, inner.#z1], reach));
        this.#inner[pending] = undefined;
      }
      return;
    }
    const row = this.#rowsWorked++;
    if (row < this.#height) this.#standRow(row);
    else this.#thinRow(this.#thinRow0 + row - this.#height);
    if (this.#rowsWorked === this.#height + this.#thinRows) {
      this.#done = true;
      this.#release();
    }
  }

  #start(): void {
    this.#started = true;
    const cells = this.#width * this.#height;
    this.#x = new Float64Array(cells);
    this.#z = new Float64Array(cells);
    this.#spacing = new Float64Array(cells);
    this.#priority = new Float64Array(cells);
    const ix1 = this.#ix0 + this.#width;
    const iz1 = this.#iz0 + this.#height;
    this.#inner = this.#data.others.map(({scatter, data, reach}) => {
      const [x0, z0, x1, z1] = nearRectangle(this.#data, this.#ix0, this.#iz0, ix1, iz1, reach);
      return new ScatterJob(scatter, data, x0, z0, x1, z1);
    });
  }

  #release(): void {
    this.#x = this.#z = this.#spacing = this.#priority = NO_CELLS;
    this.#inner = [];
    this.#near = [];
  }

  #standRow(row: number): void {
    const candidate: Candidate = {x: 0, z: 0, spacing: 0, priority: 0};
    const iz = this.#iz0 + row;
    let i = row * this.#width;
    for (let ix = this.#ix0, end = ix + this.#width; ix < end; ix++, i++) {
      if (candidateOf(this.#scatter, this.#data, ix, iz, candidate, this.#near)) {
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
