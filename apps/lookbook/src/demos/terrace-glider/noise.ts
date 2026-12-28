/** a random whole number for a cell, the same on every machine */
const mix = (i: number, j: number, seed: number): number => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};

/** A random number from 0 to 1 for a cell. */
export const cell = (i: number, j: number, seed: number): number => mix(i, j, seed) / 4294967296;

const SIDES = 32;
const COS = Float64Array.from({length: SIDES}, (_, i) => Math.cos((i / SIDES) * 2 * Math.PI));
const SIN = Float64Array.from({length: SIDES}, (_, i) => Math.sin((i / SIDES) * 2 * Math.PI));

/** The slope of the last {@link noise} asked, per cell: no object, since it is asked a million times. */
export const slope = {x: 0, z: 0};

/** Gradient noise, about -0.7 to 0.7, a cell a unit; leaves its slope in {@link slope}. */
export function noise(x: number, z: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const a = mix(i, j, seed) & (SIDES - 1);
  const b = mix(i + 1, j, seed) & (SIDES - 1);
  const c = mix(i, j + 1, seed) & (SIDES - 1);
  const d = mix(i + 1, j + 1, seed) & (SIDES - 1);
  const na = COS[a]! * u + SIN[a]! * v;
  const nb = COS[b]! * (u - 1) + SIN[b]! * v;
  const nc = COS[c]! * u + SIN[c]! * (v - 1);
  const nd = COS[d]! * (u - 1) + SIN[d]! * (v - 1);
  const s = u * u * u * (u * (u * 6 - 15) + 10);
  const t = v * v * v * (v * (v * 6 - 15) + 10);
  const ds = 30 * u * u * (u - 1) * (u - 1);
  const dt = 30 * v * v * (v - 1) * (v - 1);
  const low = na + s * (nb - na);
  const high = nc + s * (nd - nc);
  const lowX = COS[a]! + s * (COS[b]! - COS[a]!) + ds * (nb - na);
  const highX = COS[c]! + s * (COS[d]! - COS[c]!) + ds * (nd - nc);
  const lowZ = SIN[a]! + s * (SIN[b]! - SIN[a]!);
  const highZ = SIN[c]! + s * (SIN[d]! - SIN[c]!);
  slope.x = lowX + t * (highX - lowX);
  slope.z = lowZ + t * (highZ - lowZ) + dt * (high - low);
  return low + t * (high - low);
}

/** A crest line: 1 on it and falling to 0 on both sides, sharp on top. */
export const crest = (x: number, z: number, seed: number): number => {
  const n = 1 - Math.min(1, Math.abs(noise(x, z, seed)) * 2.2);
  return n * n;
};

/** 0 below `from`, 1 above `to`, smooth between. */
export const ramp = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
