import {DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType} from 'three/webgpu';
import {fbm, threads} from './noise';

/** the texels along a side of a tiling map */
const NOISE_TEXELS = 256;

const byte = (share: number): number => Math.round(Math.min(1, Math.max(0, share)) * 255);
const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** Four tiling noises: broad, broad and shifted, fine, a stretched one for brush strokes. */
export function tilingNoise(): DataTexture {
  const n = NOISE_TEXELS;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = j / n;
      const k = (j * n + i) * 4;
      // value noise keeps to the middle of its range; the stretch uses the whole byte
      const wide = (x: number) => byte((x - 0.5) * 1.6 + 0.5);
      data[k] = wide(fbm(u * 4, v * 4, 4, 301, 4));
      data[k + 1] = wide(fbm(u * 6, v * 6, 4, 407, 6));
      data[k + 2] = wide(fbm(u * 24, v * 24, 3, 503, 24));
      data[k + 3] = wide(fbm(u * 5, v * 40, 2, 601, 5));
    }
  }
  return tiling(data);
}

/** The ripples of water: their slope along x and z, a net of threads, their height. */
export function tilingRipples(): DataTexture {
  const n = NOISE_TEXELS;
  const height = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = fbm((i / n) * 9, (j / n) * 9, 3, 709, 9);
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const slope = (a: number, b: number) => byte((height[a]! - height[b]!) * 9 + 0.5);
      const row = j * n;
      const k = (row + i) * 4;
      data[k] = slope(row + wrap(i + 1, n), row + wrap(i - 1, n));
      data[k + 1] = slope(wrap(j + 1, n) * n + i, wrap(j - 1, n) * n + i);
      data[k + 2] = byte(threads((i / n) * 9, (j / n) * 9, 83, 9));
      data[k + 3] = byte(height[row + i]!);
    }
  }
  return tiling(data);
}

/** A map that repeats without a seam. */
function tiling(data: Uint8Array): DataTexture {
  const map = new DataTexture(data as Uint8Array<ArrayBuffer>, NOISE_TEXELS, NOISE_TEXELS, RGBAFormat, UnsignedByteType);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
