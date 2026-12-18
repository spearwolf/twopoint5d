// The painted textures of the palms, stroke by stroke: every leaflet, every scale of the bark and
// every date is a brush stroke with bristles of its own. What is painted is the colour of the plant,
// no sun and no cast shadow, as the light falls on it at run time, on the mesh and on its impostor.
import sharp from 'sharp';
import {hex, Rng, valueNoise} from '../lib/image.mjs';

/** @typedef {[number, number]} Point */
/** @typedef {(t: number) => number} Curve */

/**
 * One stroke of the brush, along a quadratic Bézier curve.
 * @typedef {object} Stroke
 * @property {Point} from
 * @property {Point} to
 * @property {number} [bend] how far the middle is pulled aside, as a share of the length
 * @property {number} width half the width at its widest, in pixels of the finished texture
 * @property {Curve} [profile] the width along the stroke, 0 to 1
 * @property {number[][]} ramp the colours, dark to light
 * @property {(t: number, v: number) => number} tone where on the ramp, for the way `t` along the stroke
 *   and the place `v` across it, −1 to 1
 * @property {number} [bristle] how much the tone changes from bristle to bristle
 * @property {number} [ragged] how far the bristles end before the stroke does, 0 to 1
 * @property {number} [dry] the share of the stroke the brush skips, 0 to 1
 * @property {number} [opacity]
 * @property {number} seed
 */

/** The textures are painted twice as large and scaled down, which smooths every edge. */
const SUPER = 2;

export const clamp01 = (/** @type {number} */ v) => Math.max(0, Math.min(1, v));
export const ramp = (/** @type {string[]} */ ...colours) => colours.map((c) => hex(c).slice(0, 3));

const GREEN = ramp('#123c44', '#185651', '#24735f', '#459268', '#8bb45a', '#d2c964', '#f6e29a');
const SPRING = ramp('#24604f', '#47854f', '#7ba655', '#abbd62', '#dcd68c');
const DRY = ramp('#4b3230', '#775039', '#a5754a', '#cda063', '#e6c88a', '#f4e4b8');
const RACHIS = ramp('#4f6b3c', '#93994c', '#cdbf6c', '#f1e3a4');
const BARK = ramp('#33242b', '#54393a', '#7b5444', '#a27453', '#c59a6e', '#e2c193', '#f3dfba');
const STUB = ramp('#4d3a30', '#7f5a3c', '#b07e48', '#cfa35c', '#dcc27a', '#efe0a8');
const DATES = ramp('#5c2420', '#93391f', '#c95c22', '#e98a2e', '#f8bd57', '#ffe6a0');

/**
 * A canvas of straight RGBA, `width × height` pixels of the finished texture. With `wrap` a stroke that
 * leaves it at one edge comes back in at the other, so that the picture tiles along that axis.
 */
export class Canvas {
  /**
   * @param {number} width
   * @param {number} height
   * @param {string} ground the colour under the strokes, clear but carried into the mipmaps
   * @param {number} [alpha] the alpha of the ground
   * @param {{x?: boolean, y?: boolean}} [wrap]
   */
  constructor(width, height, ground, alpha = 0, wrap = {}) {
    this.width = width * SUPER;
    this.height = height * SUPER;
    this.wrapX = wrap.x ?? false;
    this.wrapY = wrap.y ?? false;
    this.data = new Uint8ClampedArray(this.width * this.height * 4);
    const [r, g, b] = hex(ground);
    for (let i = 0; i < this.data.length; i += 4) this.data.set([r, g, b, alpha], i);
  }

