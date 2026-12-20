import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {drawIndex, groveCell, groveSpecies} from './groves.js';
import {hashUnit, SALT} from './hash.js';
import {
  type Candidate,
  candidateOf,
  type NearPlaces,
  nearPlaces,
  nearRectangle,
  ownDensityOf,
  placeOf,
  ScatterJob,
  shaded,
} from './ScatterJob.js';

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
  groves?: {size: number; mix?: number; species: Readonly<Record<string, number | ScatterSpecies>>};
  /** The species drawn by weight at each place, where there are no groves. */
  species?: Readonly<Record<string, number | ScatterSpecies>>;
  /** The least distance between two places where the density is highest and where it is lowest. */
  spacing: readonly [number, number];
  /** The size of a place, larger with the age of its grove where `byAge` is set. */
  scale?: {range: readonly [number, number]; byAge?: boolean};
  /** The `y` of a place; 0 without it. */
  heightAt?: (x: number, z: number) => number;
  /** The density of this scatter shaded by the density of another: its undergrowth. */
  under?: ScatterUnder;
  /** No place closer than `radius` to a place of another scatter. */
  avoid?: ScatterAvoid;
  /** `weight` more density where a place of another scatter lies from `from` to `to` away. */
  around?: ScatterAround;
}

/** The density of the scatter times `1 − shade ·` the density of `scatter`; a `shade` below 0 thickens. */
export interface ScatterUnder {
  scatter: Scatter;
  /** −1 … 1. */
  shade: number;
}

export interface ScatterAvoid {
  scatter: Scatter;
  /** Positive and finite. */
  radius: number;
}

export interface ScatterAround {
  scatter: Scatter;
  /** 0 or more. */
  from: number;
  /** Above `from`. */
  to: number;
  /** Positive and finite; added once, however many places lie in reach. */
  weight: number;
}

