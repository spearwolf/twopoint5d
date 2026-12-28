/** A rectangle of the plan, in metres: x to the right, z towards the south; the avenue runs north, along −z. */
export interface Rect {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** A tower on its footprint; `floors` of 3 m each, the lowest one on the bed. */
export interface Tower extends Rect {
  readonly floors: number;
  /** From this floor on the tower stands back by `inset` on all sides. */
  readonly setback?: {readonly floor: number; readonly inset: number};
  /** What share of its height is left once the city is dead. */
  readonly left: number;
}

export interface Sign {
  /** The middle of the sign. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly height: number;
  /** Which of the eight painted signs. */
  readonly art: number;
  /** Whether it stands out from the wall, across the street, or lies flat on it. */
  readonly blade: boolean;
}

export const FLOOR = 3;
/** The height of the drowned street. */
export const BED = -3.2;

/** Half the width of the avenue. */
export const AVENUE = 9;

/** Where there is water: the streets and the square. They overlap where they meet. */
export const CANALS: readonly Rect[] = [
  {x0: -AVENUE, x1: AVENUE, z0: -132, z1: 60}, // the avenue
  {x0: -54, x1: AVENUE, z0: -132, z1: -118}, // the north street
  {x0: -54, x1: -42, z0: -132, z1: 60}, // the west canal
  {x0: -54, x1: AVENUE, z0: 46, z1: 60}, // the south street
  {x0: AVENUE - 4, x1: 48, z0: -72, z1: -34}, // the square
];

/** The boat lift stands in the avenue: a trough of steel one drives into. */
export const LIFT: Rect = {x0: -5.6, x1: 5.6, z0: 14, z1: 32};

/** The way of the autopilot, once around the block. It ends where it begins. */
export const LAP: readonly (readonly [x: number, z: number])[] = [
  [0, 23],
  [0, 4],
  [-2, -16],
  [-1, -30],
  [4, -42],
  [15, -48],
  [27, -53],
  [16, -59],
  [4, -65],
  [-2, -77],
  [-2, -92],
  [-2, -112],
  [-14, -125],
  [-36, -125],
  [-48, -114],
  [-48, -84],
  [-48, -40],
  [-48, 10],
  [-47, 42],
  [-36, 53],
  [-14, 53],
  [-1, 46],
];

export const TOWERS: readonly Tower[] = [
  // the west side of the avenue
  {x0: -42, x1: -9, z0: 24, z1: 45, floors: 14, left: 0.45},
  {x0: -42, x1: -9, z0: 3, z1: 21, floors: 19, setback: {floor: 9, inset: 3}, left: 0.36},
  {x0: -42, x1: -9, z0: -21, z1: 0, floors: 13, left: 0.52},
  {x0: -42, x1: -9, z0: -42, z1: -24, floors: 24, setback: {floor: 14, inset: 3}, left: 0.32},
  {x0: -42, x1: -9, z0: -66, z1: -45, floors: 11, left: 0.5},
  {x0: -42, x1: -9, z0: -90, z1: -69, floors: 20, setback: {floor: 8, inset: 3}, left: 0.43},
  {x0: -42, x1: -9, z0: -117, z1: -93, floors: 15, left: 0.36},
  // the east side, open at the square
  {x0: 9, x1: 33, z0: 36, z1: 60, floors: 17, setback: {floor: 10, inset: 3}, left: 0.4},
  {x0: 9, x1: 30, z0: 9, z1: 33, floors: 12, left: 0.5},
  {x0: 9, x1: 36, z0: -12, z1: 6, floors: 22, setback: {floor: 12, inset: 3}, left: 0.36},
  {x0: 9, x1: 33, z0: -33, z1: -15, floors: 14, left: 0.43},
  {x0: 9, x1: 33, z0: -94, z1: -73, floors: 18, setback: {floor: 7, inset: 3}, left: 0.36},
  {x0: 9, x1: 36, z0: -118, z1: -97, floors: 12, left: 0.47},
  {x0: 9, x1: 30, z0: -145, z1: -121, floors: 21, left: 0.3},
  // around the square
  {x0: 49, x1: 70, z0: -54, z1: -33, floors: 13, left: 0.6},
  {x0: 49, x1: 70, z0: -78, z1: -57, floors: 19, left: 0.48},
  {x0: 36, x1: 60, z0: -33, z1: -12, floors: 10, left: 0.7},
  {x0: 36, x1: 48, z0: -94, z1: -73, floors: 15, left: 0.55},
  // the west bank
  {x0: -78, x1: -54, z0: 36, z1: 60, floors: 11, left: 0.7},
  {x0: -75, x1: -54, z0: 9, z1: 33, floors: 16, left: 0.5},
  {x0: -78, x1: -54, z0: -18, z1: 6, floors: 12, left: 0.66},
  {x0: -75, x1: -54, z0: -42, z1: -21, floors: 21, setback: {floor: 10, inset: 3}, left: 0.45},
  {x0: -78, x1: -54, z0: -69, z1: -45, floors: 13, left: 0.6},
  {x0: -75, x1: -54, z0: -96, z1: -72, floors: 17, left: 0.52},
  {x0: -78, x1: -54, z0: -132, z1: -99, floors: 12, left: 0.7},
  // beyond the streets at both ends, low enough for the sky over the avenue
  {x0: -57, x1: -30, z0: -160, z1: -133, floors: 17, left: 0.5},
  {x0: -27, x1: -12, z0: -157, z1: -133, floors: 9, left: 0.7},
  {x0: 12, x1: 36, z0: -175, z1: -148, floors: 12, left: 0.6},
  {x0: -30, x1: -6, z0: 61, z1: 82, floors: 13, left: 0.6},
  {x0: -3, x1: 24, z0: 61, z1: 85, floors: 18, left: 0.5},
  {x0: -60, x1: -33, z0: 61, z1: 85, floors: 16, left: 0.55},
];

const sign = (x: number, y: number, z: number, height: number, art: number, blade = true): Sign => ({
  x,
  y,
  z,
  height,
  art,
  blade,
});

/** The neon of the first age. A blade is seen from the boat, which goes along the wall it stands out from. */
export const SIGNS: readonly Sign[] = [
  // the avenue, from south to north
  sign(-7.6, 11, 33, 13, 2),
  sign(7.5, 9, 27, 9, 1),
  sign(-7.5, 9.5, 9, 14, 0),
  sign(7.6, 12, 2.5, 16, 2),
  sign(-7.7, 7.5, -5, 9, 1),
  sign(7.7, 7.5, -9, 9.5, 3),
  sign(-7.4, 13, -19, 14, 5),
  sign(7.6, 11.5, -22, 13, 0),
  sign(-7.5, 8.5, -30, 11, 6),
  sign(-7.6, 15, -39, 16, 3),
  sign(7.7, 9, -31, 9, 4),
  sign(-7.7, 8, -50, 10, 4),
  sign(-7.6, 12, -62, 13, 2),
  sign(-7.5, 9, -74, 11, 0),
  sign(7.5, 10.5, -76, 13, 6),
  sign(7.6, 15, -89, 16, 5),
  sign(-7.6, 14, -86, 15, 7),
  sign(-7.7, 9, -99, 10, 1),
  sign(7.6, 9, -103, 12, 0),
  sign(-7.5, 12, -112, 14, 2),
  sign(7.6, 13, -127, 15, 3),
  // the square
  sign(48.7, 12, -40, 14, 2, false),
  sign(48.7, 13, -66, 16, 0, false),
  // the west canal
  sign(-52.6, 9, 40, 12, 3),
  sign(-52.6, 11, 14, 13, 0),
  sign(-43.4, 8, -10, 10, 2),
  sign(-52.6, 9.5, -8, 11, 1),
  sign(-52.6, 13, -33, 15, 5),
  sign(-43.4, 9, -55, 11, 4),
  sign(-52.6, 9, -60, 11, 7),
  sign(-52.6, 11, -85, 13, 2),
  sign(-43.4, 10, -104, 12, 6),
  sign(-52.6, 8, -110, 10, 0),
];

/** Bridges across the avenue and the west canal, at the height of a floor. */
export const BRIDGES: readonly {readonly x0: number; readonly x1: number; readonly y: number; readonly z: number}[] = [
  {x0: -9, x1: 9, y: 11.8, z: -14},
  {x0: -9, x1: 9, y: 20.8, z: -27},
  {x0: -9, x1: 9, y: 8.8, z: -82},
  {x0: -9, x1: 9, y: 17.8, z: -106},
  {x0: -54, x1: -42, y: 11.8, z: -12},
  {x0: -54, x1: -42, y: 14.8, z: -58},
  {x0: -54, x1: -42, y: 8.8, z: -96},
];

/** The barrier that ends the avenue in the north: over it one sees the skyline, and no boat gets past it. */
export const BARRIER: Rect & {readonly top: number} = {x0: -12, x1: 9, z0: -134.5, z1: -132.2, top: 2.3};

const smoothstep = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The numbers of the ground, read by {@link bedAt} and by its twin in nodes, `bedNode()`. */
export const GROUND = {
  /** where the square begins to rise, where it is highest, and by how much */
  bank: [17, 46, 4.5],
  /** the bank ends at the square, north and south */
  ends: [-75, -69, -37, -31],
  silt: 0.22,
} as const;

/** The height of the ground: the drowned street, silted up here and there, and the square, which rises to a beach. */
export function bedAt(x: number, z: number): number {
  const {bank, ends, silt} = GROUND;
  const wide = smoothstep(ends[0], ends[1], z) * (1 - smoothstep(ends[2], ends[3], z));
  const dunes = Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.23 - x * 0.11);
  return BED + smoothstep(bank[0], bank[1], x) * wide * bank[2] + dunes * silt;
}

/** The nearest place to (`x`, `z`) where a boat of the given radius does not touch a wall. */
export function keepOffWalls(x: number, z: number, radius: number): [x: number, z: number] {
  let best: [number, number] = [x, z];
  let least = Number.POSITIVE_INFINITY;
  for (const {x0, z0, x1, z1} of CANALS) {
    const nx = Math.min(x1 - radius, Math.max(x0 + radius, x));
    const nz = Math.min(z1 - radius, Math.max(z0 + radius, z));
    const away = (nx - x) ** 2 + (nz - z) ** 2;
    if (away < least) {
      least = away;
      best = [nx, nz];
    }
  }
  return best;
}

/** Whether (`x`, `z`) lies in a rectangle, `margin` away from its sides. */
export const inside = ({x0, z0, x1, z1}: Rect, x: number, z: number, margin = 0): boolean =>
  x >= x0 + margin && x <= x1 - margin && z >= z0 + margin && z <= z1 - margin;
