import type {Vector4} from 'three/webgpu';
import {CELL, EVEN, GROWTH} from './waterSheet.js';

/** The waves of the swell: the angle to the wind in radians, the length and the height of each, in metres. */
const WAVES = [
  [0.15, 17, 0.075],
  [-0.55, 10.5, 0.05],
  [0.8, 6.4, 0.028],
  [-1.2, 3.9, 0.014],
] as const;

export const WAVE_COUNT = WAVES.length;

/** How high the waves of a swell of 1 may add up, in metres. */
export const WAVE_REACH = WAVES.reduce((sum, [, , height]) => sum + height, 0);

/**
 * Where each wave has died down and up to where it is whole, as distances from the eye in metres: the cells of the sheet
 * grow with the distance, and a wave goes before they are a quarter of its length.
 */
export const FADES = WAVES.map(([, length]) => {
  const reachOf = (cell: number): number => EVEN + Math.max(0, cell - CELL) / GROWTH;
  return [reachOf(length / 4), Math.min(reachOf(length / 8), reachOf(length / 4) - 8)] as const;
});

/** a wave runs slower than one of its length does on deep water, so that it looks larger than it is */
const PACE = 0.55;

// what stays the same from frame to frame, in arrays of doubles: setWaves() runs in every frame and boxes none of them
const COS = Float64Array.from(WAVES, ([turn]) => Math.cos(turn));
const SIN = Float64Array.from(WAVES, ([turn]) => Math.sin(turn));
const NUMBER = Float64Array.from(WAVES, ([, length]) => (Math.PI * 2) / length);
const HEIGHT = Float64Array.from(WAVES, ([, , height]) => height);
const GONE = Float64Array.from(FADES, ([gone]) => gone);
const WHOLE = Float64Array.from(FADES, ([, whole]) => whole);

/**
 * Writes the waves as shader and CPU read them, each as `(kx, kz, phase, height)` in units of the scene: its surface is
 * `height · sin(kx · x + kz · z − phase)`. The phase is wrapped here, in doubles, so the waves stay smooth however long
 * a page runs.
 */
export function setWaves(
  waves: readonly Vector4[],
  windX: number,
  windZ: number,
  seconds: number,
  gain: number,
  metre: number,
): void {
  for (let i = 0; i < WAVES.length; i++) {
    const cos = COS[i]!;
    const sin = SIN[i]!;
    const k = NUMBER[i]!;
    // field by field: handed to a call V8 leaves un-inlined, the four fractions would be boxed in every frame
    const wave = waves[i]!;
    wave.x = ((windX * cos - windZ * sin) * k) / metre;
    wave.y = ((windX * sin + windZ * cos) * k) / metre;
    wave.z = (seconds * Math.sqrt(9.81 * k) * PACE) % (Math.PI * 2);
    wave.w = HEIGHT[i]! * gain * metre;
  }
}

/** How far the waves of {@link setWaves} lift the surface at a place, `metres` from the eye: the CPU twin of the shader. */
export function heightOfWaves(waves: readonly Vector4[], x: number, z: number, metres: number): number {
  let sum = 0;
  for (let i = 0; i < waves.length; i++) {
    const wave = waves[i]!;
    const t = Math.min(1, Math.max(0, (metres - GONE[i]!) / (WHOLE[i]! - GONE[i]!)));
    sum += t * t * (3 - 2 * t) * wave.w * Math.sin(wave.x * x + wave.y * z - wave.z);
  }
  return sum;
}