  /** @param {Stroke} stroke */
  stroke({from, to, bend = 0, width, profile, ramp, tone, bristle = 0.3, ragged = 0.1, dry = 0, opacity = 1, seed}) {
    const [x0, y0, x2, y2] = [from[0], from[1], to[0], to[1]].map((v) => v * SUPER);
    const [dx, dy] = [x2 - x0, y2 - y0];
    const x1 = (x0 + x2) / 2 - dy * bend;
    const y1 = (y0 + y2) / 2 + dx * bend;
    const steps = Math.ceil(Math.hypot(dx, dy) * (1 + Math.abs(bend)) * 1.6);
    const half = width * SUPER;
    const lanes = Math.ceil(half * 3.2);
    for (let l = 0; l <= lanes; l++) {
      const v = (l / lanes) * 2 - 1;
      const end = 1 - ragged * valueNoise(v * 5 + 9, 0.5, seed + 1);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        if (t > end) break;
        if (dry > 0 && valueNoise(v * 7 + 20, t * 9, seed + 2) < dry * (0.35 + t)) continue;
        const w = half * (profile ? profile(t) : 1);
        if (w < 0.3) continue;
        const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
        const tx = (1 - t) * (x1 - x0) + t * (x2 - x1);
        const ty = (1 - t) * (y1 - y0) + t * (y2 - y1);
        const length = Math.hypot(tx, ty) || 1;
        let x = Math.round(a * x0 + b * x1 + c * x2 - (ty / length) * v * w);
        let y = Math.round(a * y0 + b * y1 + c * y2 + (tx / length) * v * w);
        if (this.wrapX) x = ((x % this.width) + this.width) % this.width;
        if (this.wrapY) y = ((y % this.height) + this.height) % this.height;
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
        const streak = 0.7 * valueNoise(v * 4 + 31, t * 2.5, seed) + 0.3 * valueNoise(v * 11 + 57, t * 6, seed + 3);
        this.#put((y * this.width + x) * 4, ramp, tone(t, v) + (streak - 0.5) * 2 * bristle, opacity);
      }
    }
  }

  /**
   * @param {number} i
   * @param {number[][]} ramp
   * @param {number} tone
   * @param {number} opacity
   */
  #put(i, ramp, tone, opacity) {
    const at = clamp01(tone) * (ramp.length - 1);
    const k = Math.min(Math.floor(at), ramp.length - 2);
    const d = this.data;
    const keep = d[i + 3] === 0 ? 0 : 1 - opacity;
    for (let c = 0; c < 3; c++) {
      const colour = ramp[k][c] + (ramp[k + 1][c] - ramp[k][c]) * (at - k);
      d[i + c] = d[i + c] * keep + colour * (1 - keep);
    }
    d[i + 3] = 255;
  }

  /** The finished picture, half as large, its colour averaged by coverage. */
  finish() {
    const [w, h] = [this.width / SUPER, this.height / SUPER];
    const out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sum = [0, 0, 0, 0];
        for (let k = 0; k < SUPER * SUPER; k++) {
          const i = ((y * SUPER + (k >> 1)) * this.width + x * SUPER + (k & 1)) * 4;
          // a clear pixel still counts a little: alone, it hands on the colour of the ground
          const a = this.data[i + 3] + 0.01;
          for (let c = 0; c < 3; c++) sum[c] += this.data[i + c] * a;
          sum[3] += a;
        }
        const o = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) out[o + c] = Math.round(sum[c] / sum[3]);
        out[o + 3] = Math.round(sum[3] / (SUPER * SUPER));
      }
    }
    return {width: w, height: h, data: out};
  }
}

/** A leaflet: quickly broad, long at its width, pointed. */
export const LEAFLET = (/** @type {number} */ t) => Math.min(1, 0.35 + t * 3.2) * (1 - t ** 3.2) ** 0.8;

/**
 * One frond, its stalk on the left, its tip on the right, its rib along the middle: 4 times as long as
 * it is wide. The leaflets overlap along the rib and part towards their tips, so that a frond keeps its
 * body when it is drawn ten pixels wide.
 * @param {object} look
 * @param {number} look.seed
 * @param {string} look.ground
 * @param {number[][]} look.ramp
 * @param {number[][]} look.rib
 * @param {number} look.pairs
 * @param {number} look.missing the share of leaflets that are gone
 * @param {number} look.droop how far the leaflets hang back from the direction of the rib
 * @param {number} look.light how far up the ramp it is painted
 */
