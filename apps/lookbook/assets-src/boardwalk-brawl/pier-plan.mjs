// The plan of the pier: how high its deck stands in every column and which planks are missing. The
// one place the level is written down; pier.mjs paints it into tiles and hands both to the game.

/** The size of a tile, and the width of a column, in units. */
export const TILE = 64;
/** How deep the deck is, from its front edge to the railing. */
export const DEPTH = 256;
/** How far a point moves to the right per unit it lies deeper: the slant of every seam and edge. */
export const SHEAR = 0.5;

/** @typedef {{height: number, holes: [number, number][]}} Column holes: from and to, in units of depth */

/** @type {[count: number, height: number, holes?: [number, number][]][]} */
const RUNS = [
  // the gate and the first squad
  [34, 0],
  // the front planks are gone, then all of them
  [3, 0, [[0, 128]]],
  [5, 0],
  [3, 0, [[0, DEPTH]]],
  [5, 0],
  // the stairs to the deck of the carousel
  [1, 32],
  [1, 64],
  [1, 96],
  [18, 128],
  // two ledges up to the station of the coaster
  [4, 192],
  [6, 256],
  // a catwalk with nothing on either side, and a gap in it
  [
    4,
    256,
    [
      [0, 64],
      [192, DEPTH],
    ],
  ],
  [2, 256, [[0, DEPTH]]],
  [
    3,
    256,
    [
      [0, 64],
      [192, DEPTH],
    ],
  ],
  [15, 256],
  // down again
  [9, 128],
  [3, 128, [[0, DEPTH]]],
  [6, 128],
  [1, 96],
  [1, 64],
  [1, 32],
  // the breather, and the square before the wheel
  [46, 0],
];

/** @type {Column[]} */
export const COLUMNS = RUNS.flatMap(([count, height, holes = []]) => Array.from({length: count}, () => ({height, holes})));
