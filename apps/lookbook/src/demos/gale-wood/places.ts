import {Scatter} from '@spearwolf/twopoint5d';
import {clearance} from './lane';

/** the four trees of the wood, named as the nodes of `trees.glb` */
export const TREE_NAMES = ['tree_corkscrew', 'tree_lantern', 'tree_knot', 'fir_spire'] as const;

/** the side of a square of trees, in metres: a budget step plants one square whole */
export const TREE_SQUARE = 120;
/** the side of a square of undergrowth, in metres: a quarter of a tree square, so a step stays short */
export const UNDERGROWTH_SQUARE = 60;

/** the seed of the grass; the flowers take +1, the lanterns +2, and none changes when the trees are replanted */
export const UNDERGROWTH_SEED = 20261219;

/** the frames of the grass in `plants.json`, each with its share */
export const GRASS_FRAMES: Readonly<Record<string, number>> = {'grass-0': 0.45, 'grass-1': 0.4, 'grass-2': 0.15};
/** the frames of the flowers in `plants.json`, one share each */
export const FLOWER_FRAMES: Readonly<Record<string, number>> = {'flower-0': 1, 'flower-1': 1, 'flower-2': 1, 'flower-3': 1};
/** the frames of the lanterns in `plants.json`, one share each */
export const LANTERN_FRAMES: Readonly<Record<string, number>> = {'lantern-0': 1, 'lantern-1': 1};

/**
 * The trees of the wood: groves of one species each in a noise of clearings, the lane and the starting clearing
 * kept free through `clearance()`. The shares, the least distance (4.5 m where the wood is dense, 12 m where
 * it thins) and the scale are those of the wood before the fields.
 */
export function treeScatter(seed: number): Scatter {
  return new Scatter({
    seed,
    density: {scale: 180, octaves: 3, clearings: 0.25, fn: (x, z, density) => density * clearance(x, z)},
    groves: {
      size: 60,
      mix: 8,
      species: {tree_corkscrew: 0.3, tree_lantern: 0.2, tree_knot: 0.25, fir_spire: 0.25},
    },
    spacing: [4.5, 12],
    scale: {range: [0.8, 1.2], byAge: true},
  });
}

/**
 * The density of the lanterns away from every trunk. Lanterns gather at the trunks: `around` adds 0.5 within
 * 1.2–3 m of a tree, so the background must stay small or it swamps the ring. At 0.04 only about a third of
 * the lanterns stood within 3 m of a trunk; at 0.002 about four in five do, and a few strays remain in the open.
 */
export const LANTERN_BACKGROUND = 0.002;

/** the scale every plant of the undergrowth is given, from the lowest to the highest of its kind */
export const UNDERGROWTH_SCALE = [0.75, 1.25] as const;

/** The three scatters of what grows under the trees. */
export interface UndergrowthScatters {
  readonly grass: Scatter;
  readonly flowers: Scatter;
  readonly lanterns: Scatter;
}

/**
 * The undergrowth of `trees`: grass thinning under the groves, flowers in clumps and lanterns gathering at
 * the trunks. None stands closer than 0.8 m to a trunk. The seeds are constants, so a replant of the trees
 * moves the plants only where the trees moved them.
 */
export function undergrowthScatters(trees: Scatter): UndergrowthScatters {
  const avoid = {scatter: trees, radius: 0.8};
  const scale = {range: UNDERGROWTH_SCALE};
  return {
    grass: new Scatter({
      seed: UNDERGROWTH_SEED,
      density: {scale: 40, octaves: 2},
      under: {scatter: trees, shade: 0.6},
      avoid,
      spacing: [1.1, 2.4],
      species: GRASS_FRAMES,
      scale,
    }),
    flowers: new Scatter({
      seed: UNDERGROWTH_SEED + 1,
      density: {scale: 14, octaves: 2, clearings: 0.55},
      under: {scatter: trees, shade: 0.8},
      avoid,
      spacing: [0.7, 1.6],
      species: FLOWER_FRAMES,
      scale,
    }),
    lanterns: new Scatter({
      seed: UNDERGROWTH_SEED + 2,
      density: {fn: () => LANTERN_BACKGROUND},
      around: {scatter: trees, from: 1.2, to: 3, weight: 0.5},
      avoid,
      spacing: [2, 4],
      species: LANTERN_FRAMES,
      scale,
    }),
  };
}
