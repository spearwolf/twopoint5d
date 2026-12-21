import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {CLEARING, clearance, LANE} from './lane';
import {
  FLOWER_FRAMES,
  GRASS_FRAMES,
  LANTERN_FRAMES,
  TREE_NAMES,
  TREE_SQUARE,
  treeScatter,
  UNDERGROWTH_SQUARE,
  undergrowthScatters,
} from './places';

const SEED = 20261218;
const trees = treeScatter(SEED);

/** the squares of the trees the route crosses: the start, the lane's far side and two in between */
const ON_ROUTE = [
  [0, 0],
  [3, -1],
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

describe('undergrowthScatters', () => {
  // a seed with a grove on the square (1, 1): the lanterns' background density (0.04) scatters about 45
  // lanterns over any 60 m square, so on a bare square few of them stand at a trunk
  const wood = treeScatter(20261225);
  const {grass, flowers, lanterns} = undergrowthScatters(wood);

  it('keeps grass and flowers 0.8 m off every trunk and gathers lanterns at the trunks', () => {
    const [x0, z0] = [UNDERGROWTH_SQUARE, UNDERGROWTH_SQUARE];
    const x1 = x0 + UNDERGROWTH_SQUARE;
    const z1 = z0 + UNDERGROWTH_SQUARE;
    const near = wood.placesWithin(x0 - 4, z0 - 4, x1 + 4, z1 + 4);
    expect(near.length).toBeGreaterThan(0);
    const closest = (x: number, z: number) => Math.min(...near.map((t) => Math.hypot(t.x - x, t.z - z)));
    const g = grass.placesOfSquare(1, 1, UNDERGROWTH_SQUARE);
    const f = flowers.placesOfSquare(1, 1, UNDERGROWTH_SQUARE);
    expect(g.length).toBeGreaterThan(0);
    for (const {x, z} of [...g, ...f]) expect(closest(x, z)).toBeGreaterThanOrEqual(0.8);
    const l = lanterns.placesOfSquare(1, 1, UNDERGROWTH_SQUARE);
    expect(l.length).toBeGreaterThan(0);
    const close = l.filter(({x, z}) => closest(x, z) <= 3).length;
    expect(close / l.length).toBeGreaterThanOrEqual(0.8);
  });

  it('names only frames of plants.json', () => {
    const {frames} = JSON.parse(readFileSync(new URL('../../../public/assets/gale-wood/plants.json', import.meta.url), 'utf8'));
    const known = Object.keys(frames);
    for (const table of [GRASS_FRAMES, FLOWER_FRAMES, LANTERN_FRAMES]) {
      for (const name of Object.keys(table)) expect(known).toContain(name);
    }
  });

  it('grows grass denser in the open than under the groves', () => {
    const {grass: tufts} = undergrowthScatters(trees);
    const open: number[] = [];
    const dense: number[] = [];
    // 96 squares of 60 m: a few squares alone vary with the grass's own noise more than with the groves
    for (let col = 4; col < 12; col++) {
      for (let row = -6; row < 6; row++) {
        const d = trees.densityAt((col + 0.5) * UNDERGROWTH_SQUARE, (row + 0.5) * UNDERGROWTH_SQUARE);
        const perM2 = () => tufts.placesOfSquare(col, row, UNDERGROWTH_SQUARE).length / UNDERGROWTH_SQUARE ** 2;
        if (d < 0.1) open.push(perM2());
        else if (d > 0.6) dense.push(perM2());
      }
    }
    expect(open.length).toBeGreaterThan(0);
    expect(dense.length).toBeGreaterThan(0);
    const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
    expect(mean(open)).toBeGreaterThan(1.5 * mean(dense));
  });
});
