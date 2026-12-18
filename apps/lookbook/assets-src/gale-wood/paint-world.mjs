// The pictures of gale-wood that ComfyUI painted whole, made ready for the page: the evening sky laid around
// the horizon of an equirectangular picture, and the grass, the flowers, the lanterns and the falling leaves
// cut free, their edges cleaned and packed into atlases. Code paints nothing here; it places, cuts and cleans.
import path from 'node:path';
import sharp from 'sharp';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {clamp01} from '../palm-grove/paint.mjs';

/** @typedef {import('./paint.mjs').Picture} Picture */
/** @typedef {import('../lib/pack.mjs').PackInput} PackInput */
/** @typedef {number[]} Rgb */

const RAW = path.join(ASSETS_SRC, 'gale-wood', 'raw');

/**
 * The size of the sky; how many rows of the picture one row of the painting becomes, so that its clouds
 * stretch less than its width does; and the row of the painting that lands on the horizon, where the far
 * blue hills meet the dark forest in front of them.
 */
const SKY = {width: 4096, height: 2048, stretch: 1.25, horizon: 700};
/** The share of the width over which the right edge of the sky fades into the mirror of its left edge. */
const SEAM = 0.1;
/** The plants are scaled to half the size ComfyUI painted them at, so the largest frame is about 512 px tall. */
const SCALE = 0.5;
/** The raw motifs of the plants, by the name of their frame. */
const PLANTS = {
  'grass-0': 'grass-1',
  'grass-1': 'grass-2',
  'grass-2': 'grass-3',
  'flower-0': 'flower-1',
  'flower-1': 'flower-2',
  'flower-2': 'flower-3',
  'flower-3': 'flower-4',
  'lantern-0': 'lantern-1',
  'lantern-1': 'lantern-2',
};
/** The most leaves the sheet gives, and the area in pixels of the sheet below which an island is a speck. */
const LEAVES = {most: 12, area: 1000};
/** Pixels of an atlas frame kept clear around the motif, carrying its colour for the linear filter. */
const MARGIN = 2;
/** The alpha from which a pixel of a motif counts as opaque. */
const OPAQUE = 250;
/** The share of a plant's height, from its lowest pixel up, whose paint says where its foot is. */
const FOOT_BAND = 0.1;

const smoothstep = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The mean colour of the rows `y0` to `y1` (exclusive) of an RGB picture.
 * @param {Buffer} data
 * @param {number} width
 * @param {number} y0
 * @param {number} y1
 * @returns {Rgb}
 */
function meanOfRows(data, width, y0, y1) {
  const sum = [0, 0, 0];
  for (let i = y0 * width; i < y1 * width; i++) for (let c = 0; c < 3; c++) sum[c] += data[i * 3 + c];
  return sum.map((v) => Math.round(v / ((y1 - y0) * width)));
}

/**
 * `sky`, 4096 × 2048, three.js's equirectangular layout: the painted evening sky laid as the band around
 * the horizon, its far hills on the horizon row, stretched to the full turn. The right edge fades over a
 * tenth of the width into the mirror of the left edge, so that the two meet; the warmest afterglow, in
 * the middle of the painting, stays in the middle column. Above the painting the sky fades into the one
 * colour of the painting's top rows, below it into a dark haze-blue, that of its bottom rows, so that the
 * poles are one colour each.
 * @returns {Promise<Picture>}
 */
