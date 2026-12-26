// The pier as tiles: every pixel of the level is looked up along its line of sight through the plan —
// a deck seen from above, faces seen from the front, the edges into the depth slanting to the right —,
// the picture is cut into tiles, and every tile that comes out twice is kept once.
import {Img} from '../lib/image.mjs';
import {COLUMNS, DEPTH, SHEAR, TILE} from './pier-plan.mjs';

/** @typedef {import('../lib/image.mjs').RGBA} RGBA */

/** The slab of the deck: beams under the planks. */
const SLAB = 44;
const RAIL = 76;
/** The lowest and the highest line of the picture, in units. */
const BOTTOM = -TILE * 5;
const TOP = TILE * 10;
/** The pattern of the planks repeats after this many units, a whole number of tiles. */
const PERIOD = 512;
/** Room around a tile in the set, filled with its own border: a filter that blends never meets a neighbour. */
export const PADDING = 2;

const CLEAR = /** @type {RGBA} */ ([0, 0, 0, 0]);

/** @param {number} v @param {number} n */
const mod = (v, n) => ((v % n) + n) % n;

/** @param {number} u */
const columnAt = (u) => COLUMNS[Math.min(COLUMNS.length - 1, Math.max(0, Math.floor(u / TILE)))];

/** The height of the deck at a point of the ground, or nothing over a hole.
 * @param {number} u @param {number} d */
function deckAt(u, d) {
  const column = columnAt(u);
  return column.holes.some(([from, to]) => d >= from && d < to) ? Number.NEGATIVE_INFINITY : column.height;
}