function frond({seed, ground, ramp, rib, pairs, missing, droop, light}) {
  const [w, h] = [2048, 512];
  const c = new Canvas(w, h, ground);
  const rng = new Rng(seed);
  const middle = h / 2;
  const reach = (/** @type {number} */ s) =>
    (h / 2 - 14) * Math.min(1, 0.4 + s * 2.8) * (1 - 0.93 * Math.max(0, (s - 0.34) / 0.66) ** 1.45);

  /**
   * @param {number} i
   * @param {number} side
   * @param {boolean} under the rank behind, darker, in the gaps of the one before
   */
  const leaflet = (i, side, under) => {
    const s = (i + (under ? 0.5 : 0) + rng.range(-0.22, 0.22)) / pairs;
    const x = w * (0.1 + 0.865 * s);
    const angle = (64 - 44 * s + (under ? 7 : 0) + droop * rng.range(0.4, 1) + rng.range(-5, 5)) * (Math.PI / 180);
    const across = reach(s) * rng.range(0.84, 1) * (under ? 0.92 : 1);
    const length = Math.min(across / Math.sin(angle), w - 10 - x > 60 ? (w - 10 - x) / Math.cos(angle) : 60);
    if (rng.next() < missing) return;
    /** @type {Point} */
    const from = [x, middle + side * 3];
    /** @type {Point} */
    const to = [x + Math.cos(angle) * length, middle + side * Math.sin(angle) * length];
    const base = light + rng.range(-0.1, 0.1) - (under ? 0.2 : 0);
    const bend = -side * rng.range(0.02, 0.1);
    const width = (under ? 16.5 : 15) * (1 - 0.35 * s) * rng.range(0.85, 1.12);
    c.stroke({
      from,
      to,
      bend,
      width,
      profile: LEAFLET,
      ramp,
      // darker at the rib, warm at the tip, and the edge that looks to the tip of the frond the lighter one
      tone: (t, v) => base + 0.06 * t + 0.34 * t * t - 0.18 * side * v,
      bristle: 0.16,
      ragged: 0.12,
      seed: rng.int(1, 1e6),
    });
    if (under) return;
    // the light edge, laid on with an almost dry brush
    const shift = -side * width * 0.42;
    c.stroke({
      from: [from[0] - shift * side * 0.5 + length * 0.12, from[1] + side * length * 0.12],
      to: [to[0] - 3, to[1] - side * 5],
      bend: bend * 1.5,
      width: width * 0.36,
      profile: LEAFLET,
      ramp,
      tone: (t) => base + 0.24 + 0.34 * t,
      bristle: 0.2,
      ragged: 0.35,
      dry: 0.42,
      seed: rng.int(1, 1e6),
    });
  };

  for (const under of [true, false])
    for (let i = 0; i < pairs; i++) for (const side of i % 2 ? [1, -1] : [-1, 1]) leaflet(i, side, under);
  // the tuft at the tip
  for (let i = -2; i <= 2; i++) {
    c.stroke({
      from: [w * 0.94, middle],
      to: [w - 12 - Math.abs(i) * 14, middle + i * 13],
      width: 9,
      profile: LEAFLET,
      ramp,
      tone: (t) => light + 0.1 + 0.3 * t,
      seed: rng.int(1, 1e6),
    });
  }
  // the spines at the foot of the stalk
  for (let i = 0; i < 9; i++) {
    const x = w * (0.035 + i * 0.011);
    for (const side of [-1, 1]) {
      c.stroke({
        from: [x, middle],
        to: [x + 34 + i * 4, middle + side * (34 + i * 7)],
        width: 6,
        profile: LEAFLET,
        ramp: rib,
        tone: (t) => 0.35 + 0.4 * t,
        seed: rng.int(1, 1e6),
      });
    }
  }
  // the rib: a broad stroke of shade, the stalk over it, a light line along that
  /** @type {[number, number, number, number][]} */
  const strokes = [
    [0, 30, 0.12, 0],
    [0, 22, 0.55, 0],
    [-5, 7, 0.95, 0.3],
  ];
  for (const [dy, width, tone, dry] of strokes) {
    c.stroke({
      from: [0, middle + dy],
      to: [w * 0.975, middle + dy * 0.2],
      width,
      profile: (t) => 1 - 0.84 * t ** 0.7,
      ramp: rib,
      tone: (t) => tone + 0.06 * Math.sin(t * 40),
      bristle: 0.22,
      dry,
      seed: rng.int(1, 1e6),
    });
  }
  return c.finish();
}