export async function makeSky() {
  const {width, height, stretch, horizon} = SKY;
  const file = path.join(RAW, 'sky.webp');
  const raw = await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject: true});
  const zenith = meanOfRows(raw.data, raw.info.width, 0, 16);
  const nadir = meanOfRows(raw.data, raw.info.width, raw.info.height - 16, raw.info.height);
  const rows = Math.round(raw.info.height * stretch);
  const band = await sharp(file).removeAlpha().resize(width, rows, {fit: 'fill'}).raw().toBuffer();
  const top = Math.round(height / 2 - horizon * stretch);
  // the sky fades into the zenith over the upper third of the painting above the horizon, and into the
  // nadir over its last rows, which already are nearly that colour
  const [up, down] = [Math.round(horizon * stretch * 0.35), 32];
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) {
    const by = y - top;
    const toZenith = 1 - smoothstep(0, up, by);
    const toNadir = smoothstep(rows - down, rows - 1, by);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (by < 0 || by >= rows) {
        data.set(by < 0 ? zenith : nadir, o);
        continue;
      }
      const mirror = smoothstep(width * (1 - SEAM), width - 1, x);
      const [i, j] = [(by * width + x) * 3, (by * width + width - 1 - x) * 3];
      for (let c = 0; c < 3; c++) {
        const painted = band[i + c] + (band[j + c] - band[i + c]) * mirror;
        const pole = painted + (zenith[c] - painted) * toZenith;
        data[o + c] = Math.round(pole + (nadir[c] - pole) * toNadir);
      }
    }
  }
  return {width, height, data};
}

/**
 * Gives every pixel that is not wholly opaque the colour of the nearest one that is, keeping its alpha:
 * the cut-out kept the white of the paper in its soft edge, which would show as a pale fringe, and the
 * clear pixels then carry the colour of the motif into the mipmaps. Nearest by steps to the 8 neighbours.
 * The body of a cut-out motif comes at alpha 254 rather than 255, a rounding of its coding: from OPAQUE
 * up a pixel counts as opaque and is made so, or its own paint would be painted over.
 * @param {Img} img
 */
export function bleed(img) {
  const {width, height, data} = img;
  const from = new Int32Array(width * height).fill(-1);
  /** @type {number[]} */
  const queue = [];
  for (let p = 0; p < width * height; p++) {
    if (data[p * 4 + 3] < OPAQUE) continue;
    data[p * 4 + 3] = 255;
    from[p] = p;
    queue.push(p);
  }
  for (let k = 0; k < queue.length; k++) {
    const p = queue[k];
    const [x, y] = [p % width, Math.floor(p / width)];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || from[ny * width + nx] >= 0) continue;
        from[ny * width + nx] = from[p];
        queue.push(ny * width + nx);
      }
    }
  }
  for (let p = 0; p < width * height; p++) {
    if (data[p * 4 + 3] === 255 || from[p] < 0) continue;
    data.copyWithin(p * 4, from[p] * 4, from[p] * 4 + 3);
  }
  return img;
}

/**
 * The box of the motif in a frame, grown by MARGIN within the frame, so that the stored rect carries the
 * bled colour around the motif and the filter does not draw the clear black between frames into its edge.
 * @param {Img} img
 */
export function boxOf(img) {
  const b = img.opaqueBounds() ?? {x: 0, y: 0, w: 1, h: 1};
  const [x, y] = [Math.max(0, b.x - MARGIN), Math.max(0, b.y - MARGIN)];
  return {x, y, w: Math.min(img.width, b.x + b.w + MARGIN) - x, h: Math.min(img.height, b.y + b.h + MARGIN) - y};
}

/**
 * A raw picture with alpha, scaled by `scale`; the faintest specks of the cut-out are cleared, or they
 * would widen its box.
 * @param {import('sharp').Sharp} image
 * @param {number} width
 * @param {number} height
 */
