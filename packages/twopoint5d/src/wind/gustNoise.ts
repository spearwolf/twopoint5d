import {fade, hashUnit, SALT} from '../scatter/hash.js';

/** Texels along each side of the noise: a power of two, so that the CPU wraps an index with a mask. */
export const GUST_TEXELS = 256;
/** The cells of the coarsest octave along each side; the noise repeats after as many. */
export const GUST_CELLS = 8;

const OCTAVES = 3;
// a value noise keeps to the middle of its range: the stretch uses the whole byte
const STRETCH = 1.6;

// the value noise of scatter/hash.ts on a lattice that repeats after `period` cells
function tilingNoise(x: number, z: number, period: number, octave: number, salt: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = fade(x - ix);
  const fz = fade(z - iz);
  const nextX = (ix + 1) % period;
  const nextZ = (iz + 1) % period;
  const a = hashUnit(ix, iz, octave, salt);
  const b = hashUnit(nextX, iz, octave, salt);
  const c = hashUnit(ix, nextZ, octave, salt);
  const d = hashUnit(nextX, nextZ, octave, salt);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function gustByte(i: number, j: number, salt: number): number {
  let sum = 0;
  let amplitudes = 0;
  let amplitude = 1;
  let period = GUST_CELLS;
  for (let octave = 0; octave < OCTAVES; octave++) {
    sum += amplitude * tilingNoise((i * period) / GUST_TEXELS, (j * period) / GUST_TEXELS, period, octave, salt);
    amplitudes += amplitude;
    amplitude /= 2;
    period *= 2;
  }
  const wide = (sum / amplitudes - 0.5) * STRETCH + 0.5;
  return Math.round(Math.min(1, Math.max(0, wide)) * 255);
}

let bytes: Uint8Array<ArrayBuffer> | undefined;

/**
 * The tiling noise every wind reads its gusts from, `GUST_TEXELS`² texels of two bytes, the fronts and
 * the ripples: worked out with the first wind of the page and shared by all, since none writes to it.
 */
export function gustNoise(): Uint8Array<ArrayBuffer> {
  if (bytes === undefined) {
    bytes = new Uint8Array(GUST_TEXELS * GUST_TEXELS * 2);
    for (let j = 0; j < GUST_TEXELS; j++) {
      for (let i = 0; i < GUST_TEXELS; i++) {
        const at = (j * GUST_TEXELS + i) * 2;
        bytes[at] = gustByte(i, j, SALT.gustFronts);
        bytes[at + 1] = gustByte(i, j, SALT.gustRipples);
      }
    }
  }
  return bytes;
}

/** One channel of `noise` at (u, v) in turns of the tile, between the texels as a repeating linear sampler reads it. */
export function sampleGustNoise(noise: Uint8Array, u: number, v: number, channel: 0 | 1): number {
  const x = u * GUST_TEXELS - 0.5;
  const y = v * GUST_TEXELS - 0.5;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const mask = GUST_TEXELS - 1;
  const left = ix & mask;
  const right = (ix + 1) & mask;
  const top = (iy & mask) * GUST_TEXELS;
  const bottom = ((iy + 1) & mask) * GUST_TEXELS;
  const a = noise[(top + left) * 2 + channel]!;
  const b = noise[(top + right) * 2 + channel]!;
  const c = noise[(bottom + left) * 2 + channel]!;
  const d = noise[(bottom + right) * 2 + channel]!;
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) / 255;
}
