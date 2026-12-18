import {scatterPalms} from '~demos/palm-grove/scatter';
import {SeededRandom} from '~demos/utils/seededRandom';

/** the four trees of the wood, the index is `TreePlace#species` */
export const TREE_NAMES = ['tree_corkscrew', 'tree_lantern', 'tree_knot', 'fir_spire'] as const;

/** the share of each species, in the order of `TREE_NAMES` */
const SHARES = [0.3, 0.2, 0.25, 0.25] as const;

export interface Place {
  x: number;
  z: number;
}

export interface TreePlace extends Place {
  /** its turn about +Y, in [0, 2π) */
  yaw: number;
  /** in [0.8, 1.2) */
  scale: number;
  species: 0 | 1 | 2 | 3;
}

export interface ForestOptions {
  count: number;
  /** the least distance between two trees */
  minDistance: number;
  /** discs no tree stands in */
  clearings: readonly {x: number; z: number; r: number}[];
  seed: number;
}

const speciesOf = (draw: number): 0 | 1 | 2 | 3 => {
  let rest = draw;
  for (let i = 0; i < 3; i++) {
    if (rest < SHARES[i]!) return i as 0 | 1 | 2;
    rest -= SHARES[i]!;
  }
  return 3;
};

/**
 * Plants the forest on the places of the palm grove's scatter, the same packing and the same thinning
 * rim; what is the wood's own is the species, drawn from a generator of its own so that the places stay
 * those of the seed whatever the shares are.
 */
export function plantForest({count, minDistance, clearings, seed}: ForestOptions): TreePlace[] {
  const random = new SeededRandom(seed + 1);
  return scatterPalms({count, minDistance, clearings, seed}).map(({x, z, yaw, scale}) => ({
    x,
    z,
    yaw,
    scale,
    species: speciesOf(random.next()),
  }));
}

export interface UndergrowthOptions {
  trees: readonly Place[];
  /** the undergrowth fills the disc of this radius around the origin */
  radius: number;
  seed: number;
}

export interface Undergrowth {
  grass: Place[];
  flowers: Place[];
  lanterns: Place[];
}

/** the distance of the grass grid */
const GRASS_STEP = 1.2;
/** the least distance of grass and flowers to a trunk */
const TRUNK_CLEAR = 0.8;
/** how far from a trunk a lantern may stand */
const LANTERN_REACH = 3;
const FLOWER_CLUMPS_PER_M2 = 1 / 90;
const LANTERN_CHANCE = 0.3;

/**
 * Plants what grows between the trees: grass on a jittered grid, flowers in clumps, and the lanterns
 * (the glowing plants of the shade) in a ring around some of the trunks.
 */
export function plantUndergrowth({trees, radius, seed}: UndergrowthOptions): Undergrowth {
  const random = new SeededRandom(seed);

  // trees by cell of the widest reach, so that a plant asks only the 3 × 3 cells around it
  const cell = LANTERN_REACH;
  const cells = new Map<string, Place[]>();
  for (const tree of trees) {
    const key = `${Math.floor(tree.x / cell)},${Math.floor(tree.z / cell)}`;
    cells.get(key)?.push(tree) ?? cells.set(key, [tree]);
  }
  const onTrunk = (x: number, z: number): boolean => {
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        if (cells.get(`${i},${j}`)?.some((tree) => Math.hypot(tree.x - x, tree.z - z) < TRUNK_CLEAR)) return true;
      }
    }
    return false;
  };
  const free = (x: number, z: number) => Math.hypot(x, z) <= radius && !onTrunk(x, z);

  const grass: Place[] = [];
  const cellsAcross = Math.ceil(radius / GRASS_STEP);
  for (let i = -cellsAcross; i <= cellsAcross; i++) {
    for (let j = -cellsAcross; j <= cellsAcross; j++) {
      const x = (i + random.range(0.1, 0.9)) * GRASS_STEP;
      const z = (j + random.range(0.1, 0.9)) * GRASS_STEP;
      if (free(x, z)) grass.push({x, z});
    }
  }

  const flowers: Place[] = [];
  const clumps = Math.round(Math.PI * radius * radius * FLOWER_CLUMPS_PER_M2);
  for (let c = 0; c < clumps; c++) {
    const angle = random.next() * Math.PI * 2;
    const along = Math.sqrt(random.next()) * radius;
    const cx = Math.sin(angle) * along;
    const cz = Math.cos(angle) * along;
    const size = 3 + Math.floor(random.next() * 4);
    for (let f = 0; f < size; f++) {
      const a = random.next() * Math.PI * 2;
      const d = Math.sqrt(random.next()) * 0.7;
      const x = cx + Math.sin(a) * d;
      const z = cz + Math.cos(a) * d;
      if (free(x, z)) flowers.push({x, z});
    }
  }

  const lanterns: Place[] = [];
  for (const tree of trees) {
    if (random.next() >= LANTERN_CHANCE) continue;
    const a = random.next() * Math.PI * 2;
    const d = random.range(TRUNK_CLEAR + 0.4, LANTERN_REACH);
    const x = tree.x + Math.sin(a) * d;
    const z = tree.z + Math.cos(a) * d;
    if (free(x, z)) lanterns.push({x, z});
  }

  return {grass, flowers, lanterns};
}
