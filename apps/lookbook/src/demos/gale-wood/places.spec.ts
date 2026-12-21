import {readFileSync} from 'node:fs';
import {Scatter} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';
import {CLEARING, clearance, LANE} from './lane';
import {
  FLOWER_FRAMES,
  GRASS_FRAMES,
  LANTERN_BACKGROUND,
  LANTERN_FRAMES,
  UNDERGROWTH_SEED,
  TREE_NAMES,
  TREE_SQUARE,
  treeScatter,
  UNDERGROWTH_SQUARE,
  undergrowthScatters,
} from './places';

const SEED = 20261218;
const trees = treeScatter(SEED);

/** the squares of the trees the route crosses: the start, the lane's top at (450, −450) and two more along the loop */
const ON_ROUTE = [
  [0, 0],
  [3, -4],
  [7, 0],
  [3, 3],
] as const;

describe('treeScatter', () => {
  it('keeps the lane and the clearing free', () => {
    let count = 0;
    for (const [col, row] of ON_ROUTE) {
      const places = trees.placesWithin(col * TREE_SQUARE, row * TREE_SQUARE, (col + 1) * TREE_SQUARE, (row + 1) * TREE_SQUARE);
      for (const {x, z} of places) {
        count++;
        expect(clearance(x, z)).toBeGreaterThan(0);
        expect(Math.abs(Math.hypot(x - LANE.centreX, z - LANE.centreZ) - LANE.radius)).toBeGreaterThanOrEqual(LANE.half);
        expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(CLEARING.radius);
      }
    }
    expect(count).toBeGreaterThan(0);
  });

  it('answers the same trees for the same seed, others for another', () => {
    const key = (s: ReturnType<typeof treeScatter>) => JSON.stringify(s.placesOfSquare(2, 1, TREE_SQUARE));
    expect(key(treeScatter(SEED))).toBe(key(trees));
    expect(key(treeScatter(SEED + 1))).not.toBe(key(trees));
  });

  it('plants the nodes of trees.glb, all four over a block of squares', () => {
    const seen = new Set<string>();
    for (let col = 3; col < 6; col++) {
      for (let row = -1; row < 2; row++) for (const {species} of trees.placesOfSquare(col, row, TREE_SQUARE)) seen.add(species);
    }
    for (const name of seen) expect(TREE_NAMES).toContain(name);
    expect([...seen].sort()).toEqual([...TREE_NAMES].sort());
  });
});

const SEEDS = [SEED, 7];
/** the block of 60 m squares the shares are counted over: 6 × 6 along the loop's inside, 36 squares */
const BLOCK = {cols: [4, 10], rows: [-3, 3]} as const;

describe('undergrowthScatters', () => {
  const {grass, flowers} = undergrowthScatters(trees);

  it('keeps grass and flowers 0.8 m off every trunk', () => {
    const [x0, z0] = [UNDERGROWTH_SQUARE, UNDERGROWTH_SQUARE];
    const near = trees.placesWithin(x0 - 4, z0 - 4, x0 + UNDERGROWTH_SQUARE + 4, z0 + UNDERGROWTH_SQUARE + 4);
    expect(near.length).toBeGreaterThan(0);
    const closest = (x: number, z: number) => Math.min(...near.map((t) => Math.hypot(t.x - x, t.z - z)));
    const planted = [...grass.placesOfSquare(1, 1, UNDERGROWTH_SQUARE), ...flowers.placesOfSquare(1, 1, UNDERGROWTH_SQUARE)];
    expect(planted.length).toBeGreaterThan(0);
    for (const {x, z} of planted) expect(closest(x, z)).toBeGreaterThanOrEqual(0.8);
  });

  it('gathers the lanterns at the trunks, over a block of squares and two tree seeds, which `around` alone explains', () => {
    for (const seed of SEEDS) {
      const wood = treeScatter(seed);
      // the same lanterns without `around`: only the background density is left
      const control = new Scatter({
        seed: UNDERGROWTH_SEED + 2,
        density: {fn: () => LANTERN_BACKGROUND},
        avoid: {scatter: wood, radius: 0.8},
        spacing: [2, 4],
        species: LANTERN_FRAMES,
        scale: {range: [0.75, 1.25]},
      });
      const gathered = undergrowthScatters(wood).lanterns;
      const shareAtTrunks = (scatter: Scatter) => {
        let all = 0;
        let close = 0;
        for (let col = BLOCK.cols[0]; col < BLOCK.cols[1]; col++) {
          for (let row = BLOCK.rows[0]; row < BLOCK.rows[1]; row++) {
            const s = UNDERGROWTH_SQUARE;
            const near = wood.placesWithin(col * s - 4, row * s - 4, (col + 1) * s + 4, (row + 1) * s + 4);
            for (const {x, z} of scatter.placesOfSquare(col, row, s)) {
              all++;
              if (near.some((t) => Math.hypot(t.x - x, t.z - z) <= 3)) close++;
            }
          }
        }
        expect(all).toBeGreaterThan(100);
        return close / all;
      };
      const share = shareAtTrunks(gathered);
      expect(share).toBeGreaterThanOrEqual(0.7);
      expect(share).toBeGreaterThan(shareAtTrunks(control) + 0.3);
    }
  });

  it('names only frames of plants.json', () => {
    const {frames} = JSON.parse(readFileSync(new URL('../../../public/assets/gale-wood/plants.json', import.meta.url), 'utf8'));
    const known = Object.keys(frames);
    for (const table of [GRASS_FRAMES, FLOWER_FRAMES, LANTERN_FRAMES]) {
      for (const name of Object.keys(table)) expect(known).toContain(name);
    }
  });

  it('grows grass denser in the open than under the groves, under two tree seeds', () => {
    const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    for (const seed of SEEDS) {
      const wood = treeScatter(seed);
      const {grass: tufts} = undergrowthScatters(wood);
      const open: number[] = [];
      const dense: number[] = [];
      // 96 squares of 60 m: a few squares alone vary with the grass's own noise more than with the groves
      for (let col = 4; col < 12; col++) {
        for (let row = -6; row < 6; row++) {
          const x = (col + 0.5) * UNDERGROWTH_SQUARE;
          const z = (row + 0.5) * UNDERGROWTH_SQUARE;
          // a square the lane or the clearing empties is no open square, it is a bare one
          if (clearance(x, z) < 1) continue;
          const d = wood.densityAt(x, z);
          const perM2 = () => tufts.placesOfSquare(col, row, UNDERGROWTH_SQUARE).length / UNDERGROWTH_SQUARE ** 2;
          if (d < 0.1) open.push(perM2());
          else if (d > 0.6) dense.push(perM2());
        }
      }
      expect(open.length).toBeGreaterThan(5);
      expect(dense.length).toBeGreaterThan(5);
      expect(mean(open)).toBeGreaterThan(1.5 * mean(dense));
    }
  });
});
