// What a level is built of, drawn as vectors and then set in hard pixels: the tiles on a grid of 64, and
// the bursts of a fight.
import sharp from 'sharp';
import {hex, Img, Rng} from '../lib/image.mjs';
import {quantize} from './dye.mjs';

export const TILE = 64;

const INK = '#0a0a12';
const PAPER = '#f4f1e8';
const NIGHT = '#160a3a';
const VIOLET = '#2d12a0';
const MAGENTA = '#ff2bd0';
const CYAN = '#19e3ff';
const YELLOW = '#ffd400';
const ORANGE = '#ff8a00';
const RED = '#ff0a3c';
const ACID = '#c8ff00';
const PALETTE = [
  INK,
  PAPER,
  NIGHT,
  '#23107a',
  VIOLET,
  '#4a2ad8',
  MAGENTA,
  '#a01cc0',
  CYAN,
  '#0a86a8',
  YELLOW,
  ORANGE,
  RED,
  ACID,
].map(hex);

/** @param {string} body @param {number} width @param {number} height @returns {Promise<Img>} */
async function vector(body, width, height) {
  // drawn at four times the size: the edge of a line falls on the pixel it covers most of
  const {data, info} = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 4}" height="${height * 4}" viewBox="0 0 ${width} ${height}">${body}</svg>`,
    ),
  )
    .resize({width, height, kernel: 'cubic'})
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});
  const img = new Img(info.width, info.height);
  img.data.set(data);
  return quantize(img, PALETTE);
}

const rect = (
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {number} */ w,
  /** @type {number} */ h,
  /** @type {string} */ fill,
) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const path = (/** @type {string} */ d, /** @type {string} */ fill, stroke = INK, width = 3) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;

// the street: a lit curb, paint running down from it, and concrete that goes on below
const curb = rect(0, 0, 64, 64, NIGHT) + rect(0, 14, 64, 3, INK) + rect(0, 3, 64, 11, MAGENTA) + rect(0, 0, 64, 3, PAPER);
const drips = (/** @type {[number, number, number][]} */ list) =>
  list.map(([x, w, length]) => path(`M${x} 12v${length}a${w / 2} ${w / 2} 0 0 0 ${w} 0v-${length}z`, MAGENTA, INK, 2)).join('') +
  rect(0, 3, 64, 11, MAGENTA) +
  rect(0, 0, 64, 3, PAPER);
const joint = rect(0, 62, 64, 2, INK);
const wallLeft = rect(0, 0, 4, 64, INK) + rect(4, 3, 3, 61, '#4a2ad8');
const wallRight = rect(60, 0, 4, 64, INK) + rect(57, 3, 3, 61, '#23107a');
const slab =
  rect(0, 0, 64, 64, NIGHT) + joint + rect(31, 0, 2, 62, INK) + rect(33, 0, 2, 62, '#23107a') + rect(0, 0, 64, 2, '#23107a');

const beam = (/** @type {string} */ ends) =>
  rect(0, 0, 64, 30, INK) +
  rect(0, 3, 64, 5, PAPER) +
  rect(0, 10, 64, 14, YELLOW) +
  [-16, 0, 16, 32, 48, 64].map((x) => `<path d="M${x} 24l12-14h8l-12 14z" fill="${INK}"/>`).join('') +
  ends;

/** The sheet, row by row, four tiles a row: tile ids count from 1 at the top left. @type {[name: string, body: string][]} */
export const TILES = [
  [
    'street-left',
    curb +
      drips([
        [12, 8, 14],
        [40, 6, 6],
      ]) +
      wallLeft +
      joint,
  ],
  [
    'street',
    curb +
      drips([
        [10, 7, 10],
        [22, 9, 26],
        [48, 6, 5],
      ]) +
      joint,
  ],
  ['street-tag', curb + drips([[50, 7, 16]]) + path('M10 50l8-22 8 14 6-18 6 20 8-16 6 24', 'none', CYAN, 5) + joint],
  [
    'street-right',
    curb +
      drips([
        [20, 7, 8],
        [44, 9, 20],
      ]) +
      wallRight +
      joint,
  ],
  ['wall-left', slab + wallLeft],
  ['wall', slab],
  [
    'wall-pipes',
    slab +
      rect(0, 18, 64, 12, INK) +
      rect(0, 20, 64, 4, CYAN) +
      rect(0, 24, 64, 4, '#0a86a8') +
      rect(26, 14, 12, 20, INK) +
      rect(29, 17, 6, 14, CYAN),
  ],
  ['wall-right', slab + wallRight],
  ['beam-left', beam(rect(0, 0, 5, 30, INK) + rect(5, 3, 3, 24, RED))],
  ['beam', beam('')],
  ['beam-right', beam(rect(59, 0, 5, 30, INK) + rect(56, 3, 3, 24, RED))],
  [
    'scaffold',
    path('M12 0V64M52 0V64', 'none', INK, 10) +
      path('M12 0V64M52 0V64', 'none', VIOLET, 5) +
      path('M12 4L52 60M52 4L12 60', 'none', INK, 7) +
      path('M12 4L52 60M52 4L12 60', 'none', '#4a2ad8', 3),
  ],
  [
    'crate',
    rect(0, 0, 64, 64, INK) +
      rect(3, 3, 58, 58, RED) +
      rect(3, 3, 58, 6, '#ff2bd0') +
      rect(9, 14, 46, 41, INK) +
      rect(12, 17, 40, 35, ORANGE) +
      path('M20 24l12 11-12 11M32 24l12 11-12 11', 'none', INK, 6),
  ],
  [
    'crate-tag',
    rect(0, 0, 64, 64, INK) +
      rect(3, 3, 58, 58, '#4a2ad8') +
      rect(3, 3, 58, 6, CYAN) +
      rect(9, 14, 46, 41, INK) +
      rect(12, 17, 40, 35, ACID) +
      path('M20 28a4 4 0 1 1 8 0a4 4 0 1 1-8 0M37 28a4 4 0 1 1 8 0a4 4 0 1 1-8 0', INK) +
      path('M18 40l5 5 5-5 5 5 5-5 5 5 4-5', 'none', INK, 4),
  ],
  [
    'fence',
    path('M0 6H64', 'none', INK, 7) +
      path('M0 6H64', 'none', '#8f7bff', 3) +
      path(
        'M0 8L56 64M24 8L64 48M48 8L64 24M0 32L32 64M0 56L8 64M64 8L8 64M40 8L0 48M16 8L0 24M64 32L32 64M64 56L56 64',
        'none',
        INK,
        3,
      ),
  ],
  [
    'sign',
    rect(0, 6, 64, 52, INK) +
      rect(4, 10, 56, 44, CYAN) +
      rect(8, 14, 48, 36, NIGHT) +
      path('M16 42V22l10 14 10-14v20M44 22v20', 'none', MAGENTA, 6),
  ],
];