/** @param {Img} planks the deck, photographed from above */
export function paintPier(planks) {
  /** @param {Img} img @param {number} x @param {number} y @param {number} light @returns {RGBA} */
  const lit = (img, x, y, light) => {
    const [r, g, b] = img.get(mod(x, img.width), mod(y, img.height));
    return [Math.min(255, r * light * 1.04), Math.min(255, g * light * 0.93), Math.min(255, b * light * 0.9), 255];
  };

  /** The timber under the deck: the same planks, their grain along the pier. @param {number} x @param {number} y @param {number} light */
  const timber = (x, y, light) => lit(planks, y * 0.7, x, light * 0.72);

  /** White paint, worn down to the wood. @param {number} x @param {number} y @param {number} light @returns {RGBA} */
  const paint = (x, y, light) => {
    const [r, g, b] = planks.get(mod(x, planks.width), mod(y, planks.height));
    const worn = 0.72 + 0.28 * Math.min(1, (r + g + b) / 330);
    return [
      Math.min(255, (120 + r) * light * worn),
      Math.min(255, (108 + g) * light * worn),
      Math.min(255, (92 + b) * light * worn),
      255,
    ];
  };

  /** The planks from above. @param {number} u @param {number} d @param {number} height */
  const deck = (u, d, height) => {
    let light = 0.94 - 0.24 * (d / DEPTH);
    // the shade under the railing, and the worn front edge
    if (d > DEPTH - 34) light *= 0.72 + (0.28 * (DEPTH - d)) / 34;
    if (d < 5) light *= 1.3;
    // the shade at the foot of a step up, on either side
    const inColumn = mod(u, TILE);
    const up = deckAt(u + TILE, d) - height;
    if (up > 0) light *= 0.45 + 0.55 * Math.min(1, Math.max(0, TILE - inColumn - up * SHEAR) / 30);
    if (deckAt(u - TILE, d) > height) light *= 0.5 + 0.5 * Math.min(1, inColumn / 48);
    // the edge one jumps onto is painted
    if (inColumn < 7 && height - deckAt(u - TILE, d) > TILE / 2 && deckAt(u - TILE, d) >= 0)
      return paint(d * 2, u * 9, light * 0.85);
    return lit(planks, mod(u, PERIOD), d * 2, light);
  };

  /** What stands under the slab at the front: piles, and the braces between them. @param {number} u @param {number} y */
  const underneath = (u, y) => {
    const along = mod(u, 256);
    const inPile = along < 30;
    if (inPile) return timber(y, along * 4, 0.62 - 0.4 * Math.abs(along / 30 - 0.4));
    const brace = mod(y, 256);
    const onBrace = Math.abs(along - 30 - brace * (226 / 256)) < 8 || Math.abs(along - 256 + brace * (226 / 256)) < 8;
    if (onBrace) return timber(u, 20 + mod(y, 40), 0.36);
    return CLEAR;
  };

  /** The railing at the back, `above` units over the deck. @param {number} u @param {number} above */
  const railing = (u, above) => {
    const along = mod(u, TILE);
    if (above > RAIL - 10) return paint(above * 3, u, above > RAIL - 4 ? 0.98 : 0.66);
    if (along < 9) return paint(along * 3, above * 2, along < 3 ? 0.86 : 0.58);
    if (above > 34 && above < 41) return paint(above * 3, u, 0.6);
    return CLEAR;
  };

  /** @param {number} x @param {number} y @returns {RGBA} */
  const look = (x, y) => {
    let overHole = false;
    for (let d = 0; d < DEPTH; d++) {
      const u = x - d * SHEAR;
      const height = deckAt(u, d);
      const below = height - (y - d);
      if (below < 0) {
        overHole = height === Number.NEGATIVE_INFINITY;
        // planks are missing, not the piles
        if (overHole && d === 0 && y < columnAt(u).height - 2 * SLAB) return underneath(u, y);
        continue;
      }
      if (d === 0) return below < SLAB ? timber(u, 30 + below * 5, below < 3 ? 1.5 : 0.95 - below * 0.011) : underneath(u, y);
      if (below < 1) return deck(u, d, height);
      // the inside of a hole ends with the slab, and the sea shows under it; a ledge goes all the way down
      if (overHole && below >= SLAB) return CLEAR;
      return overHole ? timber(u, 40 + below * 5, 0.42) : timber(d * 2, 30 + mod(below, 44) * 5, 0.6);
    }
    const u = x - DEPTH * SHEAR;
    const height = deckAt(u, DEPTH - 1);
    const above = y - DEPTH - height;
    return above > 0 && above <= RAIL ? railing(u, above) : CLEAR;
  };

  const cols = COLUMNS.length;
  const rows = (TOP - BOTTOM) / TILE;
  /** @type {Map<string, number>} */
  const known = new Map();
  /** @type {Img[]} */
  const images = [];
  /** @type {number[]} */
  const tiles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const img = new Img(TILE, TILE);
      let clear = true;
      for (let j = 0; j < TILE; j++) {
        for (let i = 0; i < TILE; i++) {
          const pixel = look(col * TILE + i, TOP - row * TILE - j - 1);
          if (pixel[3] === 0) continue;
          clear = false;
          img.set(i, j, pixel);
        }
      }
      if (clear) {
        tiles.push(0);
        continue;
      }
      const key = Buffer.from(img.data).toString('latin1');
      let id = known.get(key);
      if (id === undefined) {
        images.push(img);
        id = images.length;
        known.set(key, id);
      }
      tiles.push(id);
    }
  }

  const cell = TILE + 2 * PADDING;
  const across = Math.floor(2048 / cell);
  const sheet = new Img(2048, Math.ceil(images.length / across) * cell);
  images.forEach((img, index) => {
    const left = (index % across) * cell;
    const top = Math.floor(index / across) * cell;
    for (let j = 0; j < cell; j++) {
      for (let i = 0; i < cell; i++) {
        const x = Math.min(TILE - 1, Math.max(0, i - PADDING));
        const y = Math.min(TILE - 1, Math.max(0, j - PADDING));
        sheet.set(left + i, top + j, img.get(x, y));
      }
    }
  });

  return {
    sheet,
    tileCount: images.length,
    // the grid of a Map2D whose rows run down: row -1 stands on y = 0
    level: {tile: TILE, depth: DEPTH, shear: SHEAR, top: -TOP / TILE, cols, rows, columns: COLUMNS, tiles},
  };
}
