// The pictures of hacker-wood that ComfyUI painted, made ready for Blender and the page: bark, bone, leaves and
// mud closed into tiles along a seam that follows the ink, their relief read off their tones as normal maps; the
// thicket cut free and packed; the hacker cropped; the moon cut out of its sky. Code paints nothing here.
import path from 'node:path';
import sharp from 'sharp';
import {bleed, boxOf} from '../gale-wood/paint-world.mjs';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {{width: number, height: number, data: Uint8Array}} Rgb three bytes a pixel, row by row */

const RAW = path.join(ASSETS_SRC, 'hacker-wood', 'raw');
/** The share of a painting two opposite edges overlap by to become a tile. */
const OVERLAP = 0.22;
/** Pixels a seam is feathered over, so it closes without a step and doubles no line of ink. */
const FEATHER = 5;

/**
 * The motifs of the thicket: the height of the frame in pixels and, from the lowest pixel up, the share of it whose
 * white is paper the cut-out left between the strokes; `vines` hang, so theirs is all of it, and `cut` takes one
 * strand of them, left, top, width and height as shares, without the beam they were painted on.
 * @type {Record<string, {height: number, paper: number, cut?: readonly [number, number, number, number]}>}
 */
export const THICKET = {
  bramble: {height: 620, paper: 0.3},
  thorns: {height: 440, paper: 0.3},
  fern: {height: 440, paper: 0.35},
  agave: {height: 400, paper: 0.3},
  grass: {height: 400, paper: 0.4},
  skullcaps: {height: 500, paper: 0},
  bones: {height: 340, paper: 0},
  hand: {height: 400, paper: 0},
  'pale-0': {height: 440, paper: 0.12},
  'pale-1': {height: 440, paper: 0},
  eye: {height: 480, paper: 0.2},
  screen: {height: 420, paper: 0.24},
  screens: {height: 420, paper: 0.12},
  cables: {height: 440, paper: 0.3},
  vines: {height: 640, paper: 1, cut: [0.41, 0.09, 0.17, 0.91]},
};

/** @param {number} a @param {number} b @param {number} x */
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Closes a picture on itself from left to right: its right end is laid over its left end, and the seam between the
 * two runs where they differ least, the cheapest way from top to bottom.
 * @param {Rgb} picture
 * @returns {Rgb}
 */
function closeAcross({width, height, data}) {
  const lap = Math.round(width * OVERLAP);
  const w = width - lap;
  /** @type {(x: number, y: number) => number} */
  const differs = (x, y) => {
    let sum = 0;
    for (let c = 0; c < 3; c++) sum += (data[(y * width + x) * 3 + c] - data[(y * width + w + x) * 3 + c]) ** 2;
    return sum;
  };
  const cost = new Float64Array(lap * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < lap; x++) {
      let best = 0;
      if (y > 0) {
        best = cost[(y - 1) * lap + x];
        if (x > 0) best = Math.min(best, cost[(y - 1) * lap + x - 1]);
        if (x < lap - 1) best = Math.min(best, cost[(y - 1) * lap + x + 1]);
      }
      // the seam keeps off the ends of the overlap, or there is no room to feather it
      const edge = x < FEATHER || x >= lap - FEATHER ? 1e9 : 0;
      cost[y * lap + x] = best + differs(x, y) + edge;
    }
  }
  const seam = new Int32Array(height);
  for (let y = height - 1; y >= 0; y--) {
    const [from, to] = y === height - 1 ? [0, lap - 1] : [Math.max(0, seam[y + 1] - 1), Math.min(lap - 1, seam[y + 1] + 1)];
    seam[y] = from;
    for (let x = from; x <= to; x++) if (cost[y * lap + x] < cost[y * lap + seam[y]]) seam[y] = x;
  }
  const out = new Uint8Array(w * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < w; x++) {
      const left = x < lap ? smoothstep(seam[y] - FEATHER, seam[y] + FEATHER, x) : 1;
      for (let c = 0; c < 3; c++) {
        const own = data[(y * width + x) * 3 + c];
        const over = x < lap ? data[(y * width + w + x) * 3 + c] : own;
        out[(y * w + x) * 3 + c] = Math.round(over + (own - over) * left);
      }
    }
  }
  return {width: w, height, data: out};
}