/** @returns {Promise<Img>} the tiles, four to a row, edge to edge */
export async function tileSheet() {
  const sheet = new Img(4 * TILE, (TILES.length / 4) * TILE);
  for (const [i, [, body]] of TILES.entries()) {
    sheet.blit(await vector(body, TILE, TILE), (i % 4) * TILE, Math.floor(i / 4) * TILE);
  }
  return sheet;
}

/** A star of `spikes` cut by hand. @param {number} c its middle @param {number} outer @param {number} inner @param {number} spikes @param {Rng} rng */
function star(c, outer, inner, spikes, rng) {
  let d = '';
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer * rng.range(0.72, 1) : inner * rng.range(0.85, 1.15);
    const a = (i / (spikes * 2)) * 2 * Math.PI + rng.range(-0.08, 0.08);
    d += `${i === 0 ? 'M' : 'L'}${(c + Math.cos(a) * r).toFixed(1)} ${(c + Math.sin(a) * r).toFixed(1)}`;
  }
  return `${d}Z`;
}

/** @returns {Promise<{name: string, img: Img}[]>} the bursts of a strike and the dust of a landing, frame by frame */
export async function bursts() {
  const rng = new Rng(11);
  const size = 160;
  const c = size / 2;
  /** @type {[string, string][]} */
  const frames = [
    ['burst-0', path(star(c, 46, 18, 9, rng), PAPER, INK, 5)],
    ['burst-1', path(star(c, 76, 34, 11, rng), YELLOW, INK, 5) + path(star(c, 44, 18, 9, rng), PAPER, RED, 4)],
    ['burst-2', path(star(c, 77, 46, 12, rng), RED, INK, 5) + path(star(c, 56, 30, 10, rng), YELLOW, INK, 3)],
    [
      'burst-3',
      Array.from({length: 11}, (_, i) => {
        const a = (i / 11) * 2 * Math.PI + rng.range(-0.15, 0.15);
        const [near, far] = [rng.range(48, 58), rng.range(66, 77)];
        return (
          path(
            `M${c + Math.cos(a) * near} ${c + Math.sin(a) * near}L${c + Math.cos(a) * far} ${c + Math.sin(a) * far}`,
            'none',
            INK,
            9,
          ) +
          path(
            `M${c + Math.cos(a) * near} ${c + Math.sin(a) * near}L${c + Math.cos(a) * far} ${c + Math.sin(a) * far}`,
            'none',
            i % 2 ? YELLOW : MAGENTA,
            4,
          )
        );
      }).join(''),
    ],
  ];
  const puff = (/** @type {[number, number, number][]} */ balls) =>
    balls.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + 3}" fill="${INK}"/>`).join('') +
    balls
      .map(
        ([x, y, r]) =>
          `<circle cx="${x}" cy="${y}" r="${r}" fill="#a01cc0"/><circle cx="${x - r * 0.18}" cy="${y - r * 0.22}" r="${r * 0.78}" fill="${PAPER}"/>`,
      )
      .join('');
  const dust = [
    [
      'dust-0',
      puff([
        [36, 38, 8],
        [58, 38, 9],
        [80, 38, 8],
      ]),
    ],
    [
      'dust-1',
      puff([
        [20, 36, 10],
        [44, 32, 9],
        [74, 33, 10],
        [98, 37, 9],
      ]),
    ],
    [
      'dust-2',
      puff([
        [12, 30, 6],
        [36, 24, 5],
        [84, 23, 6],
        [108, 30, 5],
      ]),
    ],
  ];
  return [
    ...(await Promise.all(frames.map(async ([name, body]) => ({name, img: await vector(body, size, size)})))),
    ...(await Promise.all(dust.map(async ([name, body]) => ({name, img: await vector(body, 120, 50)})))),
  ];
}
