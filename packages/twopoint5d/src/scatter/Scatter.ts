import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {drawIndex, groveCell, groveSpecies} from './groves.js';
import {fractalNoise, hashUnit, SALT} from './hash.js';
import {candidateOf, type Candidate, placeOf, ScatterJob} from './ScatterJob.js';

const SUBJECT = 'new Scatter()';

export interface ScatterOptions {
  /**
   * A whole number: the same seed over the same ground answers the same places. Seeds equal modulo
   * 2^32 answer the same places: the hashes take the seed as a 32-bit integer.
   */
  seed: number;
  /**
   * The density over the ground. `scale` is the size of a feature of the noise and is required
   * unless `fn` is given; below `clearings` (0 to 1, default 0) there is none at all; `fn` gets the
   * density and answers the one that counts.
   */
  density?: {scale?: number; octaves?: number; clearings?: number; fn?: (x: number, z: number, density: number) => number};
  /** Groves of about `size` units, each of one species by weight; `mix` is the width of the mixed band at a border. */
  groves?: {size: number; mix?: number; species: Readonly<Record<string, number>>};
  /** The species drawn by weight at each place, where there are no groves. */
  species?: Readonly<Record<string, number>>;
  /** The least distance between two places where the density is highest and where it is lowest. */
  spacing: readonly [number, number];
  /** The size of a place, larger with the age of its grove where `byAge` is set. */
  scale?: {range: readonly [number, number]; byAge?: boolean};
  /** The `y` of a place; 0 without it. */
  heightAt?: (x: number, z: number) => number;
}

export interface ScatterPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  readonly species: string;
  readonly age: number;
}

export interface ScatterGrove {
  readonly species: string;
  /** 0 … 1: 1 in the middle of a grove, 0 at its border. */
  readonly age: number;
}

/** The validated options of a `Scatter`, in the shapes the hot loops of `ScatterJob` want; not part of the public API. */
export interface ScatterData {
  readonly seed: number;
  readonly spacingMin: number;
  readonly spacingMax: number;
  readonly noise?: {readonly scale: number; readonly octaves: number; readonly clearings: number};
  readonly densityFn?: (x: number, z: number, density: number) => number;
  /** Species names and their cumulative weights; the last cumulative is the total. */
  readonly species: {readonly names: readonly string[]; readonly cumulative: readonly number[]};
  readonly groves?: {
    readonly size: number;
    readonly mix: number;
    readonly names: readonly string[];
    readonly cumulative: readonly number[];
  };
  readonly scale: {readonly min: number; readonly max: number; readonly byAge: boolean};
  readonly heightAt?: (x: number, z: number) => number;
}

function weigh(weights: unknown, name: string): {names: string[]; cumulative: number[]} {
  if (!isRecord(weights)) throw new TypeError(`${SUBJECT}: ${name} must be an object of weights, got ${describeValue(weights)}`);
  const names: string[] = [];
  const cumulative: number[] = [];
  let total = 0;
  for (const [species, weight] of Object.entries(weights)) {
    total += assertPositiveFinite(weight, SUBJECT, `${name}[${describeValue(species)}]`);
    names.push(species);
    cumulative.push(total);
  }
  if (names.length === 0) throw new RangeError(`${SUBJECT}: ${name} needs at least one species`);
  return {names, cumulative};
}

function pair(value: unknown, name: string): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new TypeError(`${SUBJECT}: ${name} must be two numbers, got ${describeValue(value)}`);
  }
  const first = assertPositiveFinite(value[0], SUBJECT, `${name}[0]`);
  const second = assertPositiveFinite(value[1], SUBJECT, `${name}[1]`);
  if (first > second) {
    throw new RangeError(`${SUBJECT}: ${name}[0] must be a number not larger than ${name}[1], got ${first} and ${second}`);
  }
  return [first, second];
}

/**
 * Natural scattering: where things stand on the ground, answered from a value at each point and
 * never from a list of what was placed. Imports nothing of three.js and nothing of the DOM, so it
 * runs in a worker.
 */
export class Scatter {
  readonly #data: ScatterData;

