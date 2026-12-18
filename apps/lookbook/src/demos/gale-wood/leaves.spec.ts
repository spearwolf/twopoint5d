import {capacityOf} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';
import {FRAMES, leafDef} from './Leaves';
import {windAt} from './wind';

describe('leafDef', () => {
  it('lets go of more leaves, and faster, as the wind rises', () => {
    const breeze = leafDef(windAt(0), FRAMES[0]!);
    const storm = leafDef(windAt(1), FRAMES[0]!);
    expect(storm.rate).toBeGreaterThan(breeze.rate as number);
    const speed = (def: typeof breeze) => Math.hypot(def.velocity![0], def.velocity![2]);
    expect(speed(storm)).toBeGreaterThan(speed(breeze));
  });

  it('carries the speed of the wind along its one direction', () => {
    const [vx, , vz] = leafDef(windAt(1), FRAMES[0]!).velocity!;
    expect(vx / Math.hypot(vx, vz)).toBeCloseTo(0.8);
    expect(vz / Math.hypot(vx, vz)).toBeCloseTo(0.6);
  });

  it('holds in the capacity of the storm at every strength of the wind', () => {
    for (const frame of FRAMES) {
      const storm = capacityOf(leafDef(windAt(1), frame));
      for (let strength = 0; strength <= 1; strength += 0.05) {
        expect(capacityOf(leafDef(windAt(strength), frame))).toBeLessThanOrEqual(storm);
      }
    }
  });

  it('keeps hundreds of leaves in the air in a storm and a handful in a breeze', () => {
    // the leaves alive at a time: the rate of all frames times the mean life
    const alive = (strength: number) =>
      FRAMES.reduce((sum, frame) => {
        const def = leafDef(windAt(strength), frame);
        const [lo, hi] = def.life as readonly [number, number];
        return sum + (def.rate as number) * ((lo + hi) / 2);
      }, 0);
    expect(alive(1)).toBeGreaterThan(300);
    expect(alive(0)).toBeLessThan(15);
  });

  it('draws a blossom smaller than a leaf', () => {
    const size = (frame: string) => leafDef(windAt(0.5), frame).size as readonly [number, number];
    expect(size('leaf-10')[1]).toBeLessThan(size('leaf-0')[1]);
  });
});
