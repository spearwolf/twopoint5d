// The brush of gale-wood: single strokes of acrylic that ComfyUI painted on white paper (raw/stamps-*.webp),
// cut out one by one, and a canvas that dabs them. A stroke keeps its bristles and its ragged end, so
// what code paints from them looks painted by hand, while code decides where every dab goes, and so a
// texture closes on itself by construction.
import sharp from 'sharp';
import {Canvas, clamp01} from '../palm-grove/paint.mjs';
import {Rng} from '../lib/image.mjs';

/**
 * One stroke of a sheet: `alpha` how much paint lies on a pixel, `tone` how light it is, 0 to 1 over the
 * stroke, both row by row, `width × height`. A stroke runs along +x, as the sheets were painted.
 * @typedef {object} Stamp
 * @property {number} width
 * @property {number} height
 * @property {Float32Array} tone
 * @property {Float32Array} alpha
 */

/** Below this distance to the paper a pixel is paper, above the upper one wholly paint. */
const PAPER = [18, 70];
/** The alpha that makes a pixel part of a stroke, and the area of a stroke; smaller islands are spatter. */
const CUT = 0.1;
const MIN_AREA = 400;
/** How thin a bridge of spatter between two strokes may be, in pixels of the sheet, to be cut. */
const BRIDGE = 4;

export const smoothstep = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The strokes of one sheet, the largest first.
 * @param {string} file a sheet of strokes on white paper
 * @returns {Promise<Stamp[]>}
 */
export async function loadStamps(file) {
  const {data, info} = await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject: true});
  const {width, height} = info;
  const n = width * height;
  // the paper is what the frame of the sheet shows, its median against a stray stroke at the border
  /** @type {number[][]} */
  const frame = [[], [], []];
  for (let x = 0; x < width; x++)
    for (const y of [0, height - 1]) for (let c = 0; c < 3; c++) frame[c].push(data[(y * width + x) * 3 + c]);
  for (let y = 0; y < height; y++)
    for (const x of [0, width - 1]) for (let c = 0; c < 3; c++) frame[c].push(data[(y * width + x) * 3 + c]);
  const paper = frame.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);

  const alpha = new Float32Array(n);
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const rgb = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    const a = smoothstep(PAPER[0], PAPER[1], Math.hypot(rgb[0] - paper[0], rgb[1] - paper[1], rgb[2] - paper[2]));
    alpha[i] = a;
    if (a <= CUT) continue;
    // the colour of the paint alone, the paper that shows through a thin edge taken out of it
    const [r, g, b] = rgb.map((v, c) => paper[c] + (v - paper[c]) / a);
    light[i] = clamp01((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255);
  }

  // The strokes are the islands of paint, 8-connected. Spatter bridges two strokes now and then: so the
  // cores of the strokes, the paint shrunk by BRIDGE pixels, are found first, every pixel of paint then
  // goes to the core it reaches first, and what no core reaches is an island of its own.
  const paint = Uint8Array.from(alpha, (a) => (a > CUT ? 1 : 0));
  const core = erode(erode(paint, width, height, 1), width, height, width);
  const label = new Int32Array(n).fill(-1);
  let count = 0;
  /**
   * Spreads the labels of `queue` over the unlabelled pixels that `may` lets in.
   * @param {number[]} queue
   * @param {Uint8Array} may
   */
  const spread = (queue, may) => {
    for (let k = 0; k < queue.length; k++) {
      const p = queue[k];
      const [x, y] = [p % width, Math.floor(p / width)];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const q = ny * width + nx;
          if (may[q] && label[q] < 0) {
            label[q] = label[p];
            queue.push(q);
          }
        }
      }
    }
  };
  for (let p = 0; p < n; p++) {
    if (!core[p] || label[p] >= 0) continue;
    label[p] = count++;
    spread([p], core);
  }
  spread(
    [...label.keys()].filter((p) => label[p] >= 0),
    paint,
  );
  for (let p = 0; p < n; p++) {
    if (!paint[p] || label[p] >= 0) continue;
    label[p] = count++;
    spread([p], paint);
  }
  /** @type {{pixels: number[], x0: number, y0: number, x1: number, y1: number}[]} */
  const islands = Array.from({length: count}, () => ({pixels: [], x0: width, y0: height, x1: 0, y1: 0}));
  for (let p = 0; p < n; p++) {
    if (label[p] < 0) continue;
    const island = islands[label[p]];
    const [x, y] = [p % width, Math.floor(p / width)];
    island.pixels.push(p);
    island.x0 = Math.min(island.x0, x);
    island.y0 = Math.min(island.y0, y);
    island.x1 = Math.max(island.x1, x);
    island.y1 = Math.max(island.y1, y);
  }

  return islands
    .filter((island) => island.pixels.length > MIN_AREA)
    .sort((a, b) => b.pixels.length - a.pixels.length || a.y0 - b.y0 || a.x0 - b.x0)
    .map((island) => {
      const [w, h] = [island.x1 - island.x0 + 3, island.y1 - island.y0 + 3];
      const stamp = {width: w, height: h, tone: new Float32Array(w * h), alpha: new Float32Array(w * h)};
      // the tone spread over the stroke, its lightest and darkest specks left out
      const lights = island.pixels.map((p) => light[p]).sort((a, b) => a - b);
      const [lo, hi] = [lights[Math.floor(lights.length * 0.02)], lights[Math.floor(lights.length * 0.98)]];
      for (const p of island.pixels) {
        const o = (Math.floor(p / width) - island.y0 + 1) * w + (p % width) - island.x0 + 1;
        stamp.alpha[o] = alpha[p];
        stamp.tone[o] = clamp01((light[p] - lo) / (hi - lo || 1));
      }
      return stamp;
    });
}

