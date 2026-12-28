// The pictures of long-shadows. Higgsfield painted them once (raw/source.json); this file takes their colour out — all but
// the one the demo keeps —, makes the surfaces tile, cuts the tufts apart and the torn paper off the billboard.
import path from 'node:path';
import sharp from 'sharp';
import {bleed} from '../gale-wood/paint-world.mjs';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img, Rng} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const RAW = path.join(ASSETS_SRC, 'long-shadows', 'raw');
/** the sheets of plants: how many stand side by side and in how many rows, their names in turn, `''` for one left out, and their height in the atlas */
const SHEETS = [
  {file: 'clumps', columns: 3, rows: 2, names: ['grass-1', 'grass-2', 'grass-3', 'grass-4', 'grass-5', 'grass-6'], height: 440},
  {file: 'tufts', columns: 4, rows: 2, names: ['', 'thistle', 'reed', 'umbel', '', 'dock', '', 'teasel'], height: 360},
];

/** @param {string} name @param {import('sharp').ResizeOptions} size */
async function read(name, size) {
  const {data, info} = await sharp(path.join(RAW, `${name}.webp`))
    .ensureAlpha()
    .resize({...size, kernel: 'lanczos3'})
    .raw()
    .toBuffer({resolveWithObject: true});
  return new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/** @param {number} a @param {number} b @param {number} x */
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** @param {Uint8Array} data @param {number} i */
const luma = (data, i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];

/**
 * Grey, stretched from `black` to `white`; a pixel redder than `keep` keeps its hue, which the page reads as the accent.
 * @param {Img} img @param {{black: number, white: number, gamma?: number, keep?: number}} levels
 */
function ink(img, {black, white, gamma = 1, keep = 999}) {
  const {data} = img;
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i] - data[i + 2] > keep;
    const v = Math.round(255 * Math.min(1, Math.max(0, (luma(data, i) - black) / (white - black))) ** gamma);
    data[i] = red ? Math.max(120, data[i]) : v;
    data[i + 1] = red ? Math.round(data[i + 1] * 0.8) : v;
    data[i + 2] = red ? Math.round(data[i + 2] * 0.5) : v;
  }
  return img;
}

/** @param {Img} img @param {import('sharp').WebpOptions} [options] */
const webp = (img, options = {quality: 88}) =>
  sharp(img.data, {raw: {width: img.width, height: img.height, channels: 4}})
    .webp({alphaQuality: 100, ...options})
    .toBuffer();

/**
 * The picture as a tile: over its seams lies the same picture moved by half its side, faded in with a ragged edge.
 * @param {Img} img
 */
function tile(img) {
  const {width: w, height: h, data} = img;
  const out = new Img(w, h, new Uint8Array(data));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const rim = Math.min(x, w - 1 - x, y, h - 1 - y) / w;
      const cover = 1 - smoothstep(0.02, 0.1, rim + 0.02 * Math.sin(x * 0.11) * Math.sin(y * 0.13));
      if (cover <= 0) continue;
      const i = (y * w + x) * 4;
      // the moved copy has its own seams across the middle: there the rim is far and the cover gone
      const j = (((y + (h >> 1)) % h) * w + ((x + (w >> 1)) % w)) * 4;
      for (let c = 0; c < 3; c++) out.data[i + c] = Math.round(data[i + c] * (1 - cover) + data[j + c] * cover);
    }
  }
  return out;
}

/**
 * A strip whose right end runs into its left: the last sixth fades into what lies before the first.
 * @param {Img} img
 */
function around(img) {
  const over = Math.round(img.width / 6);
  const w = img.width - over;
  const out = new Img(w, img.height);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < w; x++) {
      const t = smoothstep(0, 1, x / over);
      const [i, j, k] = [(y * img.width + x) * 4, (y * img.width + x + w) * 4, (y * w + x) * 4];
      for (let c = 0; c < 4; c++)
        out.data[k + c] = x < over ? Math.round(img.data[j + c] * (1 - t) + img.data[i + c] * t) : img.data[i + c];
    }
  }
  return out;
}

/**
 * A surface without its large patches, which would show how often it comes again: every pixel against the mean of its
 * neighbourhood.
 * @param {Img} img
 */
function evened(img) {
  const {width: w, height: h, data} = img;
  const reach = 24;
  const mean = new Float32Array(w * h);
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ]) {
    const from = dx === 1 ? Float32Array.from({length: w * h}, (_, i) => data[i * 4]) : mean.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -reach; k <= reach; k++) sum += from[((y + k * dy + h) % h) * w + ((x + k * dx + w) % w)];
        mean[y * w + x] = sum / (2 * reach + 1);
      }
    }
  }
  for (let i = 0; i < w * h; i++)
    data.fill(Math.min(255, Math.max(0, Math.round(150 + (data[i * 4] - mean[i]) * 1.15))), i * 4, i * 4 + 3);
  return img;
}

/** The poster, clear where its paper is torn away: the black that reaches in from its edge. */
export async function paintPoster() {
  const img = await read('poster', {width: 1344});
  const {width: w, height: h, data} = img;
  const gone = new Uint8Array(w * h);
  /** @type {number[]} */
  const open = [];
  /** @param {number} x @param {number} y */
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h || gone[y * w + x]) return;
    const i = (y * w + x) * 4;
    if (Math.max(data[i], data[i + 1], data[i + 2]) >= 42) return;
    gone[y * w + x] = 1;
    open.push(x, y);
  };
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) visit(x, y);
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) visit(x, y);
  while (open.length > 0) {
    const y = /** @type {number} */ (open.pop());
    const x = /** @type {number} */ (open.pop());
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }
  ink(img, {black: 22, white: 235, keep: 165});
  for (let k = 0; k < w * h; k++) if (gone[k]) data[k * 4 + 3] = 0;
  bleed(img);
  return webp(img, {quality: 88, exact: true});
}

