// The fighter: painted frame by frame (`raw/fighter/`, recorded in `raw/source.json`), dyed in the
// colours of the site and laid out as an Aseprite sheet. Her idle is one painting that breathes.
import path from 'node:path';
import {hex, Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {dyed, edged, quantize, ramp} from './dye.mjs';

const RAW = path.join(ASSETS_SRC, 'platformer/raw/fighter');

/** Pixels of the sheet per pixel of a painting. */
const SCALE = 0.34;
/** The canvas of a frame, and the pixel her feet stand on. */
export const CANVAS = {w: 384, h: 304};
export const PIVOT = {x: 176, y: 295};
// how high above the ground the hips of a frame in the air lie: a little higher than as she runs, so that
// a stretched leg stays inside the canvas
const HIPS = 130;

// apps/lookbook/src/styles/skin.css
const INK = '#0a0a12';
const PAPER = '#f4f1e8';

const JACKET = ramp([
  [0, INK],
  [0.3, INK],
  [0.55, '#d97a00'],
  [0.8, '#ffd400'],
  [1, '#ffd400'],
]);
const HAIR = ramp([
  [0, INK],
  [0.35, INK],
  [0.65, '#c22a10'],
  [0.95, '#ff6a1a'],
  [1, '#ff8a00'],
]);
const RIBBON = ramp([
  [0, INK],
  [0.3, INK],
  [0.6, '#a80030'],
  [0.85, '#ff0a3c'],
  [1, '#ff3d64'],
]);
const SHOES = ramp([
  [0, INK],
  [0.2, INK],
  [0.4, '#0a86a8'],
  [0.6, '#19e3ff'],
  [1, '#c4f8ff'],
]);
// the gray of the pants and the white of paint, wraps and skin
const GRAY = ramp([
  [0, INK],
  [0.12, INK],
  [0.26, '#2d12a0'],
  [0.4, '#4a2ad8'],
  [0.62, '#8f7bff'],
  [0.85, PAPER],
  [1, '#ffffff'],
]);

const PALETTE = [
  ...[INK, '#1c0f4a', '#2d12a0', '#4a2ad8', '#8f7bff', '#c9c2f0', PAPER, '#ffffff'],
  ...['#7a4300', '#d97a00', '#ffd400', '#6e1410', '#c22a10', '#ff6a1a', '#ff8a00'],
  ...['#5a0020', '#a80030', '#ff0a3c', '#ff3d64', '#0a4a62', '#0a86a8', '#19e3ff', '#c4f8ff'],
].map(hex);

/** @param {import('./dye.mjs').Measured} color */
function rampOf({hue, saturation, value}) {
  if (saturation < 0.22 || value < 0.16) return GRAY;
  if (hue >= 40 && hue < 75) return JACKET;
  if (hue >= 13 && hue < 40) return HAIR;
  if (hue < 13 || hue > 330) return RIBBON;
  if (hue > 150 && hue < 215) return SHOES;
  return GRAY;
}

/**
 * A painting: where her hips are in it, from the skeleton it was painted after, and whether she is
 * in the air — then the hips hold their height, else her lowest pixel stands on the ground.
 * @typedef {{hips: [number, number], air?: boolean}} Painting
 */

/** @type {Record<string, Painting>} */
const PAINTINGS = {
  'idle-0': {hips: [479, 561]},
  'run-0': {hips: [479, 587]},
  'run-1': {hips: [479, 554]},
  'run-2': {hips: [479, 534]},
  'run-3': {hips: [479, 558], air: true},
  'run-4': {hips: [479, 587]},
  'run-5': {hips: [479, 554]},
  'run-6': {hips: [479, 534]},
  'run-7': {hips: [479, 558], air: true},
  'punch-0': {hips: [479, 561]},
  'punch-1': {hips: [492, 575]},
  'kick-0': {hips: [479, 524]},
  'kick-1': {hips: [479, 523]},
  'kick-2': {hips: [479, 523]},
  'kick-4': {hips: [479, 523]},
  'flying-kick-0': {hips: [479, 629]},
  'flying-kick-1': {hips: [479, 445], air: true},
  'flying-kick-2': {hips: [479, 530], air: true},
  'flying-kick-3': {hips: [479, 596], air: true},
  'flying-kick-5': {hips: [479, 497], air: true},
  'jump-0': {hips: [479, 422], air: true},
  'fall-0': {hips: [479, 436], air: true},
  'land-0': {hips: [479, 638]},
  'hit-0': {hips: [479, 538]},
  'hit-1': {hips: [479, 557]},
  'win-0': {hips: [479, 524]},
};

/** @typedef {{painting: string, breath?: number}} Pose `breath` from 0 to 1 goes once through a breath */

const breathing = 8;

/** @type {{name: string, direction: 'forward', repeat?: number, color: string, frames: [Pose, number][]}[]} */
export const ANIMATIONS = [
  {
    name: 'idle',
    direction: 'forward',
    color: '#19e3ffff',
    frames: Array.from({length: breathing}, (_, i) => [{painting: 'idle-0', breath: i / breathing}, 90]),
  },
  {
    name: 'run',
    direction: 'forward',
    color: '#c8ff00ff',
    frames: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [{painting: `run-${i}`}, 70]),
  },
  {name: 'jump', direction: 'forward', color: '#ff8a00ff', frames: [[{painting: 'jump-0'}, 100]]},
  {name: 'fall', direction: 'forward', color: '#ff8a00ff', frames: [[{painting: 'fall-0'}, 100]]},
  {name: 'land', direction: 'forward', repeat: 1, color: '#ff8a00ff', frames: [[{painting: 'land-0'}, 110]]},
  {
    name: 'punch',
    direction: 'forward',
    repeat: 1,
    color: '#ff0a3cff',
    frames: [
      [{painting: 'punch-0'}, 60],
      [{painting: 'punch-1'}, 170],
      [{painting: 'punch-0'}, 80],
    ],
  },
  {
    name: 'kick',
    direction: 'forward',
    repeat: 1,
    color: '#ff0a3cff',
    frames: [
      [{painting: 'kick-0'}, 60],
      [{painting: 'kick-1'}, 50],
      [{painting: 'kick-2'}, 250],
      [{painting: 'kick-4'}, 70],
      [{painting: 'kick-0'}, 60],
    ],
  },
  {
    name: 'flying-kick',
    direction: 'forward',
    repeat: 1,
    color: '#ff0a3cff',
    frames: [
      [{painting: 'flying-kick-0'}, 80],
      [{painting: 'flying-kick-1'}, 70],
      [{painting: 'flying-kick-2'}, 70],
      [{painting: 'flying-kick-3'}, 360],
      [{painting: 'flying-kick-5'}, 100],
      [{painting: 'land-0'}, 100],
    ],
  },
  {
    name: 'hit',
    direction: 'forward',
    repeat: 1,
    color: '#ff2bd0ff',
    frames: [
      [{painting: 'hit-0'}, 90],
      [{painting: 'hit-1'}, 210],
    ],
  },
  {name: 'win', direction: 'forward', color: '#ffd400ff', frames: [[{painting: 'win-0'}, 100]]},
];