/** A bunch of dates on its arched stalk: stalk on the left, the fruits hanging to the right. */
function dates(/** @type {number} */ seed) {
  const [w, h] = [1024, 512];
  const c = new Canvas(w, h, '#a5501f');
  const rng = new Rng(seed);
  const middle = h / 2;
  /** @type {Point[]} */
  const fruits = [];
  for (let i = 0; i < 26; i++) {
    const spread = rng.range(-1, 1);
    /** @type {Point} */
    const to = [w * rng.range(0.66, 0.93) - Math.abs(spread) * 110, middle + spread * 165];
    c.stroke({
      from: [w * 0.34, middle],
      to,
      bend: -spread * 0.14,
      width: 7,
      ramp: DATES,
      tone: () => 0.55 + 0.1 * spread,
      bristle: 0.25,
      seed: rng.int(1, 1e6),
    });
    for (let k = 0; k < 11; k++) {
      const t = 0.3 + (k / 10) * 0.72;
      fruits.push([
        w * 0.34 + (to[0] - w * 0.34) * t + rng.range(-16, 16),
        middle + (to[1] - middle) * t ** 0.8 + rng.range(-24, 24),
      ]);
    }
  }
  c.stroke({
    from: [0, middle],
    to: [w * 0.42, middle],
    width: 21,
    profile: (t) => 1 - 0.35 * t,
    ramp: DATES,
    tone: (_t, v) => 0.68 - 0.2 * v,
    bristle: 0.25,
    seed: rng.int(1, 1e6),
  });
  for (const [x, y] of fruits) {
    const tone = rng.range(0.12, 0.62);
    c.stroke({
      from: [x - 17, y],
      to: [x + 19, y + rng.range(-7, 7)],
      width: 15,
      profile: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
      ramp: DATES,
      tone: (t, v) => tone - 0.22 * v - 0.12 * t,
      bristle: 0.12,
      ragged: 0,
      seed: rng.int(1, 1e6),
    });
  }
  return c.finish();
}

/** The spear: the youngest leaves, still folded, standing in the heart of the crown. */
function spear(/** @type {number} */ seed) {
  const [w, h] = [1024, 512];
  const c = new Canvas(w, h, '#7fa255');
  const rng = new Rng(seed);
  for (let i = 0; i < 46; i++) {
    const spread = ((i * 0.618) % 1) * 2 - 1;
    const far = w * rng.range(0.72, 0.985) - Math.abs(spread) * 170;
    c.stroke({
      from: [0, h / 2 + spread * 70],
      to: [far, h / 2 + spread * 190],
      bend: spread * 0.05,
      width: rng.range(15, 24),
      profile: LEAFLET,
      ramp: SPRING,
      tone: (t, v) => 0.2 + 0.4 * t + (i / 46) * 0.25 - 0.12 * v,
      bristle: 0.2,
      ragged: 0.15,
      seed: rng.int(1, 1e6),
    });
  }
  return c.finish();
}

/**
 * One scale of the bark, the stump of a leaf cut off long ago: the rhomb stands on its tip in the
 * square, its stump at 0.64 of the height, where the cut face meets the scale.
 * @param {number} seed
 * @param {number[][]} ramp
 * @param {number} light
 */