/**
 * The pixels of `mask` whose BRIDGE neighbours along one axis, `step` apart, are all set: run along x
 * with a step of 1, along y with a step of the width.
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {number} step
 */
function erode(mask, width, height, step) {
  const out = new Uint8Array(mask.length);
  const [lines, length, across] = step === 1 ? [height, width, width] : [width, height, 1];
  for (let line = 0; line < lines; line++) {
    const first = line * across;
    let run = 0;
    for (let k = 0; k < length; k++) {
      run = mask[first + k * step] ? run + 1 : 0;
      // a run of 2·BRIDGE + 1 ending here sets the pixel in its middle
      if (run >= 2 * BRIDGE + 1) out[first + (k - BRIDGE) * step] = 1;
    }
  }
  return out;
}

/** @type {WeakMap<Stamp, Stamp[]>} */
const PYRAMIDS = new WeakMap();

/**
 * The stamp at half, a quarter … of its size, so that a small dab averages the bristles under it
 * instead of picking one of them at random.
 * @param {Stamp} stamp
 */
function pyramid(stamp) {
  let levels = PYRAMIDS.get(stamp);
  if (levels) return levels;
  levels = [stamp];
  for (let s = stamp; s.width > 8 && s.height > 8; ) {
    const [w, h] = [Math.ceil(s.width / 2), Math.ceil(s.height / 2)];
    const half = {width: w, height: h, tone: new Float32Array(w * h), alpha: new Float32Array(w * h)};
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let [a, t] = [0, 0];
        for (let k = 0; k < 4; k++) {
          const [sx, sy] = [x * 2 + (k & 1), y * 2 + (k >> 1)];
          if (sx >= s.width || sy >= s.height) continue;
          const i = sy * s.width + sx;
          a += s.alpha[i];
          t += s.tone[i] * s.alpha[i];
        }
        half.alpha[y * w + x] = a / 4;
        half.tone[y * w + x] = a > 0 ? t / a : 0;
      }
    }
    levels.push(half);
    s = half;
  }
  PYRAMIDS.set(stamp, levels);
  return levels;
}

/**
 * A dab of one stamp.
 * @typedef {object} Dab
 * @property {Stamp} stamp
 * @property {number} x where its middle lands, in pixels of the finished texture
 * @property {number} y
 * @property {number} [angle] the direction of the stroke, in radians from +x
 * @property {number} [scale] pixels of the finished texture per pixel of the sheet, across the stroke; along
 *   it the same times `stretch`
 * @property {number[][]} ramp the colours, dark to light
 * @property {number} [toneShift] added to the tone of the stamp before the ramp is read
 * @property {number} [stretch] a factor on the length of the stroke alone, its width kept: the bristle
 *   marks run along a stroke, so they stay bristle marks when it is drawn longer
 * @property {number} [contrast] how far the tone of the stamp spreads around the middle of the ramp; at 1
 *   the colour is read at `stamp.tone + toneShift`
 * @property {number} [opacity]
 * @property {number} seed decides whether the stamp is mirrored across its stroke; the same seed, the same
 *   dab
 */

