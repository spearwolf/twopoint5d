/** A hash of a lattice point, 0 to 1. */
const hash = (x: number, y: number, seed: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

const wrapped = (i: number, period: number): number => (period > 0 ? ((i % period) + period) % period : i);

/** Smooth value noise, 0 to 1, one cell per unit. With a `period` it repeats after that many cells. */
export const valueNoise = (x: number, y: number, seed = 1, period = 0): number => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  // the quintic fade: no crease in the slope, which a hillside would show in its light
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const x0 = wrapped(xi, period);
  const x1 = wrapped(xi + 1, period);
  const y0 = wrapped(yi, period);
  const y1 = wrapped(yi + 1, period);
  const top = hash(x0, y0, seed) * (1 - u) + hash(x1, y0, seed) * u;
  const bottom = hash(x0, y1, seed) * (1 - u) + hash(x1, y1, seed) * u;
  return top * (1 - v) + bottom * v;
};

/** Octaves of {@link valueNoise}, each twice as fine and half as strong, 0 to 1. */
export const fbm = (x: number, y: number, octaves: number, seed = 1, period = 0): number => {
  let sum = 0;
  let weight = 0;
  let amplitude = 1;
  for (let i = 0, scale = 1; i < octaves; i++, scale *= 2) {
    sum += amplitude * valueNoise(x * scale, y * scale, seed + i * 17, period * scale);
    weight += amplitude;
    amplitude *= 0.5;
  }
  return sum / weight;
};

/**
 * A net of threads, 1 on a thread to 0 in the middle of a mesh, one mesh per unit: the borders between the cells of
 * scattered points. It repeats after `period` meshes.
 */
export const threads = (x: number, y: number, seed: number, period: number): number => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let nearest = 9;
  let second = 9;
  for (let j = yi - 1; j <= yi + 1; j++) {
    for (let i = xi - 1; i <= xi + 1; i++) {
      const [u, v] = [wrapped(i, period), wrapped(j, period)];
      const away = Math.hypot(i + 0.1 + 0.8 * hash(u, v, seed) - x, j + 0.1 + 0.8 * hash(u, v, seed + 1) - y);
      if (away < nearest) [nearest, second] = [away, nearest];
      else if (away < second) second = away;
    }
  }
  return 1 - Math.min(1, second - nearest);
};

export const smoothstep = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
