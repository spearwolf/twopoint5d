import {describe, expect, it} from 'vitest';

import {fractalNoise, hash2, hashUnit} from './hash.js';

const HASH_ROWS: [number, number, number, number, number][] = [
  [0, 0, 0, 0, 2462723854],
  [1, 0, 0, 0, 3681429070],
  [0, 1, 0, 0, 2652692110],
  [-1, -1, 1, 2, 2132958472],
  [2147483647, -2147483648, 3, 4, 1497606827],
  [-2147483648, 2147483647, -5, 6, 67633516],
  [123456, -654321, 42, 7, 753372452],
  [5, 5, 4294967305, -2147483648, 675121065],
  [-17, 40, 0, 1, 2704600974],
];
const NOISE_ROWS: [number, number, number, number, number, number][] = [
  [0, 0, 10, 3, 0, 0.8210954243051154],
  [3.7, -12.2, 16, 3, 1, 0.7255317536458605],
  [-250.5, 99.9, 40, 3, 7, 0.20191786328468486],
  [1000, 1000, 50, 1, 11, 0.7264055022969842],
  [12.5, 12.5, 8, 4, 2, 0.6860014619793127],
  [-0.001, 0.001, 25, 3, 42, 0.9021211730151735],
];

describe('hash2', () => {
  it('answers fixed values for fixed inputs', () => {
    for (const [ix, iz, seed, salt, value] of HASH_ROWS) {
      expect(hash2(ix, iz, seed, salt), `${ix} ${iz} ${seed} ${salt}`).toBe(value);
    }
    expect(HASH_ROWS.length).toBeGreaterThanOrEqual(8);
  });
});

describe('hashUnit', () => {
  it('stays in [0, 1)', () => {
    let min = 1;
    let max = 0;
    let sum = 0;
    const n = 10_000;
    for (let i = 0; i < n; i++) {
      const u = hashUnit(i % 100, Math.floor(i / 100) - 50, 7, 3);
      min = Math.min(min, u);
      max = Math.max(max, u);
      sum += u;
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.02);
  });
});

describe('fractalNoise', () => {
  it('answers fixed values for fixed inputs', () => {
    for (const [x, z, scale, octaves, seed, value] of NOISE_ROWS) {
      expect(fractalNoise(x, z, scale, octaves, seed), `${x} ${z} ${scale} ${octaves} ${seed}`).toBe(value);
    }
    expect(NOISE_ROWS.length).toBe(6);
  });

  it('is smooth', () => {
    const scale = 40;
    for (let i = 0; i < 1000; i++) {
      const x = (i % 40) * 13.7 - 200;
      const z = Math.floor(i / 40) * 17.3 - 200;
      const d = Math.abs(fractalNoise(x, z, scale, 3, 5) - fractalNoise(x + 0.001 * scale, z, scale, 3, 5));
      expect(d).toBeLessThan(0.01);
    }
  });

  it('spans thickets and clearings', () => {
    const scale = 50;
    const n = 200;
    let low = 0;
    let high = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = fractalNoise((i / n) * 20 * scale, (j / n) * 20 * scale, scale, 3, 11);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        if (v < 0.25) low++;
        if (v > 0.75) high++;
      }
    }
    expect(low / (n * n)).toBeGreaterThanOrEqual(0.1);
    expect(high / (n * n)).toBeGreaterThanOrEqual(0.1);
  });

  it('another seed, another noise', () => {
    let differ = 0;
    for (let i = 0; i < 100; i++) {
      if (fractalNoise(i * 3.3, i * 1.7, 20, 3, 1) !== fractalNoise(i * 3.3, i * 1.7, 20, 3, 2)) differ++;
    }
    expect(differ).toBeGreaterThanOrEqual(90);
  });
});
