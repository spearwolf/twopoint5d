import {fbm, smoothstep, valueNoise} from './noise';

// The land has no end: every height and every blade follows from its place alone, so whatever the map hands in is
// worked out where it is, the same on every visit.

/** the surface of the lakes */
export const WATER_LEVEL = -7;
/** the bed of the lakes, under the water */
const LAKE_BED = WATER_LEVEL - 9;

/** where the ride starts, on the path */
export const START = {x: 3, z: -14} as const;

/** the lake north of the start, with the longship on it; all others lie where the noise has them */
export const FIRST_LAKE = {x: 10, z: -470, radius: 170} as const;

/** how far from its middle the path is told apart, in metres */
const PATH_REACH = 8;
/** how far apart the paths that run north and those that run east lie, in metres */
const [NORTHWARD, EASTWARD] = [540, 760];

/** How far the path `lane` strays from its straight line after `along` metres. */
const stray = (along: number, lane: number, seed: number): number =>
  26 * Math.sin(along / 47 + lane * 2.1 + 0.35) * valueNoise(along / 160, lane + 0.5, seed) +
  120 * (valueNoise(along / 230, lane + 0.5, seed + 1) - 0.5);

/** The middle of the northward path of a lane, as x at a z. */
export const pathX = (z: number, lane = 0): number => lane * NORTHWARD + stray(z, lane, 901) - stray(START.z, 0, 901) + START.x;
const pathZ = (x: number, lane: number): number => (lane + 0.42) * EASTWARD + stray(x, lane, 951);

/** The distance of a place to the middle of the nearest path, in metres; exact near the path, where it counts. */
export const pathDistance = (x: number, z: number): number => {
  let best = Number.POSITIVE_INFINITY;
  const across = (line: (along: number, lane: number) => number, along: number, at: number, spacing: number) => {
    const lane = Math.round(at / spacing);
    for (let k = lane - 1; k <= lane + 1; k++) {
      const off = Math.abs(at - line(along, k));
      if (off > 90 || off > best * 2) continue;
      const slope = line(along + 0.5, k) - line(along - 0.5, k);
      best = Math.min(best, off / Math.sqrt(1 + slope * slope));
    }
  };
  across(pathX, z, x, NORTHWARD);
  across(pathZ, x, z, EASTWARD);
  return best;
};

/** How near the path a place lies: 1 in its middle, falling evenly to 0 at {@link PATH_REACH}. A shader draws the sharp edge out of it. */
export const pathAt = (x: number, z: number, distance = pathDistance(x, z)): number =>
  Math.min(1, Math.max(0, 1 - (distance + (valueNoise(x * 0.35, z * 0.35, 77) - 0.5) * 1.1) / PATH_REACH));

/** what {@link pathAt} answers at the edge of the path */
export const PATH_EDGE = 1 - 1.7 / PATH_REACH;

/** How far out in the bed of a lake a place lies, 0 on land to 1. A path runs through on a causeway. */
const lakeAt = (x: number, z: number, distance: number): number => {
  const noise = fbm(x / 420 + 17.3, z / 420 - 6.1, 3, 1201);
  const start = 1 - smoothstep(120, 330, Math.hypot(x - START.x, z - START.z));
  const first = 1 - Math.hypot((x - FIRST_LAKE.x) / 1.7, z - FIRST_LAKE.z) / FIRST_LAKE.radius + (noise - 0.5) * 0.9;
  const bed = Math.max(smoothstep(0.61, 0.72, noise) * (1 - start), smoothstep(0, 0.45, first));
  // the banks of a causeway wander in bays
  const bays = (valueNoise(x / 34, z / 34, 1409) - 0.5) * 20 * smoothstep(6, 26, distance);
  return bed * smoothstep(5, 50, distance + bays);
};

/** The height of the ground, in metres. */
export const heightAt = (x: number, z: number, distance = pathDistance(x, z)): number => {
  const long = fbm(x / 300 + 11.3, z / 300 - 4.7, 2, 3) - 0.5;
  const hills = fbm(x / 105 - 7.1, z / 105 + 2.9, 2, 21) - 0.5;
  const swells = valueNoise(x / 31, z / 31, 41) - 0.5;
  const knolls = valueNoise(x / 9, z / 9, 63) - 0.5;
  // wide plains and hill country take turns; the ride starts on a gentle rise
  const country = 0.55 + 0.75 * smoothstep(0.35, 0.68, valueNoise(x / 640 + 3.1, z / 640 + 8.7, 1301));
  const calm = Math.min(country, 0.55 + 0.75 * smoothstep(30, 260, Math.hypot(x - START.x, z - START.z)));
  const land = Math.max(calm * (30 * long + 15 * hills) + 2.3 * swells + 0.28 * knolls + 2.5, WATER_LEVEL + 3.2 + swells);
  const lake = lakeAt(x, z, distance);
  const over = land * (1 - lake) + LAKE_BED * lake - WATER_LEVEL;
  // around the level of the water the slope is a third of what it was: a beach above, clear shallows below
  return WATER_LEVEL + over * (0.3 + 0.7 * smoothstep(0, over > 0 ? 4 : 5, Math.abs(over)));
};

/** What the grass and the ground read of a place, beside its height. */
export interface MeadowPlace {
  /** how high the grass stands, 0 none to 1 full */
  grass: number;
  /** from the lush blue-green of the hollows (0) to the sunny yellow-green of the crests (1) */
  warmth: number;
  /** how thick the seed heads stand, 0 to 1 */
  seeds: number;
  /** the nearness of the path, see {@link pathAt}; the shore counts as path */
  path: number;
}

/** From the cool hollows (0) to the warm crests (1). */
export const warmthAt = (x: number, z: number): number =>
  smoothstep(0.26, 0.74, fbm(x / 120 + 40, z / 120, 3, 55) * 0.62 + fbm(x / 19, z / 19 + 9, 2, 33) * 0.38);

/** What grows at a place `height` high. */
export const meadowAt = (x: number, z: number, height = heightAt(x, z)): MeadowPlace => {
  const path = pathAt(x, z);
  const shore = smoothstep(WATER_LEVEL + 0.4, WATER_LEVEL + 3, height);
  const tall = 0.58 + 0.42 * smoothstep(0.3, 0.7, fbm(x / 34, z / 34, 3, 91));
  return {
    grass: tall * shore * (1 - smoothstep(PATH_EDGE - 0.16, PATH_EDGE + 0.02, path)),
    warmth: warmthAt(x, z),
    seeds: smoothstep(0.5, 0.72, fbm(x / 70 - 20, z / 70 + 60, 3, 131)),
    path: Math.max(path, 1 - shore),
  };
};

/** How wooded the country around a place is: 0 open prairie, 1 wood. Most of the land is prairie. */
export const woodedAt = (x: number, z: number): number => {
  const country = fbm(x / 520 - 9.4, z / 520 + 21.7, 3, 733);
  const open = smoothstep(150, 420, Math.hypot(x - START.x, z - START.z));
  return smoothstep(0.52, 0.7, country) * open;
};
