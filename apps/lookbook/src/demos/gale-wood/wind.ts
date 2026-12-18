/** the height of `fir_spire`, the tallest of the four trees, in metres (`## gale-wood` in `assets-src/README.md`) */
export const FIR_HEIGHT = 11.7;

/** the direction the wind blows on the ground, `(x, z)` */
export const WIND_DIRECTION = [0.8, 0.6] as const;

/**
 * The wind of the wood, one number of the page turned into what the waves of its sprite kinds are told.
 * Every field is written to the uniform of the same meaning of `wave()`:
 *
 * - `treeAmplitude` → `waveAmplitude` of the trees (`weight: 'height'`), in metres at the top of a tree
 * - `grassAmplitude` → `waveAmplitude` of the grass and the flowers
 * - `frequency` → `waveFrequency`, in waves per metre over the ground
 * - `speed` → `waveSpeed`, in waves per second
 * - `leafRate` — the flying leaves per second the page lets go of; it has no wave
 * - `leafSpeed` — the speed of a flying leaf along the wind, in metres per second
 */
export interface Wind {
  treeAmplitude: number;
  grassAmplitude: number;
  frequency: number;
  speed: number;
  leafRate: number;
  leafSpeed: number;
}

const BREEZE: Wind = {treeAmplitude: 0.2, grassAmplitude: 0.08, frequency: 0.05, speed: 0.15, leafRate: 0.15, leafSpeed: 0.5};

// a storm bends the top of a fir of FIR_HEIGHT by 1.4 m, under the 1.5 m a tree may give
const STORM: Wind = {treeAmplitude: 1.4, grassAmplitude: 0.5, frequency: 0.12, speed: 0.6, leafRate: 70, leafSpeed: 5};

/** The wind for a strength from 0 (a breeze) to 1 (a storm); beyond, it is clamped. Every field rises with it. */
export function windAt(strength: number): Wind {
  const t = Math.min(Math.max(strength, 0), 1);
  const lerp = (key: keyof Wind) => BREEZE[key] + (STORM[key] - BREEZE[key]) * t;
  return {
    treeAmplitude: lerp('treeAmplitude'),
    grassAmplitude: lerp('grassAmplitude'),
    frequency: lerp('frequency'),
    speed: lerp('speed'),
    // a breeze lets go of a handful, a storm of a snowfall of leaves: the rate rises with the square of the strength
    leafRate: BREEZE.leafRate + (STORM.leafRate - BREEZE.leafRate) * t * t,
    leafSpeed: lerp('leafSpeed'),
  };
}