  constructor(options: ScatterOptions) {
    if (!isRecord(options)) throw new TypeError(`${SUBJECT}: options must be an object, got ${describeValue(options)}`);
    const {density, groves, scale, heightAt} = options;
    const seed = assertWholeNumber(options.seed, SUBJECT, 'seed');
    const [spacingMin, spacingMax] = pair(options.spacing, 'spacing');

    let noise: {scale: number; octaves: number; clearings: number} | undefined;
    let densityFn: NonNullable<ScatterOptions['density']>['fn'];
    if (density !== undefined) {
      if (!isRecord(density)) throw new TypeError(`${SUBJECT}: density must be an object, got ${describeValue(density)}`);
      if (density.fn !== undefined && typeof density.fn !== 'function') {
        throw new TypeError(`${SUBJECT}: density.fn must be a function, got ${describeValue(density.fn)}`);
      }
      if (density.scale === undefined && density.fn === undefined) {
        throw new TypeError(`${SUBJECT}: density needs a scale or an fn`);
      }
      densityFn = density.fn;
      const clearings = density.clearings ?? 0;
      if (typeof clearings !== 'number' || !(clearings >= 0 && clearings <= 1)) {
        throw new RangeError(`${SUBJECT}: density.clearings must be a number from 0 to 1, got ${describeValue(clearings)}`);
      }
      const octaves = assertWholeNumber(density.octaves ?? 3, SUBJECT, 'density.octaves', 1);
      if (density.scale !== undefined) {
        noise = {scale: assertPositiveFinite(density.scale, SUBJECT, 'density.scale'), octaves, clearings};
      }
    }

    let groveData: {size: number; mix: number; names: string[]; cumulative: number[]} | undefined;
    if (groves !== undefined) {
      if (!isRecord(groves)) throw new TypeError(`${SUBJECT}: groves must be an object, got ${describeValue(groves)}`);
      const size = assertPositiveFinite(groves.size, SUBJECT, 'groves.size');
      const mix = assertFiniteAtLeast(groves.mix ?? 0, SUBJECT, 'groves.mix', 0);
      if (options.species !== undefined) {
        throw new TypeError(`${SUBJECT}: species stand in groves.species or in species, not in both`);
      }
      groveData = {size, mix, ...weigh(groves.species, 'groves.species')};
    }
    const species = groveData ?? (options.species === undefined ? undefined : weigh(options.species, 'species'));
    if (species === undefined) throw new TypeError(`${SUBJECT}: species needs groves.species or species, got neither`);

    let scaleMin = 1;
    let scaleMax = 1;
    if (scale !== undefined) {
      if (!isRecord(scale)) throw new TypeError(`${SUBJECT}: scale must be an object, got ${describeValue(scale)}`);
      [scaleMin, scaleMax] = pair(scale.range, 'scale.range');
      if (scale.byAge !== undefined && typeof scale.byAge !== 'boolean') {
        throw new TypeError(`${SUBJECT}: scale.byAge must be true or false, got ${describeValue(scale.byAge)}`);
      }
      if (scale.byAge && groveData === undefined) throw new TypeError(`${SUBJECT}: scale.byAge needs groves`);
    }
    if (heightAt !== undefined && typeof heightAt !== 'function') {
      throw new TypeError(`${SUBJECT}: heightAt must be a function, got ${describeValue(heightAt)}`);
    }

    this.#data = {
      seed,
      spacingMin,
      spacingMax,
      noise,
      densityFn,
      species: {names: species.names, cumulative: species.cumulative},
      groves: groveData,
      scale: {min: scaleMin, max: scaleMax, byAge: scale?.byAge === true},
      heightAt,
    };
  }

  /**
   * The density at a point, 0 … 1: the noise, 0 below `clearings` and rising from there, then
   * shaped by `density.fn` where there is one; 1 without `density`.
   */
  densityAt(x: number, z: number): number {
    const {noise, densityFn, seed} = this.#data;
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

  /**
   * The species of the grove at a point and its age, 0 … 1. Without groves the age is 0 and the
   * species is drawn by the hash of the unit square the point lies in, while a place draws by the
   * hash of its grid cell: without groves the answer does not predict the species of a place there.
   */
  groveAt(x: number, z: number): ScatterGrove {
    const {groves, species, seed} = this.#data;
    if (groves === undefined) {
      const unit = hashUnit(Math.floor(x), Math.floor(z), seed, SALT.pointSpecies);
      return {species: species.names[drawIndex(species.cumulative, unit)]!, age: 0};
    }
    const {cellX, cellZ, age} = groveCell(x, z, groves.size, seed);
    return {species: groveSpecies(groves, cellX, cellZ, seed), age};
  }

  /** The spacing at a point: `spacing[1]` at density 0, `spacing[0]` at density 1, linear. */
  spacingAt(x: number, z: number): number {
    const {spacingMin, spacingMax} = this.#data;
    return spacingMax + (spacingMin - spacingMax) * this.densityAt(x, z);
  }

  /**
   * The places in the rectangle, `x0 ≤ x < x1`, `z0 ≤ z < z1`, ordered by their grid cell: row by
   * row in z, along a row in x. Two rectangles side by side answer the places of their union.
   */
  placesWithin(x0: number, z0: number, x1: number, z1: number): ScatterPlace[] {
    const subject = 'Scatter#placesWithin()';
    assertFinite(x0, subject, 'x0');
    assertFinite(z0, subject, 'z0');
    assertFinite(x1, subject, 'x1');
    assertFinite(z1, subject, 'z1');
    if (x0 > x1) throw new RangeError(`${subject}: x0 must be a number not larger than x1, got ${x0} and ${x1}`);
    if (z0 > z1) throw new RangeError(`${subject}: z0 must be a number not larger than z1, got ${z0} and ${z1}`);
    const job = new ScatterJob(this, this.#data, x0, z0, x1, z1);
    job.step(Infinity);
    // the job is dropped here, so its list is the caller's
    return job.places as ScatterPlace[];
  }

  /**
   * A place within `radius` of (x, z) where the density lets one stand and `isFree(x, z, spacing)`
   * agrees, or undefined. Tries the candidates of the grid cells around the point, nearest first, a
   * tie by cell (z, then x), so the same call answers the same place. The place is built as
   * `placesWithin()` builds it; the thinning does not run — what stands already is for `isFree` to judge.
   */
  findPlace(
    x: number,
    z: number,
    radius: number,
    isFree: (x: number, z: number, spacing: number) => boolean,
  ): ScatterPlace | undefined {
    const subject = 'Scatter#findPlace()';
    assertFinite(x, subject, 'x');
    assertFinite(z, subject, 'z');
    assertPositiveFinite(radius, subject, 'radius');
    if (typeof isFree !== 'function') throw new TypeError(`${subject}: isFree must be a function, got ${describeValue(isFree)}`);
    const data = this.#data;
    const cell = data.spacingMin / Math.SQRT2;
    const tries: {ix: number; iz: number; d2: number; candidate: Candidate}[] = [];
    const scratch: Candidate = {x: 0, z: 0, spacing: 0, priority: 0};
    for (let iz = Math.floor((z - radius) / cell) - 1, izEnd = Math.floor((z + radius) / cell) + 1; iz <= izEnd; iz++) {
      for (let ix = Math.floor((x - radius) / cell) - 1, ixEnd = Math.floor((x + radius) / cell) + 1; ix <= ixEnd; ix++) {
        if (!candidateOf(this, data, ix, iz, scratch)) continue;
        const dx = scratch.x - x;
        const dz = scratch.z - z;
        const d2 = dx * dx + dz * dz;
        if (d2 <= radius * radius) tries.push({ix, iz, d2, candidate: {...scratch}});
      }
    }
    // the rows and cells were walked in cell order, so a stable sort keeps the tie-break
    tries.sort((a, b) => a.d2 - b.d2);
    for (const {ix, iz, candidate} of tries) {
      if (isFree(candidate.x, candidate.z, candidate.spacing)) return placeOf(data, candidate.x, candidate.z, ix, iz);
    }
    return undefined;
  }

  /** `placesWithin()` of the square `col`, `row` of a grid of `size`. */
  placesOfSquare(col: number, row: number, size: number): ScatterPlace[] {
    const job = this.#squareJob(col, row, size, 'Scatter#placesOfSquare()');
    job.step(Infinity);
    return job.places as ScatterPlace[];
  }

  /** The work of `placesOfSquare()` in steps under a deadline, answering the same places bit for bit. */
  squareJob(col: number, row: number, size: number): ScatterJob {
    return this.#squareJob(col, row, size, 'Scatter#squareJob()');
  }

  #squareJob(col: number, row: number, size: number, subject: string): ScatterJob {
    assertWholeNumber(col, subject, 'col');
    assertWholeNumber(row, subject, 'row');
    assertPositiveFinite(size, subject, 'size');
    return new ScatterJob(this, this.#data, col * size, row * size, (col + 1) * size, (row + 1) * size);
  }
}
