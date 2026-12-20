import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {groveCell} from './groves.js';
import {fractalNoise, hashUnit, SALT} from './hash.js';

const SUBJECT = 'new Scatter()';

export interface ScatterOptions {
  /** A whole number: the same seed over the same ground answers the same places. */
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

/** What `ScatterJob` reads of a `Scatter` — the validated options, in the shapes the hot loops want. */
export interface ScatterData {
  readonly seed: number;
  readonly spacingMin: number;
  readonly spacingMax: number;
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

const dataOf = new WeakMap<Scatter, ScatterData>();

/** The validated options of a `Scatter`, for the module's own jobs; not part of the public API. */
export function scatterData(scatter: Scatter): ScatterData {
  const data = dataOf.get(scatter);
  if (data === undefined) throw new TypeError('scatterData(): not a Scatter');
  return data;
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

function drawIndex(cumulative: readonly number[], unit: number): number {
  const target = unit * cumulative[cumulative.length - 1]!;
  let index = 0;
  while (index < cumulative.length - 1 && cumulative[index]! <= target) index++;
  return index;
}

/**
 * Natural scattering: where things stand on the ground, answered from a value at each point and
 * never from a list of what was placed. Imports nothing of three.js and nothing of the DOM, so it
 * runs in a worker.
 */
export class Scatter {
  readonly #seed: number;
  readonly #spacingMin: number;
  readonly #spacingMax: number;
  readonly #noise?: {scale: number; octaves: number; clearings: number};
  readonly #densityFn?: (x: number, z: number, density: number) => number;
  readonly #groves?: {size: number; names: string[]; cumulative: number[]};
  readonly #species: {names: string[]; cumulative: number[]};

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
      if (density.scale !== undefined) {
        const clearings = density.clearings ?? 0;
        if (typeof clearings !== 'number' || !(clearings >= 0 && clearings <= 1)) {
          throw new RangeError(`${SUBJECT}: density.clearings must be a number from 0 to 1, got ${describeValue(clearings)}`);
        }
        noise = {
          scale: assertPositiveFinite(density.scale, SUBJECT, 'density.scale'),
          octaves: assertWholeNumber(density.octaves ?? 3, SUBJECT, 'density.octaves', 1),
          clearings,
        };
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
      if (scale.byAge && groveData === undefined) throw new TypeError(`${SUBJECT}: scale.byAge needs groves`);
    }
    if (heightAt !== undefined && typeof heightAt !== 'function') {
      throw new TypeError(`${SUBJECT}: heightAt must be a function, got ${describeValue(heightAt)}`);
    }

    this.#seed = seed;
    this.#spacingMin = spacingMin;
    this.#spacingMax = spacingMax;
    this.#noise = noise;
    this.#densityFn = densityFn;
    this.#groves = groveData;
    this.#species = {names: species.names, cumulative: species.cumulative};
    dataOf.set(this, {
      seed,
      spacingMin,
      spacingMax,
      species: this.#species,
      groves: groveData,
      scale: {min: scaleMin, max: scaleMax, byAge: scale?.byAge === true},
      heightAt,
    });
  }

  /**
   * The density at a point, 0 … 1: the noise, 0 below `clearings` and rising from there, then
   * shaped by `density.fn` where there is one; 1 without `density`.
   */
  densityAt(x: number, z: number): number {
    const noise = this.#noise;
    let density = 1;
    if (noise !== undefined) {
      const n = fractalNoise(x, z, noise.scale, noise.octaves, this.#seed);
      density = noise.clearings > 0 ? (noise.clearings >= 1 ? 0 : Math.max(0, (n - noise.clearings) / (1 - noise.clearings))) : n;
    }
    if (this.#densityFn === undefined) return density;
    const shaped = this.#densityFn(x, z, density);
    if (typeof shaped !== 'number' || !(shaped >= 0 && shaped <= 1)) {
      throw new RangeError(`Scatter: density.fn must answer a number from 0 to 1, got ${describeValue(shaped)}`);
    }
    return shaped;
  }

  /** The species of the grove at a point and its age, 0 … 1; without groves the age is 0 and the species is drawn by the point's hash. */
  groveAt(x: number, z: number): ScatterGrove {
    const groves = this.#groves;
    if (groves === undefined) {
      const unit = hashUnit(Math.floor(x), Math.floor(z), this.#seed, SALT.pointSpecies);
      return {species: this.#species.names[drawIndex(this.#species.cumulative, unit)]!, age: 0};
    }
    const {cellX, cellZ, age} = groveCell(x, z, groves.size, this.#seed);
    const unit = hashUnit(cellX, cellZ, this.#seed, SALT.groveSpecies);
    return {species: groves.names[drawIndex(groves.cumulative, unit)]!, age};
  }

  /** The spacing at a point: `spacing[1]` at density 0, `spacing[0]` at density 1, linear. */
  spacingAt(x: number, z: number): number {
    return this.#spacingMax + (this.#spacingMin - this.#spacingMax) * this.densityAt(x, z);
  }
}
