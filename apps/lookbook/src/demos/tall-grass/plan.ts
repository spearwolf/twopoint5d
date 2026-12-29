import {SeededRandom} from '../utils/seededRandom';

/** What a lot has on it: the near and the far form of a model carry this name. */
export type HouseName = 'cottage' | 'burnt-house';

/** A house, named by where it stands: beside which street, on which side of it, in which row. */
export interface House {
  readonly id: string;
  readonly name: HouseName;
  readonly street: number;
  readonly side: Side;
  readonly row: number;
  readonly x: number;
  readonly z: number;
  /** as `rotation.y` of a model that looks along +z */
  readonly yaw: number;
  /** the ground it stands on, level under all of it */
  readonly floor: number;
}

/** left of the street, or right of it for who walks towards −z */
export type Side = -1 | 1;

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

/** One of the poles along a street, some of them about to fall. */
export interface Pole extends Thing {
  readonly lean: number;
  readonly tilt: number;
}

/** Everything that belongs to a square of the land. It may reach over the border, but no farther than {@link REACH}. */
export interface Plot {
  readonly house?: House;
  readonly letterbox?: Thing;
  /** the run of a fence, from the walk to behind the houses */
  readonly fence?: Thing & {readonly panels: number};
  readonly pole?: Pole;
  readonly wagons: readonly Thing[];
  readonly trees: readonly Thing[];
  readonly swings: readonly Thing[];
  readonly hoops: readonly Thing[];
  /** where the grass burned down to the ground: nothing hides there */
  readonly burnt: readonly Spot[];
  /** what one walks around, besides the house */
  readonly posts: readonly Spot[];
}

const {sin, cos, abs, hypot, round, floor} = Math;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** the side of a square of the land: one lot, or the gardens behind two of them */
export const SQUARE = 30;
/** the metres from one street to the next: a lot, the gardens, and the lot of the next street, which turns its back */
export const STREETS = 3 * SQUARE;
/** the side of the land around the walker in which houses stand, in metres */
export const VIEW = 720;
/** half the width of a street, which runs along z, and of what lies between the lawns: the walks beside it as well */
export const STREET = 3.8;
export const KERB = 5.4;
/** how far a thing may reach out of its square, in metres */
const REACH = 8;

/** how far a house stands from the middle of its street, and how far into its square on the left and on the right of it */
const SETBACK = 22;
const alongOf = (side: Side): number => (side < 0 ? 20 : 3);
/** half the sides of a house, along its front and across, with the room its porch takes */
const FOOTPRINT: Record<HouseName, readonly [across: number, ahead: number]> = {
  cottage: [4.4, 4.8],
  'burnt-house': [6.3, 4.9],
};
/** the ground is level this far around the middle of a house, and its own again this much farther */
const LEVEL = 8;
const SLOPE = 6;

/** The number of the street a place lies at. */
export const streetOf = (x: number): number => round(x / STREETS);

/** The land without its houses: each street in a shallow valley, the gardens between them on a ridge, and long hills along it. */
const land = (x: number, z: number): number => {
  const beside = abs(x - streetOf(x) * STREETS);
  return (
    1.9 * smooth(8, STREETS / 2, beside) +
    1.6 * sin(z / 71 + 0.4) +
    3.4 * (1 - cos(z / 173)) +
    0.9 * sin(x / 31 + 1) * cos(z / 43) * smooth(6, 40, beside)
  );
};

/** The dice of a square: the same on every visit. Another `salt` is another set of them. */
const diceOf = (col: number, row: number, salt: number): SeededRandom =>
  new SeededRandom(Math.imul(col, 0x9e3779b1) ^ Math.imul(row, 0x5bd1e995) ^ Math.imul(salt, 0x27d4eb2f));

/** Remembers what `make` answered for a square, and forgets all of it before it becomes much: it can be made again at any time. */
const remembered = <T>(make: (col: number, row: number) => T): ((col: number, row: number) => T) => {
  const known = new Map<number, T>();
  return (col, row) => {
    const key = col * 0x4000000 + row;
    let one = known.get(key);
    if (one === undefined) {
      if (known.size >= 4096) known.clear();
      one = make(col, row);
      known.set(key, one);
    }
    return one;
  };
};

const HOUSE = 1;
const THINGS = 2;

/** The house of a square; there is none in the gardens behind the lots. */
const houseIn = remembered((col, row): House | null => {
  const place = col - 3 * floor(col / 3);
  if (place === 1) return null;
  const side = place === 0 ? 1 : -1;
  const street = floor((col + 1) / 3);
  const dice = diceOf(col, row, HOUSE);
  const x = street * STREETS + side * SETBACK + dice.range(-1.2, 1.2);
  const z = row * SQUARE + alongOf(side) + dice.range(-2, 2);
  return {
    id: `${street},${side},${row}`,
    name: dice.next() < 0.5 ? 'cottage' : 'burnt-house',
    street,
    side,
    row,
    x,
    z,
    // it looks at its street
    yaw: (-side * Math.PI) / 2 + dice.range(-0.05, 0.05),
    floor: land(x, z),
  };
});

