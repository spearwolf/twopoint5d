// The bot: six paintings (`raw/bot/`), dyed in sixteen colours, which a palette swaps for others. What
// is painted white is armour, what is painted red its light.
import path from 'node:path';
import {hex, Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {dyed, edged, quantize, ramp} from './dye.mjs';

const RAW = path.join(ASSETS_SRC, 'platformer/raw/bot');

const SCALE = 0.34;
export const CANVAS = {w: 384, h: 304};
export const PIVOT = {x: 184, y: 295};

/** Row 0 is the source, what the sheet is painted in; entry i of every row paints the same part. */
export const VARIANTS = [
  //          ink        body, dark to light                 armour, dark to light                          light                              edge       eye        shine
  {
    name: 'white',
    colours: [
      '#0a0a12',
      '#1c1450',
      '#33307a',
      '#5c5aa8',
      '#8c86c8',
      '#b9b4e0',
      '#dcd8f2',
      '#ffffff',
      '#5a0020',
      '#a80030',
      '#ff0a3c',
      '#ff5a78',
      '#f4f1e8',
      '#ffd400',
      '#2a2060',
      '#c4f8ff',
    ],
  },
  {
    name: 'acid',
    colours: [
      '#0a0a12',
      '#1c1450',
      '#33307a',
      '#5c5aa8',
      '#3f6b00',
      '#6f9c00',
      '#a8e000',
      '#c8ff00',
      '#5a0a5e',
      '#a01cc0',
      '#ff2bd0',
      '#ff8adf',
      '#f4f1e8',
      '#ff8adf',
      '#2a2060',
      '#c4f8ff',
    ],
  },
  {
    name: 'cyan',
    colours: [
      '#0a0a12',
      '#1c1450',
      '#33307a',
      '#5c5aa8',
      '#0a4a8a',
      '#0a86a8',
      '#12b9ff',
      '#19e3ff',
      '#7a3200',
      '#c25a00',
      '#ff8a00',
      '#ffc46a',
      '#f4f1e8',
      '#ffd400',
      '#2a2060',
      '#ffffff',
    ],
  },
  {
    name: 'magenta',
    colours: [
      '#0a0a12',
      '#1c1450',
      '#33307a',
      '#5c5aa8',
      '#6a0a78',
      '#a01cc0',
      '#ff2bd0',
      '#ff7ae2',
      '#3f6b00',
      '#6f9c00',
      '#c8ff00',
      '#e6ff7a',
      '#f4f1e8',
      '#c8ff00',
      '#2a2060',
      '#c4f8ff',
    ],
  },
];

const SOURCE = VARIANTS[0].colours;

const GRAY = ramp([
  [0, SOURCE[0]],
  [0.12, SOURCE[0]],
  [0.24, SOURCE[2]],
  [0.36, SOURCE[3]],
  [0.5, SOURCE[4]],
  [0.68, SOURCE[5]],
  [0.84, SOURCE[6]],
  [0.96, SOURCE[7]],
  [1, SOURCE[7]],
]);
const LIGHT = ramp([
  [0, SOURCE[0]],
  [0.3, SOURCE[8]],
  [0.6, SOURCE[9]],
  [0.85, SOURCE[10]],
  [1, SOURCE[10]],
]);

/** @param {import('./dye.mjs').Measured} color */
const rampOf = ({saturation, value}) => (saturation > 0.4 && value > 0.2 ? LIGHT : GRAY);

/** Where the middle of its wheel is in each painting, across. @type {Record<string, number>} */
const WHEEL = {'roll-0': 499, 'attack-0': 503, 'attack-1': 468, 'hit-0': 483, 'die-0': 450, 'die-1': 449};

/** @typedef {{painting: string, roll?: number}} Pose `roll` from 0 to 1 goes once through the bob of a ride */

const bobbing = 6;

/** @type {{name: string, direction: 'forward', repeat?: number, color: string, frames: [Pose, number][]}[]} */
export const ANIMATIONS = [
  {
    name: 'roll',
    direction: 'forward',
    color: '#c8ff00ff',
    frames: Array.from({length: bobbing}, (_, i) => [{painting: 'roll-0', roll: i / bobbing}, 80]),
  },
  {
    name: 'attack',
    direction: 'forward',
    repeat: 1,
    color: '#ff0a3cff',
    frames: [
      [{painting: 'attack-0'}, 260],
      [{painting: 'attack-1'}, 280],
      [{painting: 'roll-0'}, 90],
    ],
  },
  {name: 'hit', direction: 'forward', repeat: 1, color: '#ff2bd0ff', frames: [[{painting: 'hit-0'}, 190]]},
  {
    name: 'die',
    direction: 'forward',
    repeat: 1,
    color: '#ff2bd0ff',
    frames: [
      [{painting: 'die-0'}, 130],
      [{painting: 'die-1'}, 400],
    ],
  },
];

/** @param {Pose} pose @returns {Promise<Img>} */
export async function drawBot({painting, roll}) {
  const wave = roll === undefined ? 0 : Math.sin(roll * 2 * Math.PI);
  // the wheel keeps to the street; the body above it springs, and leans into the ride
  const spring = (/** @type {number} */ x, /** @type {number} */ y) => {
    const share = Math.min(1, Math.max(0, (560 - y) / 160));
    return /** @type {[number, number]} */ ([x + 7 * share * wave, y - 10 * share * wave]);
  };
  const small = quantize(
    await dyed(path.join(RAW, `${painting}.webp`), rampOf, SCALE, roll === undefined ? undefined : spring),
    SOURCE.map(hex),
  );
  const box = small.opaqueBounds();
  if (!box) throw new Error(`platformer: the painting ${painting} is empty`);
  const canvas = new Img(CANVAS.w, CANVAS.h);
  canvas.blit(small, PIVOT.x - Math.round(WHEEL[painting] * SCALE), PIVOT.y - 1 - (box.y + box.h));
  return edged(canvas, hex(SOURCE[12]), 2);
}
