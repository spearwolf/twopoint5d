import {beforeAll, describe, expect, it} from 'vitest';
import {COVER} from './Comber';
import {Lawn} from './Lawn';
import {BURNT, doorstep, STOPS} from './plan';

describe('Lawn', () => {
  let lawn: Lawn;
  beforeAll(() => {
    lawn = new Lawn();
  });

  it('stands high in the gardens, and nowhere in a house, on its steps and where it burned', () => {
    let sum = 0;
    for (let i = 0; i < 60; i++) sum += lawn.growthAt(-40 + (i % 6), -60 - i * 0.7);
    expect(sum / 60).toBeGreaterThan(0.6);
    expect(lawn.growthAt(STOPS[0]!.x, STOPS[0]!.z)).toBe(0);
    for (const spot of BURNT) expect(lawn.growthAt(spot.x, spot.z)).toBe(0);
    for (const stop of STOPS) {
      const {x, z} = doorstep(stop, 6.4);
      expect(lawn.growthAt(x, z)).toBeLessThan(COVER);
    }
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
    expect(lawn.growthAt(x, z)).toBe(before);
  });

  it('answers beyond its rim as at its rim, and mows nothing there', () => {
    expect(lawn.growthAt(9000, -72)).toBe(lawn.growthAt(127.9, -72));
    expect(lawn.mow(9000, 9000, 2)).toBe(0);
  });
});
