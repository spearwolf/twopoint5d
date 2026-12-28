// The plain as a function of its place: hills, the road over them and what people left standing along it. The land
// repeats after WORLD metres both ways, far beyond the haze, so a walk has no end and every wreck is placed once.
import {MathUtils} from 'three/webgpu';

/** the side of the land in metres, after which it comes again */
export const WORLD = 1400;
/** the metres between two pylons */
export const SPAN = 70;

const wrap = (at: number): number => MathUtils.euclideanModulo(at, WORLD);

/** The copy of `at` that lies nearest to `viewer`: where a thing stands that is there once in every world. */
export const nearest = (at: number, viewer: number): number => at + WORLD * Math.round((viewer - at) / WORLD);

/** A number from 0 to 1 for a corner of the noise. */
const hash = (i: number, j: number): number => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Smooth noise from 0 to 1, `cells` to a world, which comes again after the last. */
const noise = (x: number, z: number, cells: number): number => {
  const [u, v] = [(x / WORLD) * cells, (z / WORLD) * cells];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const corner = (di: number, dj: number): number =>
    hash(MathUtils.euclideanModulo(i + di, cells), MathUtils.euclideanModulo(j + dj, cells) + cells * 991);
  // the quintic fade: no crease in the slope, which a hillside would show in its light
  const [a, b] = [MathUtils.smootherstep(u - i, 0, 1), MathUtils.smootherstep(v - j, 0, 1)];
  return MathUtils.lerp(MathUtils.lerp(corner(0, 0), corner(1, 0), a), MathUtils.lerp(corner(0, 1), corner(1, 1), a), b);
};

/** Long swells, hills on them, and ground that is nowhere quite level: noise of so many cells to a world. */
const hills = (x: number, z: number): number => {
  const swell = 84 * Math.sin((x / WORLD) * Math.PI * 4);
  return 18 * noise(x, z + swell, 10) + 5 * noise(x, z, 25) + 0.7 * noise(x, z, 100);
};

/** Where the wires run: one bent line along x, over every ridge. */
export const lineZ = (x: number): number => 30 * Math.sin((x / WORLD) * Math.PI * 4 + 0.6);
/** The middle of the old road, which keeps beside the wires. */
export const roadZ = (x: number): number => lineZ(x) + 27 + 9 * Math.sin((x / WORLD) * Math.PI * 10);

/** The metres from the middle of the road, the nearest copy of it. */
export const fromRoad = (x: number, z: number): number => Math.abs(z - nearest(roadZ(x), z));

/** The height of the ground, for every foot, wheel and shadow. The road is cut level into the hills. */
export function heightAt(x: number, z: number): number {
  const off = fromRoad(x, z);
  if (off > 16) return hills(x, z);
  const bank = MathUtils.smoothstep(off, 3.6, 16);
  return hills(x, roadZ(x)) * (1 - bank) + hills(x, z) * bank;
}

export type Kind =
  'pylon' | 'tower' | 'billboard' | 'windpump' | 'fence' | 'car' | 'tree_a' | 'tree_b' | 'tree_c' | 'rock_a' | 'rock_b';

export interface Place {
  readonly kind: Kind;
  readonly x: number;
  readonly z: number;
  /** the turn about the up axis, in radians */
  readonly yaw: number;
  readonly scale: number;
  /** how far its top leans along x and z, for each metre of its height */
  readonly lean: readonly [number, number];
  /** a row of so many pieces along x, each turned a little against the one before */
  readonly run?: {readonly pieces: number; readonly bend: number};
}

/** The metres around the middle of a thing nobody walks through; what is left out has room between its legs. */
export const GIRTH: Partial<Record<Kind, number>> = {car: 1.5, tree_a: 0.7, tree_b: 0.6, tree_c: 0.4, rock_a: 1.1, rock_b: 0.7};

