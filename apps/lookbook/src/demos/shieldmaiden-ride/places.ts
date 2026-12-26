import {Scatter} from '@spearwolf/twopoint5d';
import {FIRST_LAKE, heightAt, pathDistance, START, WATER_LEVEL, woodedAt} from './landscape';

// What stands where on a land without an end. Everything is asked for by the square of a grid and answered from the
// place alone, so a square comes back as it was once she rides there again.

export const TREES = ['birch', 'spruce', 'pine', 'rowan', 'oak', 'juniper'] as const;
export type Tree = (typeof TREES)[number];

/** the flowers of the meadow, the frames of `flowers.json` start with these names */
export const FLOWERS = ['lupine', 'fireweed', 'cotton', 'harebell', 'daisy', 'poppy', 'rye'] as const;
export type Flower = (typeof FLOWERS)[number];

export interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/** how much ground around its middle a tree takes, in metres at scale 1: nobody rides through it */
export const TRUNKS: Readonly<Record<Tree, number>> = {birch: 0.45, spruce: 0.6, pine: 0.5, rowan: 0.35, oak: 1.5, juniper: 0.7};

/** the sides of the squares trees, flowers and the things people left are asked for by, in metres */
export const TREE_SQUARE = 80;
export const FLOWER_SQUARE = 50;
export const FIND_SQUARE = 160;

/** the circle around the start that stays open */
const OPEN = 34;

