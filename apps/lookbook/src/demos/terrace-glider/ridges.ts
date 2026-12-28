import {SUN} from './daylight';
import type {Land} from './lands';
import {lerp} from './noise';

/** the places towards the sun a ridge is looked for at, in metres */
const LOOKS = [32, 70, 130, 220, 380, 620];
const UPHILL = SUN.y / Math.hypot(SUN.x, SUN.z);
const [SUN_X, SUN_Z] = [SUN.x / Math.hypot(SUN.x, SUN.z), SUN.z / Math.hypot(SUN.x, SUN.z)];

/** the shadows of the ridges are worked out at places this far apart, in metres, and mixed between them */
const GRID = 16;
/** how many of those places are remembered: neighbours ask for the same ones again and again */
const MEMORY = 1 << 14;

/**
 * Answers how far a ridge stands above the ray from a place to the sun, in metres, as a value from 0 to 1 with the edge
 * of the shadow at 0.5: kept as a distance, the edge stays sharp however few values there are.
 */
export function ridgesOf(land: Land): (x: number, z: number) => number {
  const known = new Float32Array(MEMORY);
  const [cols, rows] = [new Int32Array(MEMORY).fill(0x7fffffff), new Int32Array(MEMORY)];
  const above = (i: number, j: number): number => {
    const slot = ((i & 127) << 7) | (j & 127);
    if (cols[slot] === i && rows[slot] === j) return known[slot]!;
    const [x, z] = [i * GRID, j * GRID];
    const foot = land.bulk(x, z);
    let most = -40;
    for (const way of LOOKS) most = Math.max(most, land.bulk(x + SUN_X * way, z + SUN_Z * way) - foot - way * UPHILL);
    cols[slot] = i;
    rows[slot] = j;
    known[slot] = Math.min(1, 0.5 + most / 80);
    return known[slot]!;
  };
  return (x, z) => {
    const [u, v] = [x / GRID, z / GRID];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const near = lerp(above(i, j), above(i + 1, j), u - i);
    return lerp(near, lerp(above(i, j + 1), above(i + 1, j + 1), u - i), v - j);
  };
}
