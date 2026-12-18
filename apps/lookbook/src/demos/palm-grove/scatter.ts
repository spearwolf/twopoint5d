import {SeededRandom} from '~demos/utils/seededRandom';

/** Where a palm of the grove stands, how it is turned and sized, and which of the three palms it is. */
export interface PalmPlace {
  x: number;
  z: number;
  /** its turn about +Y, in [0, 2π) */
  yaw: number;
  /** in [0.8, 1.2) */
  scale: number;
  /** 0 `palm_tall`, 1 `palm_young`, 2 `palm_pair` */
  growth: 0 | 1 | 2;
}

export interface ScatterOptions {
  /** how many palms; the grove is a disc around the origin, as wide as they need, thinning out towards its rim */
  count: number;
  /** the least distance between two palms */
  minDistance: number;
  /** discs no palm stands in */
  clearings: readonly {x: number; z: number; r: number}[];
  /** a disc around the origin whose palms keep a wider least distance */
  thinned?: {r: number; minDistance: number};
  seed: number;
}

/**
 * Palms per `minDistance²` in the middle of the grove: about two thirds of what darts thrown at random
 * pack before no gap is left, so that the disc fills without jamming.
 */
const DENSITY = 0.45;

/** how many tries a palm may take on average before the disc grows */
const TRIES_PER_PALM = 40;

/** how much the disc grows when it has no room left */
const GROWTH = 1.1;

/** the share of the tall palms, the young ones and the pairs */
const GROWTH_SHARES = [0.5, 0.3, 0.2] as const;

const growthOf = (draw: number): 0 | 1 | 2 => (draw < GROWTH_SHARES[0] ? 0 : draw < GROWTH_SHARES[0] + GROWTH_SHARES[1] ? 1 : 2);

interface Planted {
  readonly x: number;
  readonly z: number;
  /** the least distance this palm keeps */
  readonly least: number;
}

/**
 * Plants the grove: darts thrown over a disc, each kept with a chance that falls from 1 in the middle to 0
 * at the rim, and only where it keeps its least distance to every palm before it and stands in no
 * clearing. Two palms keep the wider of their two least distances. The disc is as wide as `count` palms
 * need at `minDistance`; where they do not fit — clearings, a thinned middle — it grows until all of them
 * stand.
 */
export function scatterPalms({count, minDistance, clearings, thinned, seed}: ScatterOptions): PalmPlace[] {
  const random = new SeededRandom(seed);
  const palms: PalmPlace[] = [];
  // the density falls as 1 − (d/R)², half of the middle's on average over the disc
  let radius = Math.sqrt((2 * count * minDistance * minDistance) / (Math.PI * DENSITY));
  const leastAt = (x: number, z: number) => (thinned && Math.hypot(x, z) < thinned.r ? thinned.minDistance : minDistance);

  // a grid of cells as wide as the widest least distance: a palm can only crowd one in the 3 × 3 cells around it
  const cellSize = Math.max(minDistance, thinned?.minDistance ?? 0);
  const cells = new Map<string, Planted[]>();
  const cellOf = (v: number) => Math.floor(v / cellSize);
  const crowded = (x: number, z: number, least: number): boolean => {
    const cx = cellOf(x);
    const cz = cellOf(z);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const palm of cells.get(`${i},${j}`) ?? []) {
          if (Math.hypot(palm.x - x, palm.z - z) < Math.max(least, palm.least)) return true;
        }
      }
    }
    return false;
  };

  for (let tries = 0; palms.length < count; tries++) {
    if (tries > count * TRIES_PER_PALM) {
      radius *= GROWTH;
      tries = 0;
    }
    const angle = random.next() * Math.PI * 2;
    const along = Math.sqrt(random.next()); // evenly over the disc, before the thinning
    const keep = random.next();
    if (keep >= 1 - along * along) continue;
    const x = Math.sin(angle) * along * radius;
    const z = Math.cos(angle) * along * radius;
    const least = leastAt(x, z);
    if (clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r) || crowded(x, z, least)) continue;

    palms.push({
      x,
      z,
      yaw: random.next() * Math.PI * 2,
      scale: random.range(0.8, 1.2),
      growth: growthOf(random.next()),
    });
    const key = `${cellOf(x)},${cellOf(z)}`;
    const cell = cells.get(key);
    if (cell) cell.push({x, z, least});
    else cells.set(key, [{x, z, least}]);
  }
  return palms;
}

/** Sorts the palms into chunks of `size` × `size` metres, one per square and growth, keyed `'cx,cz,growth'`. */
export function chunkPalms(places: readonly PalmPlace[], size: number): Map<string, PalmPlace[]> {
  const chunks = new Map<string, PalmPlace[]>();
  for (const place of places) {
    const key = `${Math.floor(place.x / size)},${Math.floor(place.z / size)},${place.growth}`;
    const chunk = chunks.get(key);
    if (chunk) chunk.push(place);
    else chunks.set(key, [place]);
  }
  return chunks;
}
