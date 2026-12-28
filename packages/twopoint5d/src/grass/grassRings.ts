/**
 * How the blades are laid out around the camera. Every length in here is in blade heights.
 *
 * The ground is cut into cells of one size, and every cell holds the same blades, each with a rank: how thick the grass
 * has to stand for the blade to be there. A ring is a size of patch, cells by the square of a power of 3, whose
 * geometry holds the first ranks of all its cells. So a blade keeps its place and its look whichever ring draws it, and
 * a patch may pass from one ring to the next without a blade that jumps.
 */

/** The side of a cell. */
export const CELL = 8;

/** The density at `d` is `(1 + d / FALL)^-POWER` of that at the feet. */
export const FALL = 13;
export const POWER = 1.75;

/** The share of the blades that stand at the distance `d`, of those at the feet. */
export const shareAt = (d: number): number => (1 + d / FALL) ** -POWER;

/** Where the second ring may begin; each ring after it begins three times as far. */
const FIRST = 19;

/** The pieces a blade bends in, from ring to ring; the last number goes on. */
const PIECES = [5, 3, 3, 2] as const;

/** One ring: patches of one size, and what they draw. */
export interface GrassRing {
  /** The cells along the side of a patch: 1, 3, 9 … */
  readonly cells: number;
  /** The nearest distance at which a patch of the ring may lie. */
  readonly from: number;
  /** The blades of a cell that a patch holds: the most that stand at `from`. */
  readonly ranks: number;
  readonly pieces: number;
}

/** The blades of a cell where the grass stands thickest. */
export const bladesPerCell = (density: number): number => Math.max(1, Math.round(density * CELL * CELL));

/** The rings of a field, from the feet out to `reach`. A blade with a seed head, `heads`, keeps 3 pieces: of 2 no head can be made. */
export function grassRings(reach: number, density: number, heads = false): GrassRing[] {
  const blades = bladesPerCell(density);
  const rings: GrassRing[] = [];
  // a ring that would begin in the outer half of the reach saves less than its blades weigh
  for (let from = 0, cells = 1; from === 0 || from < reach / 2; from = from === 0 ? FIRST : from * 3, cells *= 3) {
    rings.push({
      cells,
      from,
      ranks: Math.ceil(blades * shareAt(from)),
      pieces: Math.max(PIECES[Math.min(rings.length, PIECES.length - 1)]!, heads ? 3 : 2),
    });
  }
  return rings;
}

/** The blades the geometries of the rings hold. */
export const bladesOf = (rings: readonly GrassRing[]): number =>
  rings.reduce((sum, {cells, ranks}) => sum + cells * cells * ranks, 0);
