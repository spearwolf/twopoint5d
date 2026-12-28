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

/**
 * The poles of a square along the highway at `highway`, out of the dice of that square. A wire hangs between two poles
 * that may stand in two squares, and either may be made first: so the other square's poles are asked for the same way,
 * with `ObjectSquares#randomOf()`.
 */
export function polesOf(highway: number, row: number, random: () => number): Pole[] {
  return Array.from({length: SQUARE / POLE_EVERY}, (_, i) => {
    const lean = random();
    return {
      x: highway + POLE_ASIDE + 0.8 * (random() - 0.5),
      z: row * SQUARE + (i + 0.5) * POLE_EVERY,
      leanX: (lean - 0.5) * (lean > 0.8 ? 0.5 : 0.14),
      leanZ: (random() - 0.5) * 0.12,
    };
  });
}
