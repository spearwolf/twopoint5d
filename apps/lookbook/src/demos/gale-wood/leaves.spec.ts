import {capacityOf, TextureAtlas, TextureCoords, windAt} from '@spearwolf/twopoint5d';
import {PerspectiveCamera, Scene, Texture, Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {FRAMES, Leaves, leafDef} from './Leaves';

const DIRECTION = [0.8, 0.6] as const;

describe('leafDef', () => {
  it('lets go of more leaves, and faster, as the wind rises', () => {
    const breeze = leafDef(windAt(0), FRAMES[0]!, DIRECTION);
    const storm = leafDef(windAt(1), FRAMES[0]!, DIRECTION);
    expect(storm.rate).toBeGreaterThan(breeze.rate as number);
    const speed = (def: typeof breeze) => Math.hypot(def.velocity![0], def.velocity![2]);
    expect(speed(storm)).toBeGreaterThan(speed(breeze));
  });

  it('carries the speed of the wind along its one direction', () => {
    const [vx, , vz] = leafDef(windAt(1), FRAMES[0]!, DIRECTION).velocity!;
    expect(vx / Math.hypot(vx, vz)).toBeCloseTo(0.8);
    expect(vz / Math.hypot(vx, vz)).toBeCloseTo(0.6);
  });

  it('holds in the capacity of the storm at every strength of the wind', () => {
    for (const frame of FRAMES) {
      const storm = capacityOf(leafDef(windAt(1), frame, DIRECTION));
      for (let strength = 0; strength <= 1; strength += 0.05) {
        expect(capacityOf(leafDef(windAt(strength), frame, DIRECTION))).toBeLessThanOrEqual(storm);
      }
    }
  });

  it('keeps hundreds of leaves in the air in a storm and a handful in a breeze', () => {
    // the leaves alive at a time: the rate of all frames times the mean life
    const alive = (strength: number) =>
      FRAMES.reduce((sum, frame) => {
        const def = leafDef(windAt(strength), frame, DIRECTION);
        const [lo, hi] = def.life as readonly [number, number];
        return sum + (def.rate as number) * ((lo + hi) / 2);
      }, 0);
    expect(alive(1)).toBeGreaterThan(300);
    expect(alive(0)).toBeLessThan(15);
  });

  it('draws a blossom smaller than a leaf', () => {
    const size = (frame: string) => leafDef(windAt(0.5), frame, DIRECTION).size as readonly [number, number];
    expect(size('leaf-10')[1]).toBeLessThan(size('leaf-0')[1]);
  });
});

describe('Leaves', () => {
  const atlas = new TextureAtlas<unknown>();
  const root = new TextureCoords(0, 0, 512, 512);
  for (const [i, frame] of FRAMES.entries()) atlas.add(frame, new TextureCoords(root, i * 16, 0, 16, 16));
  const wind = (strength: number) => windAt(strength);

  it('retires the set of an old wind, and never keeps more than the cap of sets', () => {
    const scene = new Scene();
    const leaves = new Leaves(scene, {atlas, texture: new Texture(), windDirection: DIRECTION});
    const camera = new PerspectiveCamera();
    const position = new Vector3();
    // a storm has leaves in the air after a second, so the set of it flies out when the wind drops
    for (let i = 0; i < 10; i++) leaves.update(position, wind(1), 0.1, camera);
    expect(leaves.sets).toBe(1);
    leaves.update(position, wind(0), 0.1, camera);
    expect(leaves.sets).toBe(2);
    // sweeping the slider: each step is a rebuild, and the oldest sets are let go of at once
    // every change of the wind retires a set that still flies
    let most = 0;
    for (const strength of [1, 0.5, 0.2, 1, 0.5, 0.2, 1, 0.5, 0.2]) {
      for (let i = 0; i < 20; i++) leaves.update(position, wind(strength), 0.1, camera);
      most = Math.max(most, leaves.sets);
      expect(leaves.sets).toBeLessThanOrEqual(3);
    }
    expect(most).toBe(3);
    leaves.dispose();
    expect(leaves.sets).toBe(0);
    expect(scene.children).toHaveLength(0);
  });
});
