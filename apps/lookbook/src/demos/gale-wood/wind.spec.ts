import {describe, expect, it} from 'vitest';
import {FIR_HEIGHT, type Wind, windAt} from './wind';

/** the weight of the wave stage `'height'`: the share of the full amplitude at a height above the foot */
const heightWeight = (height: number, waveHeight: number): number => Math.min(Math.max(height / waveHeight, 0), 1) ** 2;

describe('windAt', () => {
  it('is a calm breeze at 0 and a storm at 1, clamped beyond', () => {
    expect(windAt(-1)).toEqual(windAt(0));
    expect(windAt(2)).toEqual(windAt(1));
    expect(windAt(1).treeAmplitude).toBeGreaterThan(windAt(0).treeAmplitude * 4);
  });

  it('rises monotonically', () => {
    for (let step = 1; step <= 10; step++) {
      const before = windAt((step - 1) / 10);
      const after = windAt(step / 10);
      for (const key of Object.keys(before) as (keyof Wind)[]) expect(after[key]).toBeGreaterThanOrEqual(before[key]);
    }
  });

  it('never bends a fir more than 1.5 m at its top', () => {
    // the page sets waveHeight to the height of the fir, so its top carries the full weight
    expect(windAt(1).treeAmplitude * heightWeight(FIR_HEIGHT, FIR_HEIGHT)).toBeLessThanOrEqual(1.5);
  });
});