/** @param {string} name */
export async function paintFigure(name) {
  const survivor = name === 'survivor';
  const img = await read(name, {width: survivor ? 2048 : 1024});
  return webp(ink(img, survivor ? {black: 16, white: 215, gamma: 1.2, keep: 70} : {black: 16, white: 225, gamma: 1.1}));
}

export async function paintCar() {
  return webp(ink(await read('car', {width: 1024}), {black: 12, white: 225}));
}

/** @param {Output} out */
export async function paintSurfaces(out) {
  out.bytes('ground.webp', await webp(ink(tile(await read('ground', {width: 1024})), {black: 30, white: 235})));
  out.bytes('road.webp', await webp(evened(ink(tile(await read('road', {width: 512})), {black: 20, white: 240}))));
  out.bytes('brush.webp', await webp(ink(tile(await read('brush', {width: 1024})), {black: 10, white: 245}), {quality: 82}));
  out.bytes('clouds.webp', await webp(ink(around(await read('clouds', {width: 2048})), {black: 90, white: 244}), {quality: 90}));
}

/**
 * Gives the pixels that are nearly clear the colour of the drawing beside them, for the smaller pictures of a mipmap.
 * What can be seen, the soft edge of a blade too, keeps its own.
 * @param {Img} img
 */
function bleedClear(img) {
  const solid = new Img(img.width, img.height, new Uint8Array(img.data));
  for (let i = 3; i < solid.data.length; i += 4) solid.data[i] = solid.data[i] < 80 ? 0 : 255;
  bleed(solid);
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] < 80) img.data.set(solid.data.subarray(i, i + 3), i);
}

/**
 * One plant out of its sheet, its foot in the middle of the bottom edge.
 * @param {Img} sheet @param {string} name @param {{ox: number, oy: number, w: number, h: number}} cell @param {number} height
 */
async function plant(sheet, name, {ox, oy, w, h}, height) {
  let [left, right, top, bottom] = [w, 0, h, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (sheet.alpha(ox + x, oy + y) < 40) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  check(right > left && bottom > top, `the plant ${name} is empty`);
  // no scythe cut it: a clump is round, so its rim stands higher in the picture than its middle, and every stalk goes
  // into the ground at a height of its own
  let [from, to] = [w, 0];
  for (let x = left; x <= right; x++) {
    if (sheet.alpha(ox + x, oy + bottom - Math.round((bottom - top) * 0.04)) < 128) continue;
    from = Math.min(from, x);
    to = Math.max(to, x);
  }
  const rng = new Rng(name.length * 977 + name.charCodeAt(name.length - 1));
  for (let x = left; x <= right; ) {
    const wide = rng.int(3, 8);
    const root = rng.next() ** 1.5 * 0.13;
    for (let k = 0; k < wide && x <= right; k++, x++) {
      const side = Math.min(1, Math.abs(x - (from + to) / 2) / Math.max(1, (to - from) / 2));
      // a stalk ends in a point
      const point = Math.abs(k / wide - 0.5) * 0.05;
      const up = Math.round((bottom - top) * (0.1 * side ** 2.5 + root + point));
      for (let y = bottom - up; y <= bottom; y++) sheet.data[((oy + y) * sheet.width + ox + x) * 4 + 3] = 0;
    }
  }
  // the foot: the middle of the ink in the lowest part
  let [sum, weight] = [0, 0];
  for (let y = Math.floor(bottom - (bottom - top) * 0.16); y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      sum += x * sheet.alpha(ox + x, oy + y);
      weight += sheet.alpha(ox + x, oy + y);
    }
  }
  const foot = Math.round(sum / weight);
  const half = Math.max(foot - left, right - foot) + 3;
  const cut = new Img(half * 2, bottom - top + 1);
  cut.blit(sheet, half - (foot - left), 0, {mode: 'copy', sx: ox + left, sy: oy + top, w: right - left + 1, h: bottom - top + 1});
  const {data, info} = await sharp(cut.data, {raw: {width: cut.width, height: cut.height, channels: 4}})
    .resize({height, kernel: 'lanczos3'})
    .raw()
    .toBuffer({resolveWithObject: true});
  const img = new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
  bleedClear(img);
  return {name, img};
}

/** @param {Output} out */
export async function paintPlants(out) {
  const inputs = [];
  for (const {file, columns, rows, names, height} of SHEETS) {
    const sheet = ink(await read(file, {}), {black: 24, white: 232, gamma: 0.9});
    // the model left a veil between the blades: what is not nearly solid is air
    for (let i = 3; i < sheet.data.length; i += 4) sheet.data[i] = Math.round(255 * smoothstep(0.35, 0.85, sheet.data[i] / 255));
    const [w, h] = [Math.floor(sheet.width / columns), Math.floor(sheet.height / rows)];
    for (const [k, name] of names.entries()) {
      if (name === '') continue;
      inputs.push(await plant(sheet, name, {ox: (k % columns) * w, oy: Math.floor(k / columns) * h, w, h}, height));
    }
  }
  const packed = pack(inputs, {padding: 6});
  out.bytes('plants.webp', await webp(packed.sheet, {quality: 86, exact: true}));
  out.json(
    'plants.json',
    texturePackerHash(packed.frames, {image: 'plants.webp', width: packed.sheet.width, height: packed.sheet.height}),
  );
}
