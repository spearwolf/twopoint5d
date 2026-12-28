import {describe, expect, it} from 'vitest';
import {AGES, eyeBetween, levelBetween, waterBetween} from './ages';

const [neon, dead, solar] = AGES;

describe('waterBetween', () => {
  it('is the water of the one age at 0 and of the other at 1', () => {
    for (const [t, age] of [
      [0, dead],
      [1, solar],
    ] as const) {
      const look = waterBetween(dead, solar, t);
      expect(look.swell).toBeCloseTo(age.water.swell);
      expect(look.foam).toBeCloseTo(age.water.foam);
      look.absorption.forEach((rate, i) => expect(rate).toBeCloseTo(age.water.absorption[i]!));
    }
  });

  it('clears the sludge from the first step on, by factors rather than by differences', () => {
    const half = waterBetween(dead, solar, 0.5).absorption[2];
    const evenly = (dead.water.absorption[2] + solar.water.absorption[2]) / 2;
    expect(half).toBeLessThan(evenly / 4);
    expect(half).toBeCloseTo(Math.sqrt(dead.water.absorption[2] * solar.water.absorption[2]));
  });

  it('leaves the ages as they are', () => {
    const before = JSON.stringify(AGES);
    waterBetween(neon, solar, 0.3);
    expect(JSON.stringify(AGES)).toBe(before);
  });
});

describe('the levels', () => {
  it('fall from the flood to the dead water and rise again to the lagoon', () => {
    expect(levelBetween(neon, dead, 0)).toBe(neon.level);
    expect(levelBetween(neon, dead, 1)).toBeCloseTo(dead.level);
    expect(dead.level).toBeLessThan(solar.level);
    expect(solar.level).toBeLessThan(neon.level);
  });

  it('has the camera higher over the water one looks into than over the one that mirrors', () => {
    expect(eyeBetween(neon, solar, 1)).toBeGreaterThan(eyeBetween(neon, solar, 0));
  });
});