function scale(seed, ramp, light) {
  const size = 256;
  const c = new Canvas(size, size, '#4a3233', 255);
  const rng = new Rng(seed);
  // fibres in the joints, all over the square
  for (let i = 0; i < 44; i++) {
    const x = rng.range(-10, size + 10);
    const y = rng.range(0, size);
    const tone = rng.pick([0.1, 0.2]);
    c.stroke({
      from: [x, y + 40],
      to: [x + rng.range(-26, 26), y - 45],
      width: rng.range(4, 10),
      ramp: BARK,
      tone: () => tone,
      bristle: 0.22,
      ragged: 0.5,
      dry: 0.2,
      seed: rng.int(1, 1e6),
    });
  }
  const [mid, stump] = [size / 2, size * 0.36];
  // the scale, in strokes from its lower tip up and outwards
  const strokes = 15;
  for (let i = 0; i < strokes; i++) {
    const u = (((i * 7) % strokes) / (strokes - 1)) * 2 - 1;
    const topY = stump + Math.abs(u) * (size * 0.5 - stump) + 4;
    const tone = light + rng.range(-0.13, 0.13) - Math.abs(u) * 0.1;
    c.stroke({
      from: [mid + u * 24, size * 0.95 - Math.abs(u) * 34],
      to: [mid + u * size * 0.43, topY],
      bend: u * 0.1,
      width: rng.range(11, 17),
      profile: (t) => 0.45 + 0.55 * t,
      ramp,
      tone: (t) => tone - 0.12 + 0.3 * t,
      bristle: 0.24,
      ragged: 0.14,
      seed: rng.int(1, 1e6),
    });
  }
  // the cut face above it, pale, its strokes across
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const y = stump + 14 - t * (stump - 22);
    const half = size * 0.4 * (1 - t * 0.86);
    const tone = light + 0.24 + rng.range(-0.08, 0.08) - t * 0.34;
    c.stroke({
      from: [mid - half, y + half * 0.2],
      to: [mid + half, y + half * 0.2 + rng.range(-5, 5)],
      bend: -0.13,
      width: 11,
      profile: (s) => 0.4 + 0.6 * Math.sin(Math.PI * s),
      ramp,
      tone: () => tone,
      bristle: 0.2,
      ragged: 0.15,
      seed: rng.int(1, 1e6),
    });
  }
  // the light rim where both meet
  c.stroke({
    from: [mid - size * 0.4, size * 0.47],
    to: [mid + size * 0.4, size * 0.47],
    bend: -0.16,
    width: 6,
    profile: (s) => 0.3 + 0.7 * Math.sin(Math.PI * s),
    ramp,
    tone: () => light + 0.46,
    bristle: 0.2,
    dry: 0.28,
    seed: rng.int(1, 1e6),
  });
  return c.finish();
}

/**
 * @param {number} width
 * @param {number} height
 * @param {[{width: number, height: number, data: Buffer}, number, number][]} parts each with its left and top
 */
export function sheet(width, height, parts) {
  const data = Buffer.alloc(width * height * 4);
  for (const [part, left, top] of parts) {
    for (let y = 0; y < part.height; y++) {
      part.data.copy(data, ((top + y) * width + left) * 4, y * part.width * 4, (y + 1) * part.width * 4);
    }
  }
  return sharp(data, {raw: {width, height, channels: 4}});
}

/**
 * `fronds.webp`, 2048 × 2048: two green fronds, a dry one, and in the last row the dates and the spear.
 * The clear pixels keep the colour of the leaves (`exact`), or the mipmaps would darken every edge.
 */
export function paintFronds() {
  const green = {ramp: GREEN, rib: RACHIS, ground: '#3d8259'};
  return sheet(2048, 2048, [
    [frond({...green, seed: 11, pairs: 50, missing: 0.02, droop: 0, light: 0.3}), 0, 0],
    [frond({...green, seed: 23, pairs: 45, missing: 0.07, droop: 9, light: 0.24}), 0, 512],
    [frond({seed: 37, ramp: DRY, rib: DRY, ground: '#ab7f51', pairs: 42, missing: 0.1, droop: 16, light: 0.28}), 0, 1024],
    [dates(41), 0, 1536],
    [spear(53), 1024, 1536],
  ])
    .webp({quality: 82, alphaQuality: 80, effort: 6, smartSubsample: true, exact: true})
    .toBuffer();
}

/** `bark.webp`, 1024 × 512: six old scales and, at the end of the second row, two young ones. */
export function paintBark() {
  const tiles = Array.from({length: 8}, (_, i) => /** @type {const} */ ([i < 6 ? BARK : STUB, 0.4 + 0.05 * (i % 3)]));
  return sheet(
    1024,
    512,
    tiles.map(([colours, light], i) => [scale(101 + i * 7, colours, light), (i % 4) * 256, (i >> 2) * 256]),
  )
    .removeAlpha()
    .webp({quality: 84, effort: 6, smartSubsample: true})
    .toBuffer();
}
