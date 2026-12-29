import {PlantingBudget} from '@spearwolf/twopoint5d';
import {beforeEach, describe, expect, it} from 'vitest';
import {COVER} from './Comber';
import {Lawn} from './Lawn';
import {doorstep, houseAt, plotAt} from './plan';

describe('Lawn', () => {
  let lawn: Lawn;
  let budget: PlantingBudget;
  const go = (x: number, z: number) => {
    lawn.follow(x, z);
    while (!budget.settled) budget.update(0);
  };
  beforeEach(() => {
    budget = new PlantingBudget(1000);
    lawn = new Lawn(budget);
    go(0, 0);
    return () => lawn.dispose();
  });

  it('stands high in the gardens, and nowhere in a house, on its steps and where it burned', () => {
    let sum = 0;
    for (let i = 0; i < 60; i++) sum += lawn.growthAt(-38 + (i % 6), -60 - i * 0.7);
    expect(sum / 60).toBeGreaterThan(0.6);
    for (const row of [0, -2, 700]) {
      const house = houseAt(0, 1, row);
      expect(lawn.growthAt(house.x, house.z)).toBe(0);
      const {x, z} = doorstep(house, 6.4);
      expect(lawn.growthAt(x, z)).toBeLessThan(COVER);
    }
    const spot = plotAt(0, -1).burnt[0]!;
    expect(lawn.growthAt(spot.x, spot.z)).toBe(0);
  });

  it('answers the same in the picture as beyond it', () => {
    const places = Array.from({length: 200}, (_, i) => [600.125 + (i % 20) * 0.75, 800.125 + i * 0.25] as const);
    const before = places.map(([x, z]) => lawn.growthAt(x, z));
    go(600, 820);
    places.forEach(([x, z], i) => {
      expect(Math.abs(lawn.growthAt(x, z) - before[i]!)).toBeLessThan(0.003);
    });
  });

  it('is cut where the mower goes, as wide as it is, and grows back', () => {
    const [x, z] = [-38, -62];
    const before = lawn.growthAt(x, z);
    expect(before).toBeGreaterThan(0.5);
    expect(lawn.mow(x, z, 0.7)).toBeGreaterThan(5);
    expect(lawn.growthAt(x, z)).toBeLessThan(COVER);
    expect(lawn.growthAt(x + 0.4, z)).toBeLessThan(COVER);
    expect(lawn.growthAt(x + 1.3, z)).toBeGreaterThan(0.4);
    expect(lawn.mow(x, z, 0.7)).toBe(0);
    lawn.regrow();
    go(0, 0);
    expect(lawn.growthAt(x, z)).toBe(before);
  });

  it('remembers what was mown until one comes back, and nothing else', () => {
    // on a corner, so that four squares are cut
    const [x, z] = [-32, -64];
    lawn.mow(x, z, 0.7);
    go(5000, -9000);
    expect(lawn.kept).toBe(4);
    go(-5000, 300);
    expect(lawn.kept).toBe(4);
    go(0, 0);
    expect(lawn.kept).toBe(0);
    expect(lawn.growthAt(x, z)).toBeLessThan(COVER);
    go(5000, 0);
    expect(lawn.kept).toBe(4);
    lawn.regrow();
    go(0, 0);
    expect(lawn.growthAt(x, z)).toBeGreaterThan(0.4);
  });
});
