import {describe, expect, test} from 'vitest';
import {capacityOf} from './capacityOf.js';

describe('capacityOf', () => {
  test('a rate: the particles born within the longest life, and one more', () => {
    expect(capacityOf({rate: 12, life: [1.2, 1.8], size: 1})).toBe(23);
  });

  test('puffs: a puff for every interval that fits into the longest life, and the one of the start', () => {
    expect(capacityOf({puffs: {count: 6, every: [3.5, 4.5]}, life: [1.2, 1.8], size: 1})).toBe(6);
    expect(capacityOf({puffs: {count: 2, every: [0.5, 1]}, life: 1.2, size: 1})).toBe(6);
  });

  test('a burst: its count', () => {
    expect(capacityOf({burst: {count: 40, seconds: 0.4}, life: 1, size: 1})).toBe(40);
  });

  test('a splash: the droplets of every particle born within the longest life and the longest life of a droplet', () => {
    const splash = {drop: 1, count: 3, size: 0.1, life: 0.5, speed: 1};
    expect(capacityOf({rate: 2, life: 2, size: 1, gravity: -1, splash})).toBe(5 + 3 * 6);
    expect(capacityOf({burst: {count: 4}, life: 2, size: 1, gravity: -1, splash})).toBe(4 + 3 * 4);
  });

  test('refuses a def it cannot take, under its own name', () => {
    expect(() => capacityOf({} as never)).toThrow(/^capacityOf: a def must name one of rate, puffs, burst/);
  });
});
