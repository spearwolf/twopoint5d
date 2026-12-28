import {SeededRandom} from '../utils/seededRandom';

/** What a lot has on it: the near and the far form of a model carry this name. */
export type HouseName = 'cottage' | 'burnt-house';

export interface House {
  readonly name: HouseName;
  readonly x: number;
  readonly z: number;
  /** as `rotation.y` of a model that looks along +z */
  readonly yaw: number;
  /** the ground it stands on, level under all of it */
  readonly floor: number;
}

/** A place of the ground, as large as `radius`. */
export interface Spot {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface Thing {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

const {sin, cos, abs, hypot, round} = Math;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** half the width of the street, which runs along z, and of what lies between the lawns: the walks beside it as well */
export const STREET = 3.8;
export const KERB = 5.4;

/** the columns the houses stand in, and the way from one lot to the next */
const COLUMNS = [-22, 22, -64, 64, -112, 112] as const;
const LOT = 30;
const [FIRST_ROW, ROWS] = [-10, 12];
/** half the sides of a house, along its front and across, with the room its porch takes */
const FOOTPRINT: Record<HouseName, readonly [across: number, ahead: number]> = {
  cottage: [4.4, 4.8],
  'burnt-house': [6.3, 4.9],
};
/** the ground is level this far around the middle of a house, and its own again this much farther */
const LEVEL = 8;
const SLOPE = 6;

/** The land without its houses: the street in a shallow valley, lawns that rise on both sides of it like the ranks of a stadium. */
const land = (x: number, z: number): number =>
  5.5 * smooth(26, 150, abs(x)) +
  1.6 * sin(z / 71 + 0.4) +
  0.9 * sin(x / 31 + 1) * cos(z / 43) * smooth(6, 40, abs(x)) +
  7 * smooth(160, 420, -z);

const dice = new SeededRandom(11);

/** Every house, row by row in each column. Those beside the street look at it, the ones behind at the next street. */
export const HOUSES: readonly House[] = COLUMNS.flatMap((column, c) =>
  Array.from({length: ROWS}, (_, row): House => {
    const x = column + dice.range(-1.2, 1.2);
    const z = 20 + (row + FIRST_ROW) * LOT + (c % 2) * 13 + dice.range(-2, 2);
    const towards = c < 2 ? -Math.sign(column) : Math.sign(column);
    return {
      name: (row * 3 + c) % 4 < 2 ? 'cottage' : 'burnt-house',
      x,
      z,
      yaw: (towards * Math.PI) / 2 + dice.range(-0.05, 0.05),
      floor: land(x, z),
    };
  }),
);

/** The house of the lot a place lies in, whose jitter is smaller than any lot. */
const houseNear = (x: number, z: number): House | undefined => {
  let c = 0;
  for (let i = 1; i < COLUMNS.length; i++) if (abs(x - COLUMNS[i]!) < abs(x - COLUMNS[c]!)) c = i;
  const row = round((z - 20 - (c % 2) * 13) / LOT) - FIRST_ROW;
  return row >= 0 && row < ROWS ? HOUSES[c * ROWS + row] : undefined;
};

/** The ground, at any place: level under each house. */
export const heightAt = (x: number, z: number): number => {
  const house = houseNear(x, z);
  if (house === undefined) return land(x, z);
  const own = smooth(LEVEL, LEVEL + SLOPE, hypot(x - house.x, z - house.z));
  return house.floor + (land(x, z) - house.floor) * own;
};

/** How deep a place lies inside the walls of a house, in metres; below 0 outside of all of them. */
export const insideHouse = (
  x: number,
  z: number,
  room = 0,
): {readonly depth: number; readonly outX: number; readonly outZ: number} => {
  const house = houseNear(x, z);
  if (house === undefined) return {depth: -99, outX: 0, outZ: 0};
  const [across, ahead] = FOOTPRINT[house.name];
  const [s, c] = [sin(house.yaw), cos(house.yaw)];
  const [dx, dz] = [x - house.x, z - house.z];
  // in the frame of the house: u along its front, v towards the street
  const [u, v] = [dx * c - dz * s, dx * s + dz * c];
  const [du, dv] = [across + room - abs(u), ahead + room - abs(v)];
  const [outU, outV] = du < dv ? [Math.sign(u) || 1, 0] : [0, Math.sign(v) || 1];
  return {depth: Math.min(du, dv), outX: outU * c + outV * s, outZ: outV * c - outU * s};
};

/** The place before the steps of a house. */
export const doorstep = (house: House, away = 7): {x: number; z: number} => ({
  x: house.x + sin(house.yaw) * away,
  z: house.z + cos(house.yaw) * away,
});

const beside = (column: 0 | 1, row: number): House => HOUSES[column * ROWS + row - FIRST_ROW]!;

/** The houses to get to, one after the other, back and forth over the street. */
export const STOPS: readonly House[] = [beside(1, -1), beside(0, -2), beside(1, -3), beside(0, -4), beside(1, -5)];

/** Where the grass burned down to the ground: nothing hides there. */
export const BURNT: readonly Spot[] = [
  {x: 7.5, z: -7, radius: 3.6},
  {x: -8, z: -31, radius: 4.4},
  {x: 9, z: -62, radius: 4},
  {x: -9, z: -96, radius: 4.6},
];

export const WAGONS: readonly Thing[] = [
  {x: -3.4, z: 13.5, yaw: 2.75},
  {x: 1.9, z: -38, yaw: 0.35},
  {x: -1.6, z: -84, yaw: 3.5},
  {x: 27, z: -19, yaw: 1.2},
];
export const TREES: readonly Thing[] = [
  {x: 13.5, z: -14, yaw: 1.4},
  {x: -13, z: -46, yaw: 0.2},
  {x: 38, z: -44, yaw: 2.3},
  {x: -40, z: -8, yaw: 4},
  {x: 12, z: -104, yaw: 2.9},
  {x: -36, z: -88, yaw: 5.2},
  {x: 44, z: 22, yaw: 0.8},
];
export const SWINGS: readonly Thing[] = [
  {x: 9.5, z: 5, yaw: 0.35},
  {x: -36, z: -34, yaw: 1.9},
  {x: 35, z: -78, yaw: 0.5},
];
export const HOOPS: readonly Thing[] = [
  {x: -11, z: 3, yaw: 1.4},
  {x: 11.5, z: -48, yaw: -1.5},
];
/** The line along the street, some of its poles about to fall. */
export const POLES: readonly (Thing & {readonly lean: number; readonly tilt: number})[] = Array.from({length: 11}, (_, i) => ({
  x: -7.2 + dice.range(-0.3, 0.3),
  z: 34 - i * 31,
  yaw: dice.range(-0.12, 0.12),
  lean: i === 1 ? -0.2 : dice.range(-0.09, 0.09),
  tilt: dice.range(-0.06, 0.06),
}));

/** The runs of the fences: between the lots, from the walk to behind the houses, and a few along the street. */
export const FENCES: readonly (Thing & {readonly panels: number})[] = [-1, 1].flatMap((side) =>
  Array.from({length: ROWS}, (_, row) => {
    const z = 20 + (row + FIRST_ROW + 0.5) * LOT + (side > 0 ? 13 : 0);
    return {x: side * dice.range(8, 12), z, yaw: side > 0 ? 0 : Math.PI, panels: 7 + Math.floor(dice.range(0, 5))};
  }),
);

export const LETTERBOXES: readonly Thing[] = HOUSES.slice(0, ROWS * 2).map((house) => ({
  x: Math.sign(house.x) * 6.1,
  z: house.z + 3.4,
  yaw: house.yaw + dice.range(-0.3, 0.3),
}));

/** What one walks around, besides the houses. */
export const POSTS: readonly Spot[] = [
  ...WAGONS.flatMap(({x, z, yaw}) =>
    [-1.7, 0, 1.7].map((along) => ({x: x + sin(yaw) * along, z: z + cos(yaw) * along, radius: 1.15})),
  ),
  ...TREES.map(({x, z}) => ({x, z, radius: 0.9})),
  ...POLES.map(({x, z}) => ({x, z, radius: 0.3})),
];

/** Moves a place out of the walls and posts it lies in, `room` clear of them. Answers whether it had to. */
export const keepOut = (at: {x: number; z: number}, room: number): boolean => {
  let moved = false;
  const {depth, outX, outZ} = insideHouse(at.x, at.z, room);
  if (depth > 0) {
    at.x += outX * depth;
    at.z += outZ * depth;
    moved = true;
  }
  for (const post of POSTS) {
    const [dx, dz] = [at.x - post.x, at.z - post.z];
    const away = hypot(dx, dz);
    const short = post.radius + room - away;
    if (short <= 0) continue;
    at.x += (dx / (away || 1)) * short;
    at.z += (dz / (away || 1)) * short;
    moved = true;
  }
  return moved;
};

/** Whether something stands between two places that lie no more than a few lots apart. */
export const inTheWay = (ax: number, az: number, bx: number, bz: number): boolean => {
  const steps = Math.ceil(hypot(bx - ax, bz - az) / 1.5);
  for (let i = 0; i <= steps; i++) {
    const [x, z] = [ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps];
    if (insideHouse(x, z, 0.8).depth > 0 || POSTS.some((post) => hypot(x - post.x, z - post.z) < post.radius + 0.75)) return true;
  }
  return false;
};

/** The land one can walk; beyond it lie more of the same roofs. */
export const BOUNDS = {left: -58, right: 58, near: 48, far: -190} as const;
