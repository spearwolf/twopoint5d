// The city: two streets and a skyline, painted in black ink (`raw/city/`), made into layers that repeat
// without a seam. The paper above the roofs is cut away as sky; every other piece of paper — a sign, a
// window, a puddle — is a light, and takes a neon of its own.
import path from 'node:path';
import sharp from 'sharp';
import {hex, Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';

/** @typedef {import('../lib/image.mjs').RGBA} RGBA */
/** @typedef {{width: number, height: number, data: Uint8Array}} Gray one channel, 8 bit */

const RAW = path.join(ASSETS_SRC, 'platformer/raw/city');

/** @param {string} name @returns {Promise<Gray>} */
async function ink(name) {
  const {data, info} = await sharp(path.join(RAW, `${name}.webp`))
    .extractChannel(0)
    .raw()
    .toBuffer({resolveWithObject: true});
  return {width: info.width, height: info.height, data: new Uint8Array(data)};
}

/**
 * `a` and `b` side by side, overlapping by `overlap` columns and cut from top to bottom along the
 * pixels in which they differ least, so that no line is broken more than it has to be.
 *
 * @param {Gray} a @param {Gray} b @param {number} overlap
 * @returns {Gray}
 */
function join(a, b, overlap) {
  const {height} = a;
  const at = a.width - overlap;
  const cost = new Float64Array(overlap * height);
  const differ = (/** @type {number} */ x, /** @type {number} */ y) =>
    Math.abs(a.data[y * a.width + at + x] - b.data[y * b.width + x]) + 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < overlap; x++) {
      let above = 0;
      if (y > 0) {
        above = cost[(y - 1) * overlap + x];
        if (x > 0) above = Math.min(above, cost[(y - 1) * overlap + x - 1]);
        if (x < overlap - 1) above = Math.min(above, cost[(y - 1) * overlap + x + 1]);
      }
      cost[y * overlap + x] = above + differ(x, y);
    }
  }
  const width = at + b.width;
  const data = new Uint8Array(width * height);
  let cut = 0;
  for (let y = height - 1; y >= 0; y--) {
    const from = y === height - 1 ? 0 : Math.max(0, cut - 1);
    const to = y === height - 1 ? overlap - 1 : Math.min(overlap - 1, cut + 1);
    let best = from;
    for (let x = from; x <= to; x++) if (cost[y * overlap + x] < cost[y * overlap + best]) best = x;
    cut = best;
    for (let x = 0; x < width; x++) data[y * width + x] = x < at + cut ? a.data[y * a.width + x] : b.data[y * b.width + x - at];
  }
  return {width, height, data};
}

/** `a` closed to a ring: its right end laid over its left. @param {Gray} a @param {number} overlap @returns {Gray} */
function ring(a, overlap) {
  const half = Math.floor(a.width / 2);
  const part = (/** @type {number} */ from, /** @type {number} */ to) => {
    const width = to - from;
    const data = new Uint8Array(width * a.height);
    for (let y = 0; y < a.height; y++) data.set(a.data.subarray(y * a.width + from, y * a.width + to), y * width);
    return {width, height: a.height, data};
  };
  // the old seam lies in the middle now, and the new ends were neighbours all along
  return join(part(half, a.width), part(0, half), overlap);
}

/**
 * The pieces of paper of a drawing: per pixel the number of its piece, 0 for ink.
 * @param {Gray} gray @param {number} light
 */
function pieces({width, height, data}, light) {
  const labels = new Int32Array(width * height);
  /** @type {{size: number, top: number, middle: number}[]} */
  const found = [{size: 0, top: 0, middle: 0}];
  /** @type {number[]} */
  const stack = [];
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] !== 0 || data[start] < light) continue;
    const label = found.length;
    const piece = {size: 0, top: height, middle: 0};
    stack.push(start);
    labels[start] = label;
    while (stack.length > 0) {
      const i = /** @type {number} */ (stack.pop());
      const x = i % width;
      const y = (i - x) / width;
      piece.size++;
      piece.top = Math.min(piece.top, y);
      piece.middle += y;
      for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
        if (n < 0 || labels[n] !== 0 || data[n] < light) continue;
        labels[n] = label;
        stack.push(n);
      }
    }
    piece.middle /= piece.size;
    found.push(piece);
  }
  return {labels, found};
}

/**
 * `gray` with `above` rows more on top, into which every cable the edge of the painting cut off runs on,
 * in the direction it had.
 * @param {Gray} gray @param {number} above @returns {Gray}
 */
function cablesOn({width, height, data}, above) {
  const out = new Uint8Array(width * (height + above)).fill(255);
  out.set(data, width * above);
  const dark = (/** @type {number} */ x, /** @type {number} */ y) => data[y * width + ((x + width) % width)] < 110;
  const look = 40;
  for (let x = 0; x < width; x++) {
    if (!dark(x, 2)) continue;
    let end = x;
    while (dark(end + 1, 2) && end < width - 1) end++;
    // follow it down: from row to row to the ink nearest to where it was
    let at = (x + end) / 2;
    for (let y = 3; y < look; y++) {
      for (const step of [0, 1, -1, 2, -2, 3, -3]) {
        if (!dark(Math.round(at) + step, y)) continue;
        at += step;
        break;
      }
    }
    const slope = ((x + end) / 2 - at) / (look - 3);
    for (let y = 1; y <= above + 2; y++) {
      const shift = Math.round(slope * y);
      for (let c = x; c <= end; c++) out[(above + 2 - y) * width + ((c + shift + 2 * width) % width)] = 0;
    }
    x = end;
  }
  return {width, height: height + above, data: out};
}