/** Shares of its own for every place or square, each 0 to 1. */
const dice = (x: number, z: number, side: number): number => {
  let h = Math.imul(Math.round(x * 8), 374761393) ^ Math.imul(Math.round(z * 8), 668265263) ^ Math.imul(side + 11, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const dry = (x: number, z: number): boolean => heightAt(x, z) > WATER_LEVEL + 2.4;

/** The oaks everybody steers by, each alone on its rise: one in every other square of 240 m, two set by hand near the start. */
const OAK_SQUARE = 240;
const oakOf = (col: number, row: number): Omit<Place, 'y'> | undefined => {
  if (col === 0 && row === 0) return {x: 48, z: 42, yaw: 0.4, scale: 1.1};
  if (col === -1 && row === -1) return {x: -92, z: -78, yaw: 2.2, scale: 1.2};
  if (dice(col, row, 1) < 0.45) return undefined;
  const x = (col + 0.2 + 0.6 * dice(col, row, 2)) * OAK_SQUARE;
  const z = (row + 0.2 + 0.6 * dice(col, row, 3)) * OAK_SQUARE;
  if (!dry(x, z) || pathDistance(x, z) < 12) return undefined;
  return {x, z, yaw: dice(col, row, 4) * Math.PI * 2, scale: 1 + 0.3 * dice(col, row, 5)};
};

const nearOak = (x: number, z: number, reach: number): boolean => {
  const col = Math.floor(x / OAK_SQUARE);
  const row = Math.floor(z / OAK_SQUARE);
  // an oak keeps a fifth of its square from the border, farther than any reach asked here
  const oak = oakOf(col, row);
  return oak !== undefined && Math.hypot(oak.x - x, oak.z - z) < reach;
};

const GROVES = new Scatter({
  seed: 1066,
  density: {scale: 150, octaves: 3, clearings: 0.1},
  groves: {size: 85, mix: 12, species: {birch: 4, spruce: 3, pine: 3, rowan: 1.4, juniper: 1.6}},
  spacing: [4.5, 11],
  scale: {range: [0.72, 1.28], byAge: true},
});

/** The trees of a square of {@link TREE_SQUARE}. The prairie is what the eye should meet: woods in some parts of the country, few single trees elsewhere. */
export function treesOf(col: number, row: number): (Place & {species: Tree})[] {
  const found: (Place & {species: Tree})[] = [];
  for (const {x, z, yaw, scale, species} of GROVES.placesOfSquare(col, row, TREE_SQUARE)) {
    // the cheap questions first: most places of the prairie end here
    if (dice(x, z, 6) > 0.03 + 0.85 * woodedAt(x, z)) continue;
    if (Math.hypot(x - START.x, z - START.z) < OPEN || nearOak(x, z, 24) || pathDistance(x, z) < 5 || !dry(x, z)) continue;
    found.push({x, y: heightAt(x, z) - 0.08, z, yaw, scale, species: species as Tree});
  }
  const x0 = col * TREE_SQUARE;
  const z0 = row * TREE_SQUARE;
  const oak = oakOf(Math.floor(x0 / OAK_SQUARE), Math.floor(z0 / OAK_SQUARE));
  if (oak && oak.x >= x0 && oak.x < x0 + TREE_SQUARE && oak.z >= z0 && oak.z < z0 + TREE_SQUARE) {
    found.push({...oak, y: heightAt(oak.x, oak.z) - 0.15, species: 'oak'});
  }
  return found;
}

const DRIFTS = new Scatter({
  seed: 793,
  density: {scale: 46, octaves: 3, clearings: 0.5},
  groves: {size: 30, mix: 9, species: {lupine: 3, fireweed: 2, cotton: 1.6, harebell: 2, daisy: 3, poppy: 2.4, rye: 1.5}},
  spacing: [0.8, 3],
  scale: {range: [0.75, 1.3]},
});

/** The flowers of a square of {@link FLOWER_SQUARE}, each kind in drifts of its own. */
export function flowersOf(col: number, row: number): (Place & {flower: Flower})[] {
  const found: (Place & {flower: Flower})[] = [];
  for (const {x, z, yaw, scale, species} of DRIFTS.placesOfSquare(col, row, FLOWER_SQUARE)) {
    const distance = pathDistance(x, z);
    if (distance < 1.9) continue;
    const y = heightAt(x, z, distance);
    if (y > WATER_LEVEL + 2) found.push({x, y, z, yaw, scale, flower: species as Flower});
  }
  return found;
}

/** A thing people left on the prairie, a node of `props.glb`. */
export interface Find {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  /** how much ground it takes, 0 where one may ride over it */
  readonly radius: number;
  /** how deep it stands in the ground, in metres */
  readonly sink: number;
}

/** The heights of the ground around a place, lowest and highest. */
const groundAround = (x: number, z: number, reach: number): [number, number] => {
  const heights = [heightAt(x, z)];
  for (let i = 0; i < 8; i++)
    heights.push(heightAt(x + Math.sin((i * Math.PI) / 4) * reach, z + Math.cos((i * Math.PI) / 4) * reach));
  return [Math.min(...heights), Math.max(...heights)];
};

/** The height a thing stands at: on the lowest ground under its foot, so that on a slope no side of it hangs in the air. */
export const footOf = ({x, z, radius, sink}: Find): number => groundAround(x, z, radius * 0.8)[0] - sink;

/** how deep a longship lies in the water, in metres */
export const DRAUGHT = 0.75;

const find = (name: string, x: number, z: number, yaw: number, scale = 1, radius = 0.9, sink = 0.04): Find => ({
  name,
  x,
  z,
  yaw,
  scale,
  radius,
  sink,
});

/** `count` pieces of a fence from a place on, each 3 m along its own x. */
const fenceRow = (x: number, z: number, yaw: number, count: number): Find[] =>
  Array.from({length: count}, (_, i) =>
    find('fence', x + Math.cos(yaw) * 3 * i, z - Math.sin(yaw) * 3 * i, yaw, 1, 0.9, 0.12),
  ).filter((piece) => dry(piece.x, piece.z) && pathDistance(piece.x, piece.z) > 2.6);

/** what stands around the start, set by hand */
const FIRST_FINDS: readonly Find[] = [
  find('runestone', 13, -6, 0.5),
  find('runestone', -70, -168, 2.4, 1.2, 1),
  find('boulder_a', -22, -34, 0.3, 1, 1.6, 0.25),
  find('boulder_b', 30, 22, 1.9, 1.1, 1.8, 0.25),
  find('boulder_c', -52, 58, 3.1, 1.2, 2, 0.3),
  find('boulder_a', 88, -52, 4.4, 1.5, 2.2, 0.4),
  find('target', 24, -36, -0.6, 1, 0.8, 0.03),
  find('target', -38, -8, 1.3, 1, 0.8, 0.03),
  find('target', -30, 60, 2.6, 1, 0.8, 0.03),
  find('target', 58, -84, -0.4, 1, 0.8, 0.03),
  find('longhouse', 84, 96, 2.35, 1, 7),
  ...fenceRow(62, 88, 2.4, 5),
  ...fenceRow(27, -51, 1.42, 4),
  find('longship', FIRST_LAKE.x + 96, FIRST_LAKE.z - 38, 2.75, 1, 9),
];

/** the squares {@link FIRST_FINDS} fill alone */
const isFirst = (col: number, row: number): boolean => col >= -1 && col <= 0 && row >= -2 && row <= 0;

/** What people left in a square of {@link FIND_SQUARE}: stones, targets near the path, seldom a longhouse, a ship on a lake. */
export function findsOf(col: number, row: number): Find[] {
  const inSquare = ({x, z}: Find): boolean => Math.floor(x / FIND_SQUARE) === col && Math.floor(z / FIND_SQUARE) === row;
  const first = FIRST_FINDS.filter(inSquare);
  if (isFirst(col, row) || first.length > 0) return first;

  let throwOf = 20;
  const next = (): number => dice(col, row, throwOf++);
  const found: Find[] = [];
  /** a dry, open spot of the square, `off` metres from the path at least and `within` at most, even over `room` metres */
  const spot = (off: number, within = Number.POSITIVE_INFINITY, room = 1.5): {x: number; z: number} | undefined => {
    for (let i = 0; i < 10; i++) {
      const x = (col + 0.06 + 0.88 * next()) * FIND_SQUARE;
      const z = (row + 0.06 + 0.88 * next()) * FIND_SQUARE;
      const distance = pathDistance(x, z);
      if (distance < off || distance > within || !dry(x, z) || nearOak(x, z, 14)) continue;
      if (found.some((other) => Math.hypot(other.x - x, other.z - z) < other.radius + off + 4)) continue;
      const [low, high] = groundAround(x, z, room);
      if (high - low > 1.3 || low < WATER_LEVEL + 1.5) continue;
      return {x, z};
    }
    return undefined;
  };
  const put = (
    chance: number,
    off: number,
    within: number | undefined,
    make: (at: {x: number; z: number}) => Find[],
    room?: number,
  ): void => {
    if (next() > chance) return;
    const at = spot(off, within, room);
    if (at) found.push(...make(at));
  };

  put(
    0.12,
    16,
    60,
    ({x, z}) => {
      const yaw = next() * Math.PI * 2;
      return [find('longhouse', x, z, yaw, 1, 7), ...fenceRow(x + Math.cos(yaw) * 11, z - Math.sin(yaw) * 11, yaw + 0.3, 4)];
    },
    6,
  );
  put(0.3, 5, undefined, ({x, z}) => [find('runestone', x, z, next() * Math.PI * 2, 1 + 0.4 * next(), 1.1)]);
  for (let i = 0; i < 2; i++) put(0.6, 6, 45, ({x, z}) => [find('target', x, z, next() * Math.PI * 2, 1, 0.8, 0.03)]);
  for (const name of ['boulder_a', 'boulder_b', 'boulder_c']) {
    put(0.42, 7, undefined, ({x, z}) => {
      const scale = 1 + 0.8 * next();
      return [find(name, x, z, next() * Math.PI * 2, scale, 1.6 * scale, 0.27 * scale)];
    });
  }
  put(0.22, 4, 9, ({x, z}) => fenceRow(x, z, next() * Math.PI * 2, 3 + Math.floor(next() * 4)));
  const x = (col + 0.5) * FIND_SQUARE;
  const z = (row + 0.5) * FIND_SQUARE;
  // deep water all around her
  if (next() < 0.35 && [0, 14, -14].every((d) => heightAt(x + d, z + d) < WATER_LEVEL - 5)) {
    found.push(find('longship', x, z, next() * Math.PI * 2, 1, 9));
  }
  return found;
}
