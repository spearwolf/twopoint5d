// The sheets of the two figures. The frames are curated stills out of short clips (raw/<figure>/), every
// one on the same square canvas: the ground on one line, the hips over one point. Here they are scaled
// down, trimmed, packed, and written with the tags, durations and slices an Aseprite export carries.
import path from 'node:path';
import sharp from 'sharp';
import {asepriteHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {{name: string, from: string, frames: [frame: number, milliseconds: number][], once?: boolean, direction?: 'pingpong', reversed?: string}} Tag */

/** The raw canvas, and on it the point every figure stands on. */
const RAW = 832;
const RAW_PIVOT = {x: 360, y: 790};
/** The canvas of the sheet. */
const CANVAS = 480;
const SCALE = CANVAS / RAW;

/** @type {Record<'boxer' | 'officer', Tag[]>} */
export const FIGURES = {
  boxer: [
    {
      name: 'idle',
      from: 'idle',
      direction: 'pingpong',
      frames: [
        [0, 130],
        [2, 110],
        [4, 110],
        [6, 150],
      ],
    },
    {name: 'walk', from: 'walk', frames: Array.from({length: 16}, (_, i) => /** @type {[number, number]} */ ([i * 2, 62]))},
    // the punches: the way there is short, the fist at the end of the arm is held, the way back is open
    {
      name: 'jab',
      from: 'jab',
      once: true,
      frames: [
        [9, 30],
        [11, 35],
        [12, 30],
        [14, 110],
        [12, 40],
        [10, 50],
      ],
    },
    {
      name: 'cross',
      from: 'idle',
      once: true,
      frames: [
        [15, 40],
        [16, 40],
        [17, 30],
        [19, 130],
        [21, 45],
        [23, 50],
      ],
    },
    {
      name: 'lunge',
      from: 'cross',
      once: true,
      frames: [
        [7, 35],
        [10, 75],
        [13, 30],
        [15, 30],
        [16, 160],
        [14, 50],
        [6, 50],
      ],
    },
    {
      name: 'uppercut',
      from: 'uppercut',
      once: true,
      frames: [
        [1, 80],
        [4, 35],
        [6, 30],
        [8, 30],
        [10, 170],
        [12, 60],
        [14, 70],
      ],
    },
    {
      name: 'jump',
      from: 'jump',
      once: true,
      frames: [
        [8, 40],
        [12, 50],
        [13, 60],
        [16, 90],
      ],
    },
    {
      name: 'dive',
      from: 'dive',
      once: true,
      frames: [
        [4, 40],
        [7, 40],
        [10, 40],
        [13, 180],
        [15, 60],
      ],
    },
    {
      name: 'hurt',
      from: 'hurt',
      once: true,
      frames: [
        [7, 40],
        [9, 50],
        [11, 140],
        [13, 70],
        [6, 60],
      ],
    },
    {
      name: 'fall',
      from: 'fall',
      once: true,
      reversed: 'rise',
      frames: [
        [1, 50],
        [5, 50],
        [8, 50],
        [11, 50],
        [14, 50],
        [17, 55],
        [20, 60],
        [24, 60],
        [28, 70],
        [32, 200],
      ],
    },
    {
      name: 'win',
      from: 'win',
      once: true,
      frames: [
        [2, 60],
        [6, 60],
        [9, 60],
        [11, 60],
        [14, 400],
      ],
    },
  ],
  officer: [
    {
      name: 'idle',
      from: 'idle',
      direction: 'pingpong',
      frames: [
        [0, 140],
        [2, 120],
        [4, 120],
        [6, 160],
      ],
    },
    // the colours of the clip wash out towards its end: the last step is cut a frame short
    {
      name: 'walk',
      from: 'walk',
      frames: Array.from({length: 16}, (_, i) => /** @type {[number, number]} */ ([Math.min(29, i * 2), 66])),
    },
    // she shows what she is up to: the drawn-back fist is held longer than any other frame of hers
    {
      name: 'windup',
      from: 'windup',
      once: true,
      frames: [
        [3, 60],
        [6, 70],
        [8, 340],
      ],
    },
    {
      name: 'punch',
      from: 'idle',
      once: true,
      frames: [
        [12, 35],
        [14, 35],
        [17, 190],
        [21, 60],
        [24, 80],
      ],
    },
    {
      name: 'hurt',
      from: 'hurt',
      once: true,
      frames: [
        [8, 40],
        [11, 150],
        [9, 50],
        [6, 60],
      ],
    },
    // two one-shots in a row: off balance, then down, where the last frame stays
    {
      name: 'stagger',
      from: 'hurt',
      once: true,
      frames: [
        [9, 40],
        [11, 60],
        [13, 90],
      ],
    },
    {
      name: 'fall',
      from: 'fall',
      once: true,
      reversed: 'rise',
      frames: [
        [2, 50],
        [5, 50],
        [8, 50],
        [11, 50],
        [14, 50],
        [17, 55],
        [20, 60],
        [24, 60],
        [28, 70],
        [32, 200],
      ],
    },
  ],
};

/** @param {string} file */
async function readFrame(file) {
  const {data, info} = await sharp(file)
    .resize(CANVAS, CANVAS, {kernel: 'lanczos3'})
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});
  const img = new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
  // the haze a matte leaves around a figure would widen its trim, and with it the reach of a fist
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 20) img.data[i] = 0;
  return img;
}