/** @param {Rgb} picture @returns {Rgb} */
function turned({width, height, data}) {
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) out[(x * height + y) * 3 + c] = data[(y * width + x) * 3 + c];
  return {width: height, height: width, data: out};
}

/** @param {Rgb} picture @returns {Rgb} */
function overItsMirror({width, height, data}) {
  const row = width * 3;
  const out = new Uint8Array(data.length * 2);
  for (let y = 0; y < height; y++) {
    const line = data.subarray(y * row, (y + 1) * row);
    out.set(line, y * row);
    out.set(line, (2 * height - 1 - y) * row);
  }
  return {width, height: 2 * height, data: out};
}

/**
 * A painting as a square tile of `size` pixels that closes on both axes, its light evened out — the wide swings of
 * its brightness taken down to two fifths, or the tile shows — and lifted by `gain`. `inset` leaves a share of its border out. `mirrored` lays the picture over its mirror from top to
 * bottom instead of closing it: the fibres of bark run on, where a seam across them would cut every one.
 * @param {string} name
 * @param {number} size
 * @param {{gain?: number, inset?: number, mirrored?: boolean}} [options]
 * @returns {Promise<Rgb>}
 */
export async function tile(name, size, {gain = 1, inset = 0, mirrored = false} = {}) {
  const image = sharp(path.join(RAW, `${name}.webp`)).removeAlpha();
  const {width = 0, height = 0} = await image.metadata();
  const cut = Math.round(width * inset);
  const raw = await image
    .extract({left: cut, top: cut, width: width - 2 * cut, height: height - 2 * cut})
    .raw()
    .toBuffer({resolveWithObject: true});
  const across = closeAcross({width: raw.info.width, height: raw.info.height, data: new Uint8Array(raw.data)});
  const closed = mirrored ? overItsMirror(across) : turned(closeAcross(turned(across)));
  // scaled within its own neighbours: three by three tiles, the middle one kept
  const {width: w, height: h} = closed;
  const nine = new Uint8Array(w * h * 27);
  for (let y = 0; y < 3 * h; y++) {
    for (let i = 0; i < 3; i++) nine.set(closed.data.subarray((y % h) * w * 3, ((y % h) + 1) * w * 3), (y * 3 * w + i * w) * 3);
  }
  const big = sharp(nine, {raw: {width: 3 * w, height: 3 * h, channels: 3}}).resize(3 * size, 3 * size, {fit: 'fill'});
  const middle = {left: size, top: size, width: size, height: size};
  const sharpened = await big.clone().raw().toBuffer();
  const wide = await sharp(sharpened, {raw: {width: 3 * size, height: 3 * size, channels: 3}})
    .blur(size / 7)
    .extract(middle)
    .raw()
    .toBuffer();
  const data = await sharp(sharpened, {raw: {width: 3 * size, height: 3 * size, channels: 3}})
    .extract(middle)
    .raw()
    .toBuffer();
  const mean = [0, 0, 0];
  for (let i = 0; i < wide.length; i++) mean[i % 3] += wide[i] / (size * size);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++)
    out[i] = Math.min(255, Math.max(0, Math.round((data[i] + (mean[i % 3] - wide[i]) * 0.6) * gain)));
  return {width: size, height: size, data: out};
}

/**
 * The relief of a tile as a normal map (OpenGL's, +Y up): a dark line of ink is a crack, a light plane stands out.
 * @param {Rgb} picture
 * @param {number} strength
 * @returns {Rgb}
 */
