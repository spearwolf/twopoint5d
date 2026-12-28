import {DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType} from 'three/webgpu';
import {hashUnit} from '../scatter/hash.js';

/** The two tiling textures every water reads. */
export interface WaterTextures {
  /** Four noises, 0 to 1: broad, broad and another, fine, stretched along u. */
  readonly noise: DataTexture;
  /** Ripples: their slope along u and v, 0.5 none; a net of threads, 1 on a thread; their height. */
  readonly ripples: DataTexture;
}

const NOISE_TEXELS = 256;
const RIPPLE_TEXELS = 512;
/** the meshes of the net along a side of the tile */
const MESHES = 9;

const byte = (x: number): number => Math.round(Math.min(1, Math.max(0, x)) * 255);
const wrap = (i: number, period: number): number => ((i % period) + period) % period;
const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Octaves of a value noise, 0 to 1 and one cell per unit, that repeat after `periodX` and `periodY` cells. */
function tilingNoise(x: number, y: number, periodX: number, periodY: number, octaves: number, seed: number): number {
  let sum = 0;
  let amplitudes = 0;
  for (let octave = 0, scale = 1, amplitude = 1; octave < octaves; octave++, scale *= 2, amplitude /= 2) {
    const ix = Math.floor(x * scale);
    const iy = Math.floor(y * scale);
    const fx = fade(x * scale - ix);
    const fy = fade(y * scale - iy);
    const [x0, x1] = [wrap(ix, periodX * scale), wrap(ix + 1, periodX * scale)];
    const [y0, y1] = [wrap(iy, periodY * scale), wrap(iy + 1, periodY * scale)];
    const top = hashUnit(x0, y0, seed, octave) * (1 - fx) + hashUnit(x1, y0, seed, octave) * fx;
    const bottom = hashUnit(x0, y1, seed, octave) * (1 - fx) + hashUnit(x1, y1, seed, octave) * fx;
    sum += amplitude * (top * (1 - fy) + bottom * fy);
    amplitudes += amplitude;
  }
  // value noise keeps to the middle of its range; the stretch uses the whole byte
  return (sum / amplitudes - 0.5) * 1.6 + 0.5;
}

/** 1 on the border between two cells of scattered points, 0 in the middle of one; it repeats after `MESHES` units. */
function threads(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let nearest = 9;
  let second = 9;
  for (let j = iy - 1; j <= iy + 1; j++) {
    for (let i = ix - 1; i <= ix + 1; i++) {
      const [u, v] = [wrap(i, MESHES), wrap(j, MESHES)];
      const dx = i + 0.1 + 0.8 * hashUnit(u, v, 83, 1) - x;
      const dy = j + 0.1 + 0.8 * hashUnit(u, v, 83, 2) - y;
      const away = Math.sqrt(dx * dx + dy * dy);
      if (away < nearest) {
        second = nearest;
        nearest = away;
      } else if (away < second) second = away;
    }
  }
  return 1 - Math.min(1, second - nearest);
}

/** A map that repeats without a seam. */
function tiling(name: string, data: Uint8Array<ArrayBuffer>, side: number): DataTexture {
  const map = new DataTexture(data, side, side, RGBAFormat, UnsignedByteType);
  map.name = name;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function noiseTexture(): DataTexture {
  const n = NOISE_TEXELS;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [u, v] = [i / n, j / n];
      const k = (j * n + i) * 4;
      data[k] = byte(tilingNoise(u * 4, v * 4, 4, 4, 4, 301));
      data[k + 1] = byte(tilingNoise(u * 6, v * 6, 6, 6, 4, 407));
      data[k + 2] = byte(tilingNoise(u * 24, v * 24, 24, 24, 3, 503));
      data[k + 3] = byte(tilingNoise(u * 5, v * 40, 5, 40, 2, 601));
    }
  }
  return tiling('Water noise', data, n);
}

/** Each ripple is a sine that goes a whole number of times into the tile, at an angle and a phase of its own. */
function rippleTexture(): DataTexture {
  const n = RIPPLE_TEXELS;
  // a whole wave in n steps: a sine of a tiling direction is a walk through this table
  const sine = Float32Array.from({length: n}, (_, i) => Math.sin((i / n) * Math.PI * 2));
  const height = new Float32Array(n * n);
  const slopeU = new Float32Array(n * n);
  const slopeV = new Float32Array(n * n);
  const RIPPLES = 56;
  let power = 0;
  let steepness = 0;
  for (let r = 0; r < RIPPLES; r++) {
    // the golden angle spreads the directions evenly, whatever their number
    const angle = r * 2.399963;
    const times = 3 + 23 * (r / RIPPLES) ** 1.5;
    const [cu, cv] = [Math.round(Math.cos(angle) * times), Math.round(Math.sin(angle) * times)];
    const amplitude = times ** -1.7;
    const phase = Math.floor(hashUnit(r, 0, 709, 0) * n);
    power += amplitude * amplitude;
    steepness += (amplitude * times) ** 2;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const at = (cu * i + cv * j + phase) & (n - 1);
        const slope = amplitude * sine[(at + n / 4) & (n - 1)]!;
        const k = j * n + i;
        height[k]! += amplitude * sine[at]!;
        slopeU[k]! += slope * cu;
        slopeV[k]! += slope * cv;
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  // a slope takes a byte at three of its standard deviations, a height likewise
  const slopeScale = 0.5 / (3 * Math.sqrt(steepness / 4));
  const heightScale = 0.5 / (3 * Math.sqrt(power / 2));
  for (let k = 0; k < n * n; k++) {
    data[k * 4] = byte(slopeU[k]! * slopeScale + 0.5);
    data[k * 4 + 1] = byte(slopeV[k]! * slopeScale + 0.5);
    data[k * 4 + 2] = byte(threads(((k % n) / n) * MESHES, (Math.floor(k / n) / n) * MESHES));
    data[k * 4 + 3] = byte(height[k]! * heightScale + 0.5);
  }
  return tiling('Water ripples', data, n);
}

let shared: WaterTextures | undefined;
let borrowers = 0;

/** The textures all waters share, made for the first of them. Each call is answered by one of {@link returnWaterTextures}. */
export function borrowWaterTextures(): WaterTextures {
  shared ??= {noise: noiseTexture(), ripples: rippleTexture()};
  borrowers++;
  return shared;
}

/** Gives the textures back; the last water to do so releases them. */
export function returnWaterTextures(): void {
  if (--borrowers > 0) return;
  shared?.noise.dispose();
  shared?.ripples.dispose();
  shared = undefined;
}