/** A species with its own layers: they replace the layers of the scatter of the same name for this species. */
export interface ScatterSpecies {
  weight: number;
  under?: ScatterUnder;
  avoid?: ScatterAvoid;
  around?: ScatterAround;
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

/** The layers that hold for a species, its own ones over those of the scatter; not part of the public API. */
export interface ScatterLayers {
  readonly under?: ScatterUnder;
  readonly avoid?: ScatterAvoid;
  readonly around?: ScatterAround;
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
  /** The `under` of the scatter itself: part of its density. */
  readonly under?: ScatterUnder;
  /** Per species index, beside `species.names`: the layers that hold for it. */
  readonly speciesLayers: readonly ScatterLayers[];
  /** The layers of every species where all have the same, so that a candidate need not draw its species first. */
  readonly sharedLayers?: ScatterLayers;
  /**
   * The distinct other scatters whose places an `avoid` or an `around` that holds for a species
   * reads, each with its validated data and the farthest any of those layers reads: `radius`, `to`.
   */
  readonly others: readonly {readonly scatter: Scatter; readonly data: ScatterData; readonly reach: number}[];
}

function layerScatter(value: unknown, name: string): Scatter {
  if (!(value instanceof Scatter))
    throw new TypeError(`${SUBJECT}: ${name}.scatter must be a Scatter, got ${describeValue(value)}`);
  return value;
}

/** What a layer, a species entry or the options may hold, each of it still unchecked. */
interface Unchecked {
  under?: unknown;
  avoid?: unknown;
  around?: unknown;
  scatter?: unknown;
  shade?: unknown;
  radius?: unknown;
  from?: unknown;
  to?: unknown;
  weight?: unknown;
}

function layerObject(value: unknown, name: string): Unchecked {
  if (!isRecord(value)) throw new TypeError(`${SUBJECT}: ${name} must be an object, got ${describeValue(value)}`);
  return value;
}

/** The layers `under`, `avoid` and `around` of `source`, named `<prefix>under` and so on in a refusal. */
function parseLayers(source: Unchecked, prefix: string): ScatterLayers {
  const layers: {under?: ScatterUnder; avoid?: ScatterAvoid; around?: ScatterAround} = {};
  if (source.under !== undefined) {
    const name = `${prefix}under`;
    const under = layerObject(source.under, name);
    const scatter = layerScatter(under.scatter, name);
    const shade = under.shade;
    if (typeof shade !== 'number' || !(shade >= -1 && shade <= 1)) {
      throw new RangeError(`${SUBJECT}: ${name}.shade must be a number from -1 to 1, got ${describeValue(shade)}`);
    }
    layers.under = {scatter, shade};
  }
  if (source.avoid !== undefined) {
    const name = `${prefix}avoid`;
    const avoid = layerObject(source.avoid, name);
    const scatter = layerScatter(avoid.scatter, name);
    layers.avoid = {scatter, radius: assertPositiveFinite(avoid.radius, SUBJECT, `${name}.radius`)};
  }
  if (source.around !== undefined) {
    const name = `${prefix}around`;
    const around = layerObject(source.around, name);
    const scatter = layerScatter(around.scatter, name);
    const from = assertFiniteAtLeast(around.from, SUBJECT, `${name}.from`, 0);
    const to = assertFinite(around.to, SUBJECT, `${name}.to`);
    if (!(to > from))
      throw new RangeError(`${SUBJECT}: ${name}.to must be a finite number above from, got ${to} and from ${from}`);
    layers.around = {scatter, from, to, weight: assertPositiveFinite(around.weight, SUBJECT, `${name}.weight`)};
  }
  return layers;
}

function weigh(
  weights: unknown,
  name: string,
  own: ScatterLayers,
): {names: string[]; cumulative: number[]; layers: ScatterLayers[]} {
  if (!isRecord(weights)) throw new TypeError(`${SUBJECT}: ${name} must be an object of weights, got ${describeValue(weights)}`);
  const names: string[] = [];
  const cumulative: number[] = [];
  const layers: ScatterLayers[] = [];
  let total = 0;
  for (const [species, entry] of Object.entries(weights)) {
    const entryName = `${name}[${describeValue(species)}]`;
    if (isRecord(entry)) {
      const object: Unchecked = entry;
      total += assertPositiveFinite(object.weight, SUBJECT, `${entryName}.weight`);
      const mine = parseLayers(object, `${entryName}.`);
      layers.push(
        mine.under || mine.avoid || mine.around
          ? {under: mine.under ?? own.under, avoid: mine.avoid ?? own.avoid, around: mine.around ?? own.around}
          : own,
      );
    } else {
      total += assertPositiveFinite(entry, SUBJECT, entryName);
      layers.push(own);
    }
    names.push(species);
    cumulative.push(total);
  }
  if (names.length === 0) throw new RangeError(`${SUBJECT}: ${name} needs at least one species`);
  return {names, cumulative, layers};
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
    const own = parseLayers(options, '');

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

    let groveData: {size: number; mix: number; names: string[]; cumulative: number[]; layers: ScatterLayers[]} | undefined;
    if (groves !== undefined) {
      if (!isRecord(groves)) throw new TypeError(`${SUBJECT}: groves must be an object, got ${describeValue(groves)}`);
      const size = assertPositiveFinite(groves.size, SUBJECT, 'groves.size');
      const mix = assertFiniteAtLeast(groves.mix ?? 0, SUBJECT, 'groves.mix', 0);
      if (options.species !== undefined) {
        throw new TypeError(`${SUBJECT}: species stand in groves.species or in species, not in both`);
      }
      groveData = {size, mix, ...weigh(groves.species, 'groves.species', own)};
    }
    const species = groveData ?? (options.species === undefined ? undefined : weigh(options.species, 'species', own));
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

    const reaches = new Map<Scatter, number>();
    for (const {avoid, around} of species.layers) {
      if (avoid !== undefined) reaches.set(avoid.scatter, Math.max(avoid.radius, reaches.get(avoid.scatter) ?? 0));
      if (around !== undefined) reaches.set(around.scatter, Math.max(around.to, reaches.get(around.scatter) ?? 0));
    }
    const [first] = species.layers;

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
      under: own.under,
      speciesLayers: species.layers,
      sharedLayers: species.layers.every((layers) => layers === first) ? first : undefined,
      others: [...reaches].map(([scatter, reach]) => ({scatter, data: scatter.#data, reach})),
    };
  }

  /**
   * The density at a point, 0 … 1: the noise, 0 below `clearings` and rising from there, then
   * shaped by `density.fn` where there is one; 1 without `density`; then shaded by `under`, where
   * there is one: `min(1, density · (1 − shade · the density of its scatter))`. `avoid`, `around`
   * and the layers of a species read places and species, not a point, and are not in it.
   */
  densityAt(x: number, z: number): number {
    const data = this.#data;
    return shaded(ownDensityOf(data, x, z), data.under, x, z);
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
   * A place within `radius` of (x, z) where the density and the layers let one stand and
   * `isFree(x, z, spacing)` agrees, or undefined. Tries the candidates of the grid cells around the
   * point, nearest first, a tie by cell (z, then x), so the same call answers the same place. The
   * place is built as `placesWithin()` builds it; the thinning does not run — what stands already is
   * for `isFree` to judge. The places an `avoid` or an `around` reads are asked of their scatter's
   * `placesWithin()`, once per call.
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
    const ixFrom = Math.floor((x - radius) / cell) - 1;
    const izFrom = Math.floor((z - radius) / cell) - 1;
    const ixEnd = Math.floor((x + radius) / cell) + 1;
    const izEnd = Math.floor((z + radius) / cell) + 1;
    const near: NearPlaces[] = data.others.map(({scatter, reach}) => {
      const rectangle = nearRectangle(data, ixFrom, izFrom, ixEnd + 1, izEnd + 1, reach);
      return nearPlaces(scatter.placesWithin(...rectangle), rectangle, reach);
    });
    for (let iz = izFrom; iz <= izEnd; iz++) {
      for (let ix = ixFrom; ix <= ixEnd; ix++) {
        if (!candidateOf(this, data, ix, iz, scratch, near)) continue;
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