export function relief({width, height, data}, strength) {
  const n = width * height;
  let level = new Float32Array(n);
  for (let i = 0; i < n; i++) level[i] = Math.sqrt((data[i * 3] * 0.3 + data[i * 3 + 1] * 0.59 + data[i * 3 + 2] * 0.11) / 255);
  const at = (/** @type {Float32Array} */ f, /** @type {number} */ x, /** @type {number} */ y) =>
    f[((y + height) % height) * width + ((x + width) % width)];
  // softened once: the grain of the brush is no relief
  const soft = new Float32Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += at(level, x + dx, y + dy);
      soft[y * width + x] = sum / 9;
    }
  }
  level = soft;
  const out = new Uint8Array(n * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (at(level, x - 1, y) - at(level, x + 1, y)) * strength;
      const dy = (at(level, x, y + 1) - at(level, x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const o = (y * width + x) * 3;
      out[o] = Math.round((dx / length / 2 + 0.5) * 255);
      out[o + 1] = Math.round((dy / length / 2 + 0.5) * 255);
      out[o + 2] = Math.round((1 / length / 2 + 0.5) * 255);
    }
  }
  return {width, height, data: out};
}

/**
 * Takes the paper out that the cut-out left between the strokes: pale and without colour, in the lowest `share`.
 * @param {Img} img
 * @param {number} share
 */
function dropPaper(img, share) {
  const {width, height, data} = img;
  for (let y = Math.floor(height * (1 - share)); y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const [low, high] = [Math.min(data[o], data[o + 1], data[o + 2]), Math.max(data[o], data[o + 1], data[o + 2])];
      const paper = smoothstep(70, 150, low) * (1 - smoothstep(40, 90, high - low));
      data[o + 3] = Math.round(data[o + 3] * (1 - paper));
    }
  }
}

/** @param {import('sharp').Sharp} image */
async function toImg(image) {
  const {data, info} = await image.ensureAlpha().raw().toBuffer({resolveWithObject: true});
  for (let i = 3; i < data.length; i += 4) if (data[i] < 8) data[i] = 0;
  return new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/** The thicket: every motif cut to its paint and packed 6 px apart; its foot is the middle of its bottom edge. */
export async function packThicket() {
  const inputs = await Promise.all(
    Object.entries(THICKET).map(async ([name, {height, paper, cut = [0, 0, 1, 1]}]) => {
      const whole = await toImg(sharp(path.join(RAW, `${name}.webp`)));
      dropPaper(whole, paper);
      const b = whole.opaqueBounds() ?? {x: 0, y: 0, w: 1, h: 1};
      const [x, y, w, h] = cut;
      const img = await toImg(
        sharp(whole.data, {raw: {width: whole.width, height: whole.height, channels: 4}})
          .extract({
            left: Math.round(b.x + b.w * x),
            top: Math.round(b.y + b.h * y),
            width: Math.floor(b.w * w),
            height: Math.floor(b.h * h),
          })
          .resize({height}),
      );
      bleed(img);
      return {name, img, box: boxOf(img)};
    }),
  );
  return pack(inputs, {padding: 6, width: 2048});
}

/** The rows of the hacker's picture above the line it sits on; the cable below would hang in the ground. */
const SITS_AT = 616;

/** The hacker, cropped to the paint above the ground and bled; the page finds the glow of the screens by their colour. */
export async function cutHacker() {
  const whole = await toImg(sharp(path.join(RAW, 'hacker.webp')));
  const b = whole.opaqueBounds() ?? {x: 0, y: 0, w: 1, h: 1};
  const img = new Img(b.w + 8, SITS_AT);
  img.blit(whole, 4, 4, {mode: 'copy', sx: b.x, sy: b.y, w: b.w, h: SITS_AT - 4});
  return bleed(img);
}

/** The moon: the painted disc alone, its rim soft. */
export async function cutMoon() {
  const {data, info} = await sharp(path.join(RAW, 'moon.webp')).ensureAlpha().raw().toBuffer({resolveWithObject: true});
  const [cx, cy, r] = [521, 474, 384];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++)
      data[(y * info.width + x) * 4 + 3] = Math.round(255 * (1 - smoothstep(r - 8, r, Math.hypot(x - cx, y - cy))));
  }
  return sharp(data, {raw: {width: info.width, height: info.height, channels: 4}})
    .extract({left: cx - r, top: cy - r, width: 2 * r, height: 2 * r})
    .resize(512, 512);
}