async function scaled(image, width, height) {
  const [w, h] = [Math.round(width * SCALE), Math.round(height * SCALE)];
  const data = await image.ensureAlpha().resize(w, h, {fit: 'fill'}).raw().toBuffer();
  for (let i = 3; i < data.length; i += 4) if (data[i] < 4) data[i] = 0;
  return new Img(w, h, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/**
 * One plant as a frame whose foot is in the middle of its bottom edge: the foot is where the paint of the
 * lowest tenth of the plant lies, weighted by its alpha, and the frame is as wide on both sides of it as
 * the plant reaches on its wider side. The narrow side is trimmed again when packed, so the atlas carries
 * no empty half; its `sourceSize` is this frame.
 * @param {string} name
 * @param {Img} img
 * @returns {PackInput}
 */
function plantFrame(name, img) {
  bleed(img);
  const b = img.opaqueBounds() ?? {x: 0, y: 0, w: img.width, h: img.height};
  const band = Math.max(2, Math.round(b.h * FOOT_BAND));
  let [sum, weight] = [0, 0];
  for (let y = b.y + b.h - band; y < b.y + b.h; y++) {
    for (let x = b.x; x < b.x + b.w; x++) {
      const a = img.alpha(x, y);
      sum += (x + 0.5) * a;
      weight += a;
    }
  }
  const foot = Math.round(sum / weight);
  const half = Math.max(foot - b.x, b.x + b.w - foot) + MARGIN;
  const frame = new Img(2 * half, b.h + MARGIN);
  frame.blit(img, 0, 0, {mode: 'copy', sx: foot - half, sy: b.y - MARGIN, w: frame.width, h: frame.height});
  return {name, img: frame, box: boxOf(frame)};
}

/**
 * `plants`: the grass, the flowers and the lantern flowers, each cut free with a clean edge, its foot in
 * the middle of the bottom of its frame, trimmed and packed 4 px apart.
 */
export async function packPlants() {
  const inputs = await Promise.all(
    Object.entries(PLANTS).map(async ([name, file]) => {
      const image = sharp(path.join(RAW, `${file}.webp`));
      const {width = 0, height = 0} = await image.metadata();
      return plantFrame(name, await scaled(image, width, height));
    }),
  );
  return pack(inputs, {padding: 4});
}

/**
 * `leaves`: the single leaves and blossoms of the sheet ComfyUI painted, each an island of paint (alpha
 * above 16, 8-connected) larger than a speck, the largest first, cut out with what of its soft edge lies
 * around it, scaled to half and cleaned; untrimmed frames, the leaf in the middle.
 */
export async function packLeaves() {
  const file = path.join(RAW, 'leaves.webp');
  const {data, info} = await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject: true});
  const {width, height} = info;
  const label = new Int32Array(width * height).fill(-1);
  /** @type {{area: number, x0: number, y0: number, x1: number, y1: number}[]} */
  const islands = [];
  for (let p = 0; p < width * height; p++) {
    if (data[p * 4 + 3] <= 16 || label[p] >= 0) continue;
    const island = {area: 0, x0: width, y0: height, x1: 0, y1: 0};
    label[p] = islands.length;
    const queue = [p];
    for (let k = 0; k < queue.length; k++) {
      const q = queue[k];
      const [x, y] = [q % width, Math.floor(q / width)];
      Object.assign(island, {
        area: island.area + 1,
        x0: Math.min(island.x0, x),
        y0: Math.min(island.y0, y),
        x1: Math.max(island.x1, x),
        y1: Math.max(island.y1, y),
      });
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          const n = ny * width + nx;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || label[n] >= 0 || data[n * 4 + 3] <= 16) continue;
          label[n] = islands.length;
          queue.push(n);
        }
      }
    }
    islands.push(island);
  }
  const kept = islands
    .map((island, index) => ({...island, index}))
    .filter((island) => island.area >= LEAVES.area)
    .sort((a, b) => b.area - a.area || a.y0 - b.y0 || a.x0 - b.x0)
    .slice(0, LEAVES.most);
  const inputs = await Promise.all(
    kept.map(async (island, i) => {
      const pad = 4;
      const [x0, y0] = [Math.max(0, island.x0 - pad), Math.max(0, island.y0 - pad)];
      const [w, h] = [Math.min(width, island.x1 + 1 + pad) - x0, Math.min(height, island.y1 + 1 + pad) - y0];
      const crop = Buffer.alloc(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = (y0 + y) * width + x0 + x;
          // the soft edge belongs to whichever leaf it lies around, the paint of a neighbour does not
          if (label[p] >= 0 && label[p] !== island.index) continue;
          data.copy(crop, (y * w + x) * 4, p * 4, p * 4 + 4);
        }
      }
      const img = await scaled(sharp(crop, {raw: {width: w, height: h, channels: 4}}), w, h);
      return {name: `leaf-${i}`, img: bleed(img)};
    }),
  );
  return pack(inputs, {padding: 4});
}
