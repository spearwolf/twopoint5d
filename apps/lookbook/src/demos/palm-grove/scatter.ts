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
  count: number;
  /** the grove is a disc of this radius around the origin, thinning out towards its rim */
  radius: number;
  /** the least distance between two palms */
  minDistance: number;
  /** discs no palm stands in */
  clearings: readonly {x: number; z: number; r: number}[];
  seed: number;
}

/** how many tries a palm may take on average before the disc counts as full */
const TRIES_PER_PALM = 40;

/** the share of the tall palms, the young ones and the pairs */
const GROWTH_SHARES = [0.5, 0.3, 0.2] as const;

const growthOf = (draw: number): 0 | 1 | 2 => (draw < GROWTH_SHARES[0] ? 0 : draw < GROWTH_SHARES[0] + GROWTH_SHARES[1] ? 1 : 2);

/**
 * Plants the grove: darts thrown over the disc, each kept with a chance that falls from 1 in the middle to 0
 * at the rim, and only where it keeps `minDistance` to every palm before it and stands in no clearing.
 * Answers `count` palms, or fewer when the disc has no room for more.
 */
export function scatterPalms({count, radius, minDistance, clearings, seed}: ScatterOptions): PalmPlace[] {
  const random = new SeededRandom(seed);
  const palms: PalmPlace[] = [];
  // a grid of cells as wide as the least distance: a palm can only crowd one in the 3 × 3 cells around it
  const cells = new Map<string, PalmPlace[]>();
  const cellOf = (v: number) => Math.floor(v / minDistance);

  const crowded = (x: number, z: number): boolean => {
    const cx = cellOf(x);
    const cz = cellOf(z);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const palm of cells.get(`${i},${j}`) ?? []) {
          if (Math.hypot(palm.x - x, palm.z - z) < minDistance) return true;
        }
      }
    }
    return false;
  };

  for (let tries = count * TRIES_PER_PALM; palms.length < count && tries > 0; tries--) {
    const angle = random.next() * Math.PI * 2;
    const along = Math.sqrt(random.next()); // evenly over the disc, before the thinning
    const keep = random.next();
    if (keep >= 1 - along * along) continue;
    const x = Math.sin(angle) * along * radius;
    const z = Math.cos(angle) * along * radius;
    if (clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.r) || crowded(x, z)) continue;

    const palm: PalmPlace = {
      x,
      z,
      yaw: random.next() * Math.PI * 2,
      scale: random.range(0.8, 1.2),
      growth: growthOf(random.next()),
    };
    palms.push(palm);
    const key = `${cellOf(x)},${cellOf(z)}`;
    const cell = cells.get(key);
    if (cell) cell.push(palm);
    else cells.set(key, [palm]);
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
