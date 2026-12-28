/** the side of a square of the world, in metres: what `ObjectSquares` sets down and takes back in one */
export const SQUARE = 80;
/** a highway runs along Z in every so many columns of squares, and a crossroad along X in every so many rows */
export const [HIGHWAY_EVERY, CROSSROAD_EVERY] = [8, 12];
/** the row of the first crossroad: well ahead of the start */
export const CROSSROAD_ROW = 6;
/** half the width of the asphalt */
export const ASPHALT = 7;

const wrapped = (value: number, period: number): number => ((value % period) + period) % period;

export const isHighway = (col: number): boolean => wrapped(col, HIGHWAY_EVERY) === 0;
export const isCrossroad = (row: number): boolean => wrapped(row, CROSSROAD_EVERY) === CROSSROAD_ROW;

/** The middle line of the highway nearest to `x`. */
export function highwayAt(x: number): number {
  const apart = HIGHWAY_EVERY * SQUARE;
  return Math.round((x - SQUARE / 2) / apart) * apart + SQUARE / 2;
}

/** The middle line of the crossroad nearest to `z`. */
export function crossroadAt(z: number): number {
  const apart = CROSSROAD_EVERY * SQUARE;
  const first = (CROSSROAD_ROW + 0.5) * SQUARE;
  return Math.round((z - first) / apart) * apart + first;
}

/** How far a place lies from the middle of the nearest road. */
export const offRoad = (x: number, z: number): number => Math.min(Math.abs(x - highwayAt(x)), Math.abs(z - crossroadAt(z)));

// ── the telephone line ──

/** metres from pole to pole, two to a square, and from the middle of the highway */
export const [POLE_EVERY, POLE_ASIDE] = [SQUARE / 2, 11.5];

export interface Pole {
  x: number;
  z: number;
  /** how far it leans over: towards the road and along it, in radians */
  leanX: number;
  leanZ: number;
}

/** a random number of a pole and a wire, from 0 up to 1, worked out from its place alone */
function hash(seed: number, x: number, index: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(Math.round(x), 0xc2b2ae35) ^ Math.imul(index, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * The pole number `index` of the line along the highway at `highway`. A wire hangs between two poles that may stand in
 * two squares, and either may be made first: so a pole follows from its number and not from the dice of its square.
 */
export function poleAt(seed: number, highway: number, index: number): Pole {
  const lean = hash(seed, highway, index * 3);
  return {
    x: highway + POLE_ASIDE + 0.8 * (hash(seed, highway, index * 3 + 1) - 0.5),
    z: (index + 0.5) * POLE_EVERY,
    leanX: (lean - 0.5) * (lean > 0.8 ? 0.5 : 0.14),
    leanZ: (hash(seed, highway, index * 3 + 2) - 0.5) * 0.12,
  };
}