/**
 * A breath: the feet stay, everything above the knees sinks and rises, and what is behind her — hair,
 * ribbon — sways a beat later.
 * @param {number} phase 0 … 1
 * @param {Painting} painting
 * @returns {(x: number, y: number) => [number, number]}
 */
function breathe(phase, {hips: [hipX, hipY]}) {
  const wave = (/** @type {number} */ late) => Math.sin((phase - late) * 2 * Math.PI);
  return (x, y) => {
    // 0 at the ankles, 1 from the hips up
    const share = Math.min(1, Math.max(0, (hipY + 300 - y) / 300));
    const behind = Math.min(1, Math.max(0, (hipX - 40 - x) / 260));
    return [x + 9 * behind * wave(0.3), y - 9 * share * wave(0) - 10 * behind * wave(0.2)];
  };
}

/** @param {Pose} pose @returns {Promise<Img>} */
export async function drawFighter({painting: name, breath}) {
  const painting = PAINTINGS[name];
  const warp = breath === undefined ? undefined : breathe(breath, painting);
  const small = quantize(await dyed(path.join(RAW, `${name}.webp`), rampOf, SCALE, warp), PALETTE);
  const box = small.opaqueBounds();
  if (!box) throw new Error(`platformer: the painting ${name} is empty`);
  const left = PIVOT.x - Math.round(painting.hips[0] * SCALE);
  // the edge of paper lies below her soles
  const top = PIVOT.y - 1 - (painting.air ? HIPS + Math.round(painting.hips[1] * SCALE) : box.y + box.h);
  const canvas = new Img(CANVAS.w, CANVAS.h);
  canvas.blit(small, left, top);
  return edged(canvas, hex(PAPER), 2);
}