/** The house beside a street. */
export const houseAt = (street: number, side: Side, row: number): House => houseIn(3 * street - (side < 0 ? 1 : 0), row)!;

/** The house of the lot a place lies in, whose jitter is smaller than any lot. */
export const houseNear = (x: number, z: number): House => {
  const street = streetOf(x);
  const side = x < street * STREETS ? -1 : 1;
  return houseAt(street, side, round((z - alongOf(side)) / SQUARE));
};

/** The ground, at any place: level under each house. */
export const heightAt = (x: number, z: number): number => {
  const house = houseNear(x, z);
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

/** The next house to get to: over the street, and up it with every second one. It never comes to an end. */
export const nextStop = ({street, side, row}: House): House => houseAt(street, side < 0 ? 1 : -1, side < 0 ? row : row - 2);

// --- what stands around the houses ---------------------------------------------------------------------------

type Loose = Pick<Plot, 'wagons' | 'trees' | 'swings' | 'hoops' | 'burnt'>;

/**
 * The piece of street one begins in was laid out by hand, for the first picture and the first minute: these squares take what
 * lies in them from here, and all others throw their dice. A built place in a land without end needs no more than this.
 */
const isOpening = (col: number, row: number): boolean => col >= -2 && col <= 1 && row >= -4 && row <= 0;
const OPENING: Loose = {
  burnt: [
    {x: 7.5, z: -7, radius: 3.6},
    {x: -8, z: -31, radius: 4.4},
    {x: 9, z: -62, radius: 4},
    {x: -9, z: -96, radius: 4.6},
  ],
  wagons: [
    {x: -3.4, z: 13.5, yaw: 2.75},
    {x: 1.9, z: -38, yaw: 0.35},
    {x: -1.6, z: -84, yaw: 3.5},
    {x: 27, z: -19, yaw: 1.2},
  ],
  trees: [
    {x: 13.5, z: -14, yaw: 1.4},
    {x: -13, z: -46, yaw: 0.2},
    {x: 38, z: -44, yaw: 2.3},
    {x: -40, z: -8, yaw: 4},
    {x: 12, z: -104, yaw: 2.9},
    {x: -36, z: -88, yaw: 5.2},
    {x: 44, z: 22, yaw: 0.8},
  ],
  swings: [
    {x: 9.5, z: 5, yaw: 0.35},
    {x: -36, z: -34, yaw: 1.9},
    {x: 35, z: -78, yaw: 0.5},
  ],
  hoops: [
    {x: -11, z: 3, yaw: 1.4},
    {x: 11.5, z: -48, yaw: -1.5},
  ],
};

const openingOf = (col: number, row: number): Loose => {
  const here = <T extends {x: number; z: number}>(all: readonly T[]): T[] =>
    all.filter(({x, z}) => floor(x / SQUARE) === col && floor(z / SQUARE) === row);
  const {burnt, wagons, trees, swings, hoops} = OPENING;
  return {burnt: here(burnt), wagons: here(wagons), trees: here(trees), swings: here(swings), hoops: here(hoops)};
};

/** What the dice set down in a lot: the wagon on the street, the rest on the front lawn, out of the way to the steps. */
const lotOf = ({street, side, row, z: door}: House, dice: SeededRandom): Loose => {
  const middle = street * STREETS;
  const z = row * SQUARE;
  // the half of the lawn the way to the steps does not lead over
  const free = door - z > SQUARE / 2 ? [z + 1, z + 9] : [z + 14, z + 27];
  const maybe = <T>(share: number, one: () => T): T[] => (dice.next() < share ? [one()] : []);
  const [from, to] = free as [number, number];
  const turned = (x: number, yaw = dice.range(-Math.PI, Math.PI)): Thing => ({x, z: dice.range(from, to), yaw});
  return {
    // the lots on both sides share the street, so each of them has it half as often
    wagons: maybe(0.18, () => ({x: middle + side * dice.range(0.8, 3.2), z: z + dice.range(3, 27), yaw: dice.range(-0.5, 0.5)})),
    trees: maybe(0.26, () => turned(middle + side * dice.range(12.5, 15))),
    swings: maybe(0.12, () => turned(middle + side * dice.range(9.5, 11))),
    hoops: maybe(0.12, () => turned(middle + side * 11.4, (-side * Math.PI) / 2 + dice.range(-0.2, 0.2))),
    burnt: maybe(0.3, () => ({x: middle + side * dice.range(7, 10), z: z + dice.range(2, 28), radius: dice.range(3.2, 4.6)})),
  };
};

/** What the dice set down in the gardens between two rows of houses. */
const gardenOf = (col: number, row: number, dice: SeededRandom): Loose => {
  const [x, z] = [col * SQUARE, row * SQUARE];
  const maybe = (share: number): Thing[] =>
    dice.next() < share ? [{x: x + dice.range(4, 26), z: z + dice.range(2, 28), yaw: dice.range(-Math.PI, Math.PI)}] : [];
  return {
    trees: maybe(0.5),
    swings: maybe(0.25),
    wagons: maybe(0.08),
    hoops: [],
    burnt: maybe(0.2).map(({x, z}) => ({x, z, radius: dice.range(3.2, 5)})),
  };
};

/** What a square of the land has on it, the same on every visit and in any order. */
export const plotAt = remembered((col, row): Plot => {
  const dice = diceOf(col, row, THINGS);
  const house = houseIn(col, row) ?? undefined;
  const loose = isOpening(col, row) ? openingOf(col, row) : house ? lotOf(house, dice) : gardenOf(col, row, dice);
  const posts: Spot[] = [
    ...loose.wagons.flatMap(({x, z, yaw}) =>
      [-1.7, 0, 1.7].map((along) => ({x: x + sin(yaw) * along, z: z + cos(yaw) * along, radius: 1.15})),
    ),
    ...loose.trees.map(({x, z}) => ({x, z, radius: 0.9})),
  ];
  if (!house) return {...loose, posts};

  const {street, side} = house;
  const middle = street * STREETS;
  const top = row * SQUARE;
  const letterbox = {x: middle + side * 6.1, z: house.z + 3.4, yaw: house.yaw + dice.range(-0.3, 0.3)};
  const fence = {
    x: middle + side * dice.range(8, 12),
    z: top + (side < 0 ? 5 : 18),
    yaw: side > 0 ? 0 : Math.PI,
    panels: 7 + floor(dice.range(0, 5)),
  };
  // the line goes along the left of each street
  const pole = side < 0 ? poleOf(street, row) : undefined;
  if (pole) posts.push({x: pole.x, z: pole.z, radius: 0.3});
  return {...loose, house, letterbox, fence, ...(pole ? {pole} : {}), posts};
});

/** The pole of a street in a row: the wire of a square ends on the pole of the next one, whether that stands yet or not. */
export function poleOf(street: number, row: number): Pole {
  const dice = diceOf(street, row, 3);
  return {
    x: street * STREETS - 7.2 + dice.range(-0.3, 0.3),
    z: row * SQUARE + 4,
    yaw: dice.range(-0.12, 0.12),
    lean: dice.next() < 0.12 ? -0.2 : dice.range(-0.09, 0.09),
    tilt: dice.range(-0.06, 0.06),
  };
}

/** Every plot that may reach into a box of the land. */
export const plotsAround = (left: number, top: number, right: number, bottom: number): Plot[] => {
  const plots: Plot[] = [];
  for (let col = floor((left - REACH) / SQUARE); col <= floor((right + REACH) / SQUARE); col++)
    for (let row = floor((top - REACH) / SQUARE); row <= floor((bottom + REACH) / SQUARE); row++) plots.push(plotAt(col, row));
  return plots;
};

/** Calls `visit` for every post that may touch a place, without a list of them: it is asked in every step of everyone who walks. */
const eachPost = (x: number, z: number, visit: (post: Spot) => boolean): boolean => {
  const reach = 4;
  for (let col = floor((x - reach) / SQUARE); col <= floor((x + reach) / SQUARE); col++)
    for (let row = floor((z - reach) / SQUARE); row <= floor((z + reach) / SQUARE); row++)
      for (const post of plotAt(col, row).posts) if (visit(post)) return true;
  return false;
};

/** Moves a place out of the walls and posts it lies in, `room` clear of them. Answers whether it had to. */
export const keepOut = (at: {x: number; z: number}, room: number): boolean => {
  let moved = false;
  const {depth, outX, outZ} = insideHouse(at.x, at.z, room);
  if (depth > 0) {
    at.x += outX * depth;
    at.z += outZ * depth;
    moved = true;
  }
  eachPost(at.x, at.z, (post) => {
    const [dx, dz] = [at.x - post.x, at.z - post.z];
    const away = hypot(dx, dz);
    const short = post.radius + room - away;
    if (short <= 0) return false;
    at.x += (dx / (away || 1)) * short;
    at.z += (dz / (away || 1)) * short;
    moved = true;
    return false;
  });
  return moved;
};

/** Whether a place lies in a wall or a post, or nearer to one than `room`. */
export const isBlocked = (x: number, z: number, room: number): boolean =>
  insideHouse(x, z, room).depth > 0 || eachPost(x, z, (post) => hypot(x - post.x, z - post.z) < post.radius + room);

/** Whether something stands between two places. */
export const inTheWay = (ax: number, az: number, bx: number, bz: number): boolean => {
  const steps = Math.ceil(hypot(bx - ax, bz - az) / 1.5);
  for (let i = 0; i <= steps; i++) {
    if (isBlocked(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps, 0.75)) return true;
  }
  return false;
};