/** A row of numbers from 0 to 1, the same in every visit. */
const dice = (seed: number) => {
  let state = seed;
  return (from = 0, to = 1): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return from + ((state >>> 8) / 0x1000000) * (to - from);
  };
};

/** Everything that stands on the land, each once. */
export function places(): Place[] {
  const roll = dice(4021);
  const all: Place[] = [];
  const put = (kind: Kind, x: number, z: number, yaw: number, scale = 1, lean: readonly [number, number] = [0, 0]): void => {
    all.push({kind, x: wrap(x), z: wrap(z), yaw, scale, lean});
  };
  for (let i = 0; i < WORLD / SPAN; i++) {
    const x = i * SPAN;
    // the arms reach across the line; every pylon gives way to another side
    put('pylon', x, lineZ(x), Math.PI / 2 + (i % 3 === 1 ? Math.PI : 0) + roll(-0.1, 0.1), 1, [
      roll(-0.13, 0.13),
      roll(-0.03, 0.03),
    ]);
  }
  for (const [x, side] of [
    [96, 34],
    [790, -46],
  ] as const) {
    put('tower', x, roadZ(x) + side, roll(0, 6));
  }
  for (const [x, side, yaw] of [
    [212, 15, 0.42],
    [520, 14, -0.5],
    [1010, 15, 0.3],
  ] as const) {
    // it speaks to whoever comes along the road
    put('billboard', x, roadZ(x) + side, Math.PI + yaw);
  }
  put('windpump', 330, roadZ(330) + 38, 0.5);
  put('windpump', 1190, roadZ(1190) - 70, 1.4);
  for (const [x, off, yaw] of [
    [52, 1.5, 0.5],
    [61, -2.4, 2.9],
    [150, 5.5, 0.2],
    [262, -1.2, 3.4],
    [271, 2.2, 0.1],
    [279, -2.6, 2.6],
    [452, 7.5, 1.2],
    [640, 0.6, 0.35],
    [905, -3.1, 3.0],
    [1085, 2.4, 0.4],
    [1096, -1.8, 2.7],
    [1300, 5, 1.9],
  ] as const) {
    put('car', x, roadZ(x) + off, yaw);
  }
  // fences in runs, up and down over the hills across the road
  for (const [x, side, pieces, bend] of [
    [128, 19, 9, 0.05],
    [128, -40, 6, -0.1],
    [420, 20, 11, -0.06],
    [700, -34, 9, 0.12],
    [980, 22, 9, 0.02],
    [1250, 20, 10, -0.05],
  ] as const) {
    const z = roadZ(x) + side;
    all.push({
      kind: 'fence',
      x: wrap(x),
      z: wrap(z),
      yaw: -Math.sign(side) * (Math.PI / 2) - 0.35,
      scale: 1,
      lean: [0, 0],
      run: {pieces, bend},
    });
  }
  const free = (x: number, z: number, room: number): boolean =>
    all.every((other) => Math.hypot(nearest(other.x, x) - x, nearest(other.z, z) - z) > room);
  const strew = (count: number, room: number, near: number, kinds: readonly Kind[], sizes: readonly [number, number]): void => {
    for (let i = 0, tries = 0; i < count && tries < 4000; tries++) {
      const x = roll(0, WORLD);
      // most of it where one walks, the rest anywhere
      const z = roll() < 0.6 ? roadZ(x) + roll(-near, near) : roll(0, WORLD);
      if (fromRoad(x, z) < 7 || !free(wrap(x), wrap(z), room)) continue;
      put(kinds[i % kinds.length]!, x, z, roll(0, Math.PI * 2), roll(...sizes), [roll(-0.12, 0.12), roll(-0.12, 0.12)]);
      i++;
    }
  };
  strew(34, 13, 150, ['tree_a', 'tree_b', 'tree_a', 'tree_c', 'tree_b'], [0.75, 1.25]);
  strew(32, 5, 90, ['rock_a', 'rock_b'], [0.7, 1.9]);
  return all;
}
