import {GroundTracks} from '@spearwolf/twopoint5d';
import {max, mix, smoothstep} from 'three/tsl';
import type {N} from './atmosphere';

/** The horseshoe a hoof leaves in the soil, open at its heel. */
const horseshoe = (p: N): N => {
  const out = p.length();
  const shoe = smoothstep(1, 0.86, out).mul(max(smoothstep(0.42, 0.56, out), 0.45));
  return shoe.mul(mix(0.25, 1, smoothstep(-0.9, -0.45, p.y)));
};

/** What hooves and arrows do to the meadow; the grass, the flowers and the ground read it. */
export const createTracks = () =>
  new GroundTracks({
    size: 110,
    prints: {
      hoof: {life: 70, capacity: 640, radius: 0.17, push: 0.4, crush: 1, depth: 1, shape: horseshoe},
      // the grass between the prints stays bent for a while: the way she came
      wake: {life: 40, capacity: 384, radius: 0.52, push: 0.34, crush: 0.75},
      strike: {life: 9, capacity: 32, radius: 0.4, push: 0.6, crush: 0.25},
    },
  });

export type Tracks = ReturnType<typeof createTracks>;