/**
 * The body in a frame: the columns that hold a good part of the figure, so that an outstretched arm or
 * a trailing foot does not count, from the lowest to the highest pixel in them.
 * @param {Img} img
 */
function bodyOf(img) {
  /** @type {number[]} */
  const counts = [];
  for (let x = 0; x < img.width; x++) {
    let count = 0;
    for (let y = 0; y < img.height; y++) if (img.alpha(x, y) > 128) count += 1;
    counts.push(count);
  }
  const enough = Math.max(...counts) * 0.42;
  const full = counts.map((count) => count >= enough);
  const left = full.indexOf(true);
  const right = full.lastIndexOf(true);
  let top = img.height;
  let bottom = 0;
  for (let y = 0; y < img.height; y++) {
    for (let x = left; x <= right; x++) {
      if (img.alpha(x, y) <= 128) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return {x: left, y: top, w: right - left + 1, h: bottom - top + 1};
}

/** @param {Output} out @param {'boxer' | 'officer'} name */
async function buildFigure(out, name) {
  /** @type {import('../lib/pack.mjs').PackInput[]} */
  const inputs = [];
  /** @type {number[]} */
  const durations = [];
  /** @type {import('../lib/formats.mjs').AsepriteTag[]} */
  const tags = [];
  /** @type {import('../lib/formats.mjs').AsepriteSliceKey[]} */
  const bodies = [];

  for (const {name: tag, from, frames, once = false, direction = 'forward', reversed} of FIGURES[name]) {
    const first = inputs.length;
    for (const [frame, milliseconds] of frames) {
      const img = await readFrame(
        path.join(ASSETS_SRC, 'boardwalk-brawl/raw', name, `${from}-${String(frame).padStart(2, '0')}.webp`),
      );
      bodies.push({frame: inputs.length, bounds: bodyOf(img)});
      inputs.push({name: `${name} ${inputs.length}.aseprite`, img, trim: true});
      durations.push(milliseconds);
    }
    const span = {from: first, to: inputs.length - 1};
    tags.push({name: tag, ...span, direction, ...(once ? {repeat: 1} : {})});
    // the same frames backwards: who has fallen gets up again
    if (reversed) tags.push({name: reversed, ...span, direction: 'reverse', repeat: 1});
  }

  const {sheet, frames} = pack(inputs, {width: 2048, powerOfTwo: false});
  check(sheet.height <= 4096, `${name}: a sheet of ${sheet.height} px is more than a phone takes`);
  const pivot = {x: Math.round(RAW_PIVOT.x * SCALE), y: Math.round(RAW_PIVOT.y * SCALE) - 1};
  out.json(
    `${name}.json`,
    asepriteHash({
      title: name,
      frames,
      durations,
      tags,
      slices: [
        {name: 'pivot', keys: [{frame: 0, bounds: {...pivot, w: 1, h: 1}, pivot: {x: 0, y: 0}}]},
        {name: 'body', keys: bodies},
      ],
      image: `${name}.webp`,
      width: sheet.width,
      height: sheet.height,
    }),
  );
  out.bytes(
    `${name}.webp`,
    await sharp(sheet.data, {raw: {width: sheet.width, height: sheet.height, channels: 4}})
      .webp({quality: 88, alphaQuality: 95})
      .toBuffer(),
  );
}

/** @param {Output} out */
export async function buildFigures(out) {
  await buildFigure(out, 'boxer');
  await buildFigure(out, 'officer');
}