const NEON = ['#ff2bd0', '#19e3ff', '#ffd400', '#ff2bd0', '#c8ff00', '#19e3ff', '#ff8a00', '#ff0a3c'].map(hex);

/**
 * @param {Gray} gray
 * @param {{dark: [number, string][], glow: (piece: number, size: number) => RGBA | undefined, sky: number, low?: number}} look
 *   `dark`: the inks by the gray they were painted in, up to it, ascending; `glow`: the light of a piece of
 *   paper; `sky`: a piece of paper whose middle lies above this share of the height, between two cables, is sky, and
 *   a large one above `low` as well
 */
function light(gray, {dark, glow, sky, low = sky}) {
  const {width, height, data} = gray;
  const {labels, found} = pieces(gray, 178);
  const inks = dark.map(([to, color]) => /** @type {[number, RGBA]} */ ([to, hex(color)]));
  const isSky = found.map(
    ({size, top, middle}) => top < 3 || (size > 60 && middle < height * sky) || (size > 700 && middle < height * low),
  );
  const img = new Img(width, height);
  img.paint((x, y) => {
    const i = y * width + x;
    const piece = labels[i];
    if (piece !== 0) {
      if (isSky[piece]) return [0, 0, 0, 0];
      const color = glow(piece, found[piece].size);
      if (color) return color;
    }
    return (inks.find(([to]) => data[i] <= to) ?? inks[inks.length - 1])[1];
  });
  // the gray rim the painting left between ink and sky
  img.paint((x, y, c) => {
    if (c[3] === 0 || data[y * width + x] < 110) return undefined;
    const clear = [x > 0 ? x - 1 : x, x < width - 1 ? x + 1 : x].some((n) => isSky[labels[y * width + n]]);
    return clear ? [0, 0, 0, 0] : undefined;
  });
  return img;
}

/** The street right behind the fight: near black, its signs lit. */
export async function streets() {
  const [a, b] = [await ink('street-a'), await ink('street-b')];
  return light(cablesOn(ring(join(a, b, 150), 150), 384), {
    sky: 0.69,
    low: 0.775,
    dark: [
      [34, '#0a0a12'],
      [70, '#160a3a'],
      [120, '#23107a'],
      [255, '#3a1cb8'],
    ],
    glow: (piece, size) => (size < 5 ? undefined : NEON[(piece * 7) % NEON.length]),
  });
}

/** The towers far behind it, in the haze of the sky. */
export async function skyline() {
  return light(ring(await ink('skyline'), 170), {
    sky: 0.55,
    dark: [
      [40, '#4a0f8c'],
      [90, '#6a14a4'],
      [150, '#9a1cb8'],
      [255, '#c426c4'],
    ],
    glow: (piece, size) =>
      size < 3 ? undefined : size > 400 ? hex('#ff5ac8') : piece % 5 === 0 ? hex('#ffd400') : hex('#ff8adf'),
  });
}

/** The sky: bands of colour that dissolve into one another in halftone dots, and a moon too large for it. */
export function sky(width = 4096, height = 1024) {
  const bands = ['#12063c', '#2d12a0', '#5a14b4', '#a01cc0', '#e022b4', '#ff3d8a', '#ff7a3a', '#ffb52e'].map(hex);
  const stops = [0, 0.26, 0.44, 0.57, 0.68, 0.78, 0.87, 0.95, 1.2];
  const img = new Img(width, height);
  const cell = 8;
  img.paint((x, y) => {
    // the middle of the dot this pixel belongs to; every second row is shifted by half a cell
    const row = Math.floor(y / cell);
    const shift = row % 2 === 0 ? 0 : cell / 2;
    const cx = (Math.floor((x + shift) / cell) + 0.5) * cell - shift;
    const cy = (row + 0.5) * cell;
    const t = cy / height;
    let band = 0;
    while (t >= stops[band + 1]) band++;
    const share = (t - stops[band]) / (stops[band + 1] - stops[band]);
    const radius = share < 0.45 ? 0 : ((share - 0.45) / 0.55) * cell * 0.72;
    const inDot = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < radius * radius;
    return bands[Math.min(bands.length - 1, band + (inDot ? 1 : 0))];
  });
  const moon = {x: 1240, y: 470, r: 190};
  img.paint((x, y) => {
    const d = Math.hypot(x + 0.5 - moon.x, y + 0.5 - moon.y);
    if (d > moon.r + 5) return undefined;
    if (d > moon.r) return hex('#0a0a12');
    // the shaded side in halftone, as in print
    const dot = Math.hypot((x % 7) - 3, (y % 7) - 3);
    const shade = Math.hypot(x - moon.x + 70, y - moon.y + 60) / moon.r - 0.75;
    return shade > 0 && dot < shade * 7 ? hex('#ff8a00') : hex('#ffd400');
  });
  return img;
}
