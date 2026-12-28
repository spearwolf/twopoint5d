// Integer hashes and a value noise on them: `Math.imul`, shifts and `>>> 0` only, so every engine
// answers the same bits. No `Math.sin`, no `Math.random()`. The floating point of `src/scatter/`
// keeps to + − × / and `Math.sqrt`, which IEEE 754 rounds exactly on every engine: `**`,
// `Math.hypot` and the transcendental functions ECMAScript leaves to the engine's approximation.

const TWO_POW_32 = 4294967296;

// a stretch about the middle: a sum of octaves crowds around 0.5, this spreads it over most of [0, 1]
const STRETCH = 2;

/** An unsigned 32-bit hash of two cell coordinates, a seed and a salt that tells the uses apart. */
export function hash2(ix: number, iz: number, seed: number, salt: number): number {
  let h =
    0x9e3779b9 ^
    Math.imul(ix | 0, 0x85ebca6b) ^
    Math.imul(iz | 0, 0xc2b2ae35) ^
    Math.imul(seed | 0, 0x27d4eb2f) ^
    Math.imul(salt | 0, 0x165667b1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** `hash2` mapped to [0, 1). */
export function hashUnit(ix: number, iz: number, seed: number, salt: number): number {
  return hash2(ix, iz, seed, salt) / TWO_POW_32;
}

/**
 * Folds one more whole number into a hash, answered as a signed 32-bit integer: a chain of it tells seed,
 * column and row apart, with a mixing step for each. `hash2()` mixes only after its factors are XORed, so
 * the cells (a, b) and (−a, −b) share a value wherever a and b are divisible by the same power of
 * two, right around the origin where most worlds start. It stays as it is, since the places of every `Scatter` come from it.
 */
function foldHash(hash: number, value: number): number {
  let h = Math.imul(hash ^ value, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}

/**
 * The numbers from 0 up to 1 of a square of the ground, one a call: the same ones in the same order for the
 * same three whole numbers, each taken modulo 2^32.
 */
export function randomOfSquare(seed: number, col: number, row: number): () => number {
  const start = foldHash(foldHash(foldHash(0x9e3779b9, seed), col), row);
  let drawn = 0;
  return () => (foldHash(start, drawn++) >>> 0) / TWO_POW_32;
}

/** The quintic fade of a value noise: 0 to 1 with a flat start and end. */
export const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function valueNoise(x: number, z: number, seed: number, salt: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);
  const a = hashUnit(ix, iz, seed, salt);
  const b = hashUnit(ix + 1, iz, seed, salt);
  const c = hashUnit(ix, iz + 1, seed, salt);
  const d = hashUnit(ix + 1, iz + 1, seed, salt);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Value noise of `octaves` octaves at (x, z) in units of `scale`, in [0, 1], smooth (quintic fade). */
export function fractalNoise(x: number, z: number, scale: number, octaves: number, seed: number): number {
  let sum = 0;
  let amplitudes = 0;
  let amplitude = 1;
  let frequency = 1 / scale;
  for (let octave = 0; octave < octaves; octave++) {
    sum += amplitude * valueNoise(x * frequency, z * frequency, seed, octave);
    amplitudes += amplitude;
    amplitude /= 2;
    frequency *= 2;
  }
  return Math.min(1, Math.max(0, (sum / amplitudes - 0.5) * STRETCH + 0.5));
}

/**
 * The salts that tell the uses of a hash apart, all in one place so that no two draws read the same
 * bits. The octaves of `fractalNoise` take the salts below 100 for themselves.
 */
export const SALT = {
  groveJitterX: 101,
  groveJitterZ: 102,
  groveSpecies: 103,
  /** The species drawn at a point where there are no groves. */
  pointSpecies: 104,
  /** The point of a candidate within its grid cell. */
  candidateX: 105,
  candidateZ: 106,
  /** The order of the thinning: of two candidates too close, the higher priority stands. */
  priority: 107,
  /** Against the density: a candidate stands where this is below it. */
  stand: 108,
  yaw: 109,
  scale: 110,
  /** Whether a place within `mix` of a border takes the species of the grove across it. */
  mix: 111,
  /** The species drawn at a place where there are no groves. */
  placeSpecies: 112,
  /** The two channels of the noise a wind reads its gusts from. */
  gustFronts: 113,
  gustRipples: 114,
  /** The look of a blade of a grass field: its tone, height, width and the way it turns. */
  bladeLook: 115,
} as const;