/** A canvas that paints with the stamps; it wraps, finishes and keeps its ground as `Canvas` does. */
export class StampCanvas extends Canvas {
  /**
   * @param {number} width
   * @param {number} height
   * @param {string} ground
   * @param {number} [alpha]
   * @param {{x?: boolean, y?: boolean}} [wrap]
   */
  constructor(width, height, ground, alpha = 0, wrap = {}) {
    super(width, height, ground, alpha, wrap);
    /** how many pixels of the canvas make one of the finished texture */
    this.over = this.width / width;
  }

  /** @param {Dab} dab */
  dab({stamp, x, y, angle = 0, scale = 1, ramp, toneShift = 0, stretch = 1, contrast = 1, opacity = 1, seed}) {
    const size = scale * this.over;
    // the level whose pixels are at least as large as those of the canvas
    const levels = pyramid(stamp);
    const level = Math.min(levels.length - 1, Math.max(0, Math.floor(Math.log2(1 / size))));
    const s = levels[level];
    const k = size * 2 ** level;
    const flip = new Rng(seed).next() < 0.5 ? -1 : 1;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [cx, cy] = [x * this.over, y * this.over];
    // the box around the turned stamp
    const [hw, hh] = [(s.width / 2) * k * stretch, (s.height / 2) * k];
    const [rx, ry] = [Math.abs(cos) * hw + Math.abs(sin) * hh + 1, Math.abs(sin) * hw + Math.abs(cos) * hh + 1];
    const d = this.data;
    for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py++) {
      for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
        // the pixel of the canvas back into the stamp: unturned, unscaled, from its middle
        const [dx, dy] = [px + 0.5 - cx, py + 0.5 - cy];
        const u = (dx * cos + dy * sin) / (k * stretch) + s.width / 2 - 0.5;
        const v = (flip * (dy * cos - dx * sin)) / k + s.height / 2 - 0.5;
        if (u < -1 || v < -1 || u > s.width || v > s.height) continue;
        const [a, tone] = sample(s, u, v);
        const cover = a * opacity;
        if (cover < 0.004) continue;
        let [tx, ty] = [px, py];
        if (this.wrapX) tx = ((tx % this.width) + this.width) % this.width;
        if (this.wrapY) ty = ((ty % this.height) + this.height) % this.height;
        if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) continue;
        const i = (ty * this.width + tx) * 4;
        const at = clamp01(0.5 + (tone - 0.5) * contrast + toneShift) * (ramp.length - 1);
        const j = Math.min(Math.floor(at), ramp.length - 2);
        // paint over paint mixes by its cover, paint on the clear ground replaces its colour
        const keep = d[i + 3] === 0 ? 0 : 1 - cover;
        for (let c = 0; c < 3; c++) {
          const colour = ramp[j][c] + (ramp[j + 1][c] - ramp[j][c]) * (at - j);
          d[i + c] = d[i + c] * keep + colour * (1 - keep);
        }
        d[i + 3] = d[i + 3] + (255 - d[i + 3]) * cover;
      }
    }
  }
}

/**
 * Alpha and tone of a stamp between its pixels; the tone is weighted by the paint, so the paper around a
 * stroke does not pull it.
 * @param {Stamp} s
 * @param {number} u
 * @param {number} v
 * @returns {[number, number]}
 */
function sample(s, u, v) {
  const [x0, y0] = [Math.floor(u), Math.floor(v)];
  const [fx, fy] = [u - x0, v - y0];
  let [a, t] = [0, 0];
  for (let k = 0; k < 4; k++) {
    const [x, y] = [x0 + (k & 1), y0 + (k >> 1)];
    if (x < 0 || y < 0 || x >= s.width || y >= s.height) continue;
    const w = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
    const i = y * s.width + x;
    a += w * s.alpha[i];
    t += w * s.alpha[i] * s.tone[i];
  }
  return [a, a > 0 ? t / a : 0];
}
