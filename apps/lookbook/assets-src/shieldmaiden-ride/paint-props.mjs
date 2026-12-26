// The painted textures of the props of shieldmaiden-ride: one atlas of granite, wood, turf, straw, sail
// and shields, and the carving of the runestone on a texture of its own. As for the trees, only the
// colour of the things is painted, no sun.
import {Rng, valueNoise} from '../lib/image.mjs';
import {Canvas, clamp01, LEAFLET, ramp, sheet} from '../palm-grove/paint.mjs';

/** @typedef {import('../palm-grove/paint.mjs').Point} Point */

const GRANITE = ramp('#5d6379', '#747b90', '#8b92a3', '#a3a9b3', '#bdc0c2', '#d8d7d0');
const LICHEN = ramp('#a9a562', '#c6bf76', '#dfd89a');
const MOSS = ramp('#3d6b32', '#548636', '#73a33c', '#97bf4a', '#bfd766', '#e0eb92');
const TURF = ramp('#3f7634', '#5a9438', '#7bb240', '#a0ca4e', '#c8df6c', '#ecf2a0');
const WOOD = ramp('#4b3532', '#6b4a3c', '#8c6347', '#ab7f55', '#c79f6c', '#e2c18c');
const SILVER = ramp('#544b52', '#756a6c', '#958783', '#b3a498', '#cdbfae', '#e6dac6');
const TAR = ramp('#2f2329', '#463034', '#60413b', '#7c5545', '#996d52', '#b58a68');
const STRAW = ramp('#8a5f2c', '#b18236', '#d2a445', '#ebc45c', '#f8dd82', '#fff0b4');
const RED = ramp('#7c1c22', '#a62a28', '#c93f30', '#df5a40', '#ee7d5c');
const CREAM = ramp('#c9b48e', '#dfcda6', '#efe2c0', '#f9f0d8', '#fffaea');
const BLUE = ramp('#1f4468', '#2b5f8a', '#3e7fae', '#5fa0c8', '#93c4dc');
const GOLD = ramp('#8a5a1c', '#b98026', '#dfa834', '#f5cb54', '#ffe894');
const IRON = ramp('#3c4150', '#565d6e', '#777f8e', '#a0a7b0', '#ccd1d4');

const lens = (/** @type {number} */ t) => Math.sin(Math.PI * t) ** 0.6;
const slab = (/** @type {number} */ t) => Math.min(1, 7 * t + 0.4, 7 * (1 - t) + 0.4);

/** Granite: broad, flat strokes in few directions, as cut by a chisel, fine cracks and a little lichen. */
function granite() {
  const size = 1024;
  const c = new Canvas(size, size, '#8b92a3', 255, {x: true, y: true});
  const rng = new Rng(101);
  for (let i = 0; i < 520; i++) {
    const [x, y] = [rng.range(0, size), rng.range(0, size)];
    const a = rng.pick([0.35, 1.2, 2.3]) + rng.range(-0.25, 0.25);
    const long = rng.range(60, 190);
    // tones in large fields, so that a face has a drawing from afar
    const field = valueNoise(x / 190, y / 190, 7, 5, 5);
    const tone = 0.24 + 0.42 * field + rng.range(-0.08, 0.08);
    c.stroke({
      from: [x, y],
      to: [x + Math.cos(a) * long, y + Math.sin(a) * long],
      width: rng.range(16, 44),
      profile: slab,
      ramp: GRANITE,
      tone: (_t, v) => tone + 0.05 * v,
      bristle: 0.06,
      ragged: 0.12,
      seed: rng.int(1, 1e6),
    });
  }
  for (let i = 0; i < 30; i++) {
    let [x, y] = [rng.range(0, size), rng.range(0, size)];
    let a = rng.range(0, 6.3);
    for (let k = 0; k < 4; k++) {
      const long = rng.range(18, 60);
      /** @type {Point} */
      const to = [x + Math.cos(a) * long, y + Math.sin(a) * long];
      c.stroke({from: [x, y], to, width: 2.6 - k * 0.4, ramp: GRANITE, tone: () => 0.02, bristle: 0.04, seed: rng.int(1, 1e6)});
      c.stroke({
        from: [x + 3, y + 3],
        to: [to[0] + 3, to[1] + 3],
        width: 1.8,
        ramp: GRANITE,
        tone: () => 0.72,
        bristle: 0.05,
        dry: 0.3,
        seed: rng.int(1, 1e6),
      });
      [x, y] = to;
      a += rng.range(-0.8, 0.8);
    }
  }
  for (let i = 0; i < 26; i++) {
    const [x, y] = [rng.range(0, size), rng.range(0, size)];
    for (let k = 0; k < 9; k++) {
      const [dx, dy, r] = [rng.range(-26, 26), rng.range(-24, 24), rng.range(4, 13)];
      c.stroke({
        from: [x + dx - r, y + dy],
        to: [x + dx + r, y + dy],
        width: r * 0.9,
        profile: lens,
        ramp: LICHEN,
        tone: () => rng.range(0.1, 0.8),
        bristle: 0.1,
        opacity: 0.8,
        seed: rng.int(1, 1e6),
      });
    }
  }
  return c.finish();
}

/** Blades or cushions, packed until nothing of the ground shows. */
function growth(
  /** @type {number} */ seed,
  /** @type {number[][]} */ colours,
  /** @type {number} */ long,
  /** @type {number} */ wide,
  /** @type {number} */ count,
  flowers = false,
) {
  const size = 512;
  const c = new Canvas(size, size, '#6fa23c', 255, {x: true, y: true});
  const rng = new Rng(seed);
  for (let i = 0; i < count; i++) {
    const f = i / count;
    const [x, y] = [rng.range(0, size), rng.range(0, size)];
    const a = -Math.PI / 2 + rng.range(-0.7, 0.7);
    const field = valueNoise(x / 85, y / 85, seed, 6, 6);
    const own = long * rng.range(0.7, 1.25);
    c.stroke({
      from: [x, y],
      to: [x + Math.cos(a) * own, y + Math.sin(a) * own],
      bend: rng.range(-0.15, 0.15),
      width: wide * rng.range(0.8, 1.2),
      profile: LEAFLET,
      ramp: colours,
      tone: (t) => 0.05 + 0.3 * f + 0.3 * field + 0.2 * t + rng.range(-0.01, 0.01),
      bristle: 0.06,
      seed: rng.int(1, 1e6),
    });
  }
  if (flowers) {
    for (let i = 0; i < 34; i++) {
      const [x, y] = [rng.range(0, size), rng.range(0, size)];
      const petals = rng.pick([CREAM, CREAM, GOLD]);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + i;
        c.stroke({
          from: [x, y],
          to: [x + Math.cos(a) * 9, y + Math.sin(a) * 9],
          width: 3.6,
          profile: lens,
          ramp: petals,
          tone: () => 0.8,
          bristle: 0.05,
          seed: rng.int(1, 1e6),
        });
      }
      c.stroke({from: [x - 2, y], to: [x + 2, y], width: 2.4, ramp: GOLD, tone: () => 0.5, seed: 1});
    }
  }
  return c.finish();
}

/** Four boards lying across the picture, 128 pixels each: warm, silver, tarred, and split wood. */
function boards() {
  const [w, h] = [1024, 512];
  const c = new Canvas(w, h, '#6b4a3c', 255, {x: true});
  const rng = new Rng(131);
  for (const [row, colours] of [WOOD, SILVER, TAR, WOOD].entries()) {
    const top = row * 128;
    for (let i = 0; i < 130; i++) {
      const y = top + 5 + rng.next() * 118;
      const x = rng.range(0, w);
      const tone = 0.42 + 0.22 * (valueNoise(y / 17, row, 3) - 0.5) * 2 + rng.range(-0.1, 0.1);
      const room = Math.min(y - top, top + 128 - y);
      c.stroke({
        from: [x, y],
        to: [x + rng.range(160, 420), y + rng.range(-3, 3)],
        width: Math.min(room, rng.range(4, 13)),
        profile: slab,
        ramp: colours,
        tone: () => tone,
        bristle: 0.12,
        ragged: 0.2,
        seed: rng.int(1, 1e6),
      });
    }
    // grain, knots, and the worn edges
    for (let i = 0; i < 22; i++) {
      const y = top + rng.range(12, 116);
      const x = rng.range(0, w);
      c.stroke({
        from: [x, y],
        to: [x + rng.range(70, 260), y + rng.range(-4, 4)],
        bend: rng.range(-0.02, 0.02),
        width: rng.range(1.2, 2.6),
        profile: lens,
        ramp: colours,
        tone: () => 0.04,
        bristle: 0.05,
        seed: rng.int(1, 1e6),
      });
    }
    for (let i = 0; i < 3; i++) {
      const [x, y] = [(i + rng.range(0.2, 0.8)) * (w / 3), top + rng.range(40, 88)];
      for (let k = 3; k > 0; k--)
        c.stroke({
          from: [x - k * 9, y],
          to: [x + k * 9, y],
          width: k * 5,
          profile: lens,
          ramp: colours,
          tone: () => 0.5 - k * 0.12 + (k === 1 ? -0.2 : 0),
          bristle: 0.06,
          seed: rng.int(1, 1e6),
        });
    }
    for (let x = 0; x < w; x += 128) {
      c.stroke({
        from: [x, top + 6],
        to: [x + 140, top + 6],
        width: 5,
        ramp: colours,
        tone: () => 0.82,
        bristle: 0.1,
        dry: 0.25,
        seed: rng.int(1, 1e6),
      });
      c.stroke({
        from: [x, top + 124],
        to: [x + 140, top + 124],
        width: 4,
        ramp: colours,
        tone: () => 0.04,
        bristle: 0.05,
        seed: rng.int(1, 1e6),
      });
    }
  }
  return c.finish();
}

/**
 * A ring of short strokes along a circle.
 * @param {Canvas} c
 * @param {Rng} rng
 * @param {Point} mid
 * @param {number} r
 * @param {number} width
 * @param {number[][]} colours
 * @param {(a: number) => number} tone
 * @param {number} [dry]
 */
function ring(c, rng, mid, r, width, colours, tone, dry = 0) {
  const n = Math.max(14, Math.round((r * 6.28) / 22));
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * Math.PI * 2, ((k + 1.35) / n) * Math.PI * 2];
    c.stroke({
      from: [mid[0] + Math.cos(a) * r, mid[1] + Math.sin(a) * r],
      to: [mid[0] + Math.cos(b) * r, mid[1] + Math.sin(b) * r],
      bend: (b - a) / 8,
      width,
      ramp: colours,
      tone: (_t, v) => tone(a) + 0.04 * v,
      bristle: 0.12,
      ragged: 0.15,
      dry,
      seed: rng.int(1, 1e6),
    });
  }
}

/** The face of the target: coils of straw, and on them rings of paint, worn where the arrows went in. */
function targetFace() {
  const size = 512;
  const c = new Canvas(size, size, '#d2a445', 255);
  const rng = new Rng(151);
  /** @type {Point} */
  const mid = [256, 256];
  for (let r = 4; r < 370; r += 15) {
    ring(c, rng, mid, r, 9.5, STRAW, () => 0.5 + rng.range(-0.14, 0.14));
    ring(c, rng, mid, r + 7.5, 1.8, STRAW, () => 0.04);
  }
  /** @type {[number, number, number[][], number][]} from, to, paint, tone */
  const paint = [
    [176, 222, CREAM, 0.6],
    [130, 176, RED, 0.45],
    [86, 130, CREAM, 0.62],
    [42, 86, RED, 0.5],
    [0, 42, GOLD, 0.6],
  ];
  for (const [from, to, colours, tone] of paint) {
    for (let r = from + 5; r < to; r += 11) ring(c, rng, mid, r, 7.5, colours, () => tone + rng.range(-0.12, 0.12), 0.1);
    for (let r = Math.ceil(from / 15) * 15 + 11.5; r < to; r += 15) ring(c, rng, mid, r, 1.5, colours, () => 0.05, 0.3);
  }
  for (let i = 0; i < 16; i++) {
    const a = rng.range(0, 6.3);
    const r = rng.range(8, 190);
    const [x, y] = [256 + Math.cos(a) * r, 256 + Math.sin(a) * r];
    c.stroke({from: [x - 5, y], to: [x + 5, y], width: 4.5, profile: lens, ramp: TAR, tone: () => 0, bristle: 0.02, seed: 3});
    for (let k = 0; k < 5; k++) {
      const b = rng.range(0, 6.3);
      c.stroke({
        from: [x, y],
        to: [x + Math.cos(b) * 16, y + Math.sin(b) * 16],
        width: 1.8,
        profile: LEAFLET,
        ramp: STRAW,
        tone: () => 0.8,
        seed: rng.int(1, 1e6),
      });
    }
  }
  return c.finish();
}

/** Straw lying across the picture in bundles, tied at both ends of a repeat. */
function straw() {
  const [w, h] = [512, 256];
  const c = new Canvas(w, h, '#b18236', 255, {x: true, y: true});
  const rng = new Rng(157);
  for (let i = 0; i < 420; i++) {
    const [x, y] = [rng.range(0, w), rng.range(0, h)];
    const row = (y % 64) / 64;
    c.stroke({
      from: [x, y],
      to: [x + rng.range(60, 170), y + rng.range(-9, 9)],
      width: rng.range(2.4, 6),
      profile: slab,
      ramp: STRAW,
      tone: () => 0.16 + 0.55 * Math.sin(Math.PI * row) + rng.range(-0.14, 0.14),
      bristle: 0.1,
      seed: rng.int(1, 1e6),
    });
  }
  for (const x of [40, 296])
    for (let k = 0; k < 3; k++)
      c.stroke({
        from: [x + k * 9, 0],
        to: [x + k * 9 + 12, h],
        width: 4,
        ramp: TAR,
        tone: () => 0.5 + 0.1 * k,
        bristle: 0.1,
        seed: rng.int(1, 1e6),
      });
  return c.finish();
}

/** The sail: cream wool with broad red stripes, the seams of its cloths, and a knot of gold. */
function sail() {
  const [w, h] = [1024, 512];
  const c = new Canvas(w, h, '#efe2c0', 255);
  const rng = new Rng(163);
  const stripes = 9;
  for (let s = 0; s < stripes; s++) {
    const colours = s % 2 ? CREAM : RED;
    const [x0, x1] = [(s / stripes) * w, ((s + 1) / stripes) * w];
    c.stroke({
      from: [(x0 + x1) / 2, 0],
      to: [(x0 + x1) / 2, h],
      width: (x1 - x0) / 2,
      ramp: colours,
      tone: () => 0.45,
      bristle: 0.1,
      ragged: 0,
      seed: s + 40,
    });
    for (let i = 0; i < 46; i++) {
      const width = rng.range(8, 18);
      const x = rng.range(x0 + width, x1 - width);
      const y = rng.range(-40, h);
      const tone = 0.5 + rng.range(-0.13, 0.13);
      c.stroke({
        from: [x, y],
        to: [x + rng.range(-3, 3), y + rng.range(120, 260)],
        width,
        profile: slab,
        ramp: colours,
        tone: () => tone,
        bristle: 0.08,
        ragged: 0.15,
        seed: rng.int(1, 1e6),
      });
    }
    c.stroke({from: [x1, 0], to: [x1, h], width: 3, ramp: s % 2 ? CREAM : RED, tone: () => 0.05, bristle: 0.1, seed: s + 1});
  }
  for (const y of [130, 262, 394])
    c.stroke({
      from: [0, y],
      to: [w, y],
      width: 2.4,
      ramp: CREAM,
      tone: () => 0.02,
      bristle: 0.1,
      dry: 0.3,
      opacity: 0.6,
      seed: y,
    });
  // three horns, linked, in the middle of the cloth
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 - Math.PI / 2;
    /** @type {Point} */
    const mid = [512 + Math.cos(a) * 56, 262 + Math.sin(a) * 56];
    ring(c, rng, mid, 74, 17, TAR, () => 0.15);
    ring(c, rng, mid, 74, 12, GOLD, () => 0.62);
  }
  return c.finish();
}

/** Four round shields, 256 pixels each, their boss of iron in the middle. */
function shields() {
  const c = new Canvas(1024, 256, '#6b4a3c', 255);
  const rng = new Rng(167);
  /** @type {[number[][], number[][], string][]} */
  const looks = [
    [RED, CREAM, 'quarters'],
    [BLUE, GOLD, 'swirl'],
    [CREAM, RED, 'cross'],
    [GOLD, BLUE, 'quarters'],
  ];
  for (const [i, [ground, figure, motif]] of looks.entries()) {
    /** @type {Point} */
    const mid = [128 + i * 256, 128];
    for (let b = -8; b <= 8; b++) {
      const half = Math.sqrt(Math.max(0, 124 ** 2 - (b * 15) ** 2));
      c.stroke({
        from: [mid[0] + b * 15, 128 - half],
        to: [mid[0] + b * 15, 128 + half],
        width: 8.5,
        ramp: ground,
        tone: () => 0.45 + rng.range(-0.1, 0.1),
        bristle: 0.12,
        seed: rng.int(1, 1e6),
      });
      c.stroke({
        from: [mid[0] + b * 15 + 7.5, 128 - half],
        to: [mid[0] + b * 15 + 7.5, 128 + half],
        width: 1.4,
        ramp: ground,
        tone: () => 0,
        seed: 5,
      });
    }
    for (let k = 0; k < (motif === 'swirl' ? 6 : 4); k++) {
      const n = motif === 'swirl' ? 6 : 4;
      const a = (k / n) * Math.PI * 2 + (motif === 'cross' ? 0 : Math.PI / 4);
      /** @type {Point} */
      const to = [mid[0] + Math.cos(a) * 108, 128 + Math.sin(a) * 108];
      c.stroke({
        from: mid,
        to,
        bend: motif === 'swirl' ? 0.28 : 0,
        width: motif === 'quarters' ? 30 : 17,
        profile: motif === 'quarters' ? (t) => t : (t) => 0.45 + 0.55 * t,
        ramp: figure,
        tone: () => 0.55,
        bristle: 0.12,
        dry: 0.08,
        seed: rng.int(1, 1e6),
      });
    }
    ring(c, rng, mid, 117, 9, TAR, () => 0.55);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const [x, y] = [mid[0] + Math.cos(a) * 117, 128 + Math.sin(a) * 117];
      c.stroke({from: [x - 3, y], to: [x + 3, y], width: 3, profile: lens, ramp: IRON, tone: () => 0.8, seed: 2});
    }
    for (let r = 2; r < 34; r += 5) ring(c, rng, mid, r, 4, IRON, () => 0.8 - r / 60);
    ring(c, rng, mid, 35, 3, IRON, () => 0.05);
  }
  return c.finish();
}

/** Carving for the barge boards and the door: a wave of two strands, gold on red, 1024 × 128. */
function interlace() {
  const [w, h] = [1024, 128];
  const c = new Canvas(w, h, '#7c1c22', 255, {x: true});
  const rng = new Rng(173);
  for (let i = 0; i < 90; i++) {
    const [x, y] = [rng.range(0, w), rng.range(8, h - 8)];
    c.stroke({
      from: [x, y],
      to: [x + rng.range(80, 200), y],
      width: 9,
      profile: slab,
      ramp: RED,
      tone: () => 0.18 + rng.range(-0.08, 0.1),
      bristle: 0.1,
      seed: rng.int(1, 1e6),
    });
  }
  const waves = 8;
  const step = w / waves / 2;
  for (const [width, colours, tone] of /** @type {[number, number[][], number][]} */ ([
    [13, TAR, 0],
    [9, GOLD, 0.55],
    [2, GOLD, 0.95],
  ])) {
    for (let k = 0; k < waves * 2; k++) {
      for (const phase of [1, -1]) {
        const up = (k % 2 ? 1 : -1) * phase;
        c.stroke({
          from: [k * step, 64 - up * 32],
          to: [(k + 1) * step, 64 + up * 32],
          bend: 0,
          width,
          ramp: colours,
          tone: () => tone,
          bristle: 0.1,
          seed: rng.int(1, 1e6),
        });
      }
    }
    for (let k = 0; k < waves * 2; k++)
      for (const y of [32, 96]) ring(c, rng, [k * step, y], 9, width * 0.55, colours, () => tone);
  }
  for (const y of [7, 121])
    for (let x = 0; x < w; x += 128)
      c.stroke({from: [x, y], to: [x + 138, y], width: 6, ramp: GOLD, tone: () => 0.5, bristle: 0.15, seed: rng.int(1, 1e6)});
  return c.finish();
}

/** Plain paint, 128 × 128 each: gold, iron, rope, red, dark, cream, blue, and the wood of a cut log. */
function swatches() {
  const c = new Canvas(1024, 128, '#000000', 255);
  const rng = new Rng(179);
  for (const [i, [colours, tone]] of /** @type {[number[][], number][]} */ ([
    [GOLD, 0.6],
    [IRON, 0.5],
    [STRAW, 0.35],
    [RED, 0.45],
    [TAR, 0.05],
    [CREAM, 0.6],
    [BLUE, 0.4],
    [WOOD, 0.75],
  ]).entries()) {
    c.stroke({
      from: [i * 128 + 64, 0],
      to: [i * 128 + 64, 128],
      width: 64,
      ramp: colours,
      tone: () => tone,
      bristle: 0.1,
      ragged: 0,
      seed: i + 60,
    });
    for (let k = 0; k < 34; k++) {
      const [x, y] = [i * 128 + rng.range(14, 114), rng.range(-10, 128)];
      c.stroke({
        from: [x, y],
        to: [x, y + 60],
        width: Math.min(13, x - i * 128, i * 128 + 128 - x),
        profile: slab,
        ramp: colours,
        tone: () => tone + rng.range(-0.1, 0.1),
        bristle: 0.1,
        seed: rng.int(1, 1e6),
      });
    }
  }
  return c.finish();
}

/**
 * `props.webp`, 2048 × 2048: granite (0, 0, 1024²); four boards (1024, 0, 1024 × 512); turf (1024, 512)
 * and moss (1536, 512), 512² each; the target (0, 1024, 512²), straw (512, 1024, 512 × 256), the
 * shields (1024, 1024, 1024 × 256), the carved band (1024, 1280, 1024 × 128), the swatches (1024, 1408,
 * 1024 × 128) and the sail (0, 1536, 1024 × 512).
 */
export function paintProps() {
  return sheet(2048, 2048, [
    [granite(), 0, 0],
    [boards(), 1024, 0],
    [growth(191, TURF, 46, 5, 1500, true), 1024, 512],
    [growth(193, MOSS, 20, 9, 1700), 1536, 512],
    [targetFace(), 0, 1024],
    [straw(), 512, 1024],
    [shields(), 1024, 1024],
    [interlace(), 1024, 1280],
    [swatches(), 1024, 1408],
    [sail(), 0, 1536],
  ])
    .removeAlpha()
    .webp({quality: 80, effort: 6, smartSubsample: true})
    .toBuffer();
}

/**
 * The point at `f`, 0 to 1, between the middle two of four points (Catmull-Rom).
 * @param {Point[]} p
 * @param {number} f
 * @returns {Point}
 */
function spline(p, f) {
  const at = (/** @type {0 | 1} */ k) =>
    0.5 *
    (2 * p[1][k] +
      (p[2][k] - p[0][k]) * f +
      (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * f * f +
      (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * f ** 3);
  return [at(0), at(1)];
}

/** The strokes of the younger futhark, in a box 1 high: the staves of ᚠ ᚢ ᚦ ᚱ ᚴ ᚼ ᚾ ᛁ ᛅ ᛋ ᛏ ᛒ ᛘ ᛚ ᛦ. */
const RUNES = [
  [0, 0, 0, 1, 0, 0.45, 0.42, 0.05, 0, 0.75, 0.42, 0.35],
  [0, 0, 0, 1, 0, 0, 0.42, 0.35, 0.42, 0.35, 0.42, 1],
  [0, 0, 0, 1, 0, 0.25, 0.4, 0.5, 0.4, 0.5, 0, 0.75],
  [0, 0, 0, 1, 0, 0, 0.4, 0.25, 0.4, 0.25, 0, 0.5, 0, 0.5, 0.42, 1],
  [0, 0, 0, 1, 0, 0.55, 0.42, 0.1],
  [0.2, 0, 0.2, 1, 0, 0.3, 0.42, 0.7, 0, 0.7, 0.42, 0.3],
  [0.2, 0, 0.2, 1, 0, 0.35, 0.42, 0.62],
  [0.2, 0, 0.2, 1],
  [0.2, 0, 0.2, 1, 0, 0.62, 0.42, 0.35],
  [0, 0, 0, 0.55, 0, 0.55, 0.4, 0.4, 0.4, 0.4, 0.4, 1],
  [0.2, 0, 0.2, 1, 0.2, 0, 0, 0.3, 0.2, 0, 0.42, 0.3],
  [0, 0, 0, 1, 0, 0, 0.4, 0.25, 0.4, 0.25, 0, 0.5, 0, 0.5, 0.4, 0.75, 0.4, 0.75, 0, 1],
  [0.2, 0, 0.2, 1, 0.2, 0.4, 0, 0, 0.2, 0.4, 0.42, 0],
  [0.1, 0, 0.1, 1, 0.1, 0, 0.42, 0.3],
  [0.2, 0, 0.2, 1, 0.2, 0.6, 0, 1, 0.2, 0.6, 0.42, 1],
];

/**
 * `rune.webp`, 768 × 1536, the front of the runestone: a serpent whose body is a band of runes, wound up
 * one side, over the top and down the other, its head and its tail crossing below, and a knot inside.
 * Nearly white, so that a page can tint it or make it glow; clear where the stone is untouched.
 */
export function paintRune() {
  const [w, h] = [768, 1536];
  const c = new Canvas(w, h, '#e8dfcf', 0);
  const rng = new Rng(197);
  const LINE = ramp('#a89c8c', '#d8cebc', '#f4ecdc', '#ffffff');

  /** @type {(points: Point[], width: number | ((t: number) => number), tone?: number) => void} */
  const line = (points, width, tone = 0.7) => {
    for (let k = 0; k < points.length - 1; k++) {
      const half = typeof width === 'number' ? width : width(k / (points.length - 1));
      const [a, b] = [points[k], points[k + 1]];
      // a little further than the next point, so that no gap opens at a bend
      const over = 1 + 1.5 / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
      c.stroke({
        from: a,
        to: [a[0] + (b[0] - a[0]) * over, a[1] + (b[1] - a[1]) * over],
        width: half,
        ramp: LINE,
        tone: (_t, v) => tone + 0.2 * (1 - Math.abs(v)),
        bristle: 0.12,
        seed: rng.int(1, 1e6),
      });
    }
  };
  /** The same along a smooth way through the points. */
  const bow = (/** @type {Point[]} */ points, /** @type {number} */ width) => {
    /** @type {Point[]} */
    const fine = [];
    const at = (/** @type {number} */ i) => points[Math.max(0, Math.min(points.length - 1, i))];
    for (let i = 0; i < points.length - 1; i++) {
      for (let k = 0; k < 8; k++) fine.push(spline([at(i - 1), at(i), at(i + 1), at(i + 2)], k / 8));
    }
    line([...fine, at(points.length)], width);
  };
  // the middle of the band: from the head, bottom right of the middle, up the left side, around, and back
  /** @type {Point[]} */
  const stations = [
    [452, 1130],
    [440, 1230],
    [345, 1335],
    [210, 1345],
    [130, 1200],
    [112, 960],
    [118, 660],
    [170, 360],
    [290, 170],
    [400, 128],
    [510, 180],
    [612, 370],
    [655, 660],
    [660, 960],
    [640, 1200],
    [560, 1370],
    [420, 1432],
    [280, 1440],
  ];
  /** @type {(t: number) => Point} */
  const way = (t) => {
    const x = clamp01(t) * (stations.length - 1);
    const i = Math.min(Math.floor(x), stations.length - 2);
    const f = x - i;
    return spline(
      [stations[Math.max(0, i - 1)], stations[i], stations[i + 1], stations[Math.min(stations.length - 1, i + 2)]],
      f,
    );
  };
  const steps = 260;
  /** @type {{at: Point, out: Point, far: number}[]} */
  const frames = [];
  let far = 0;
  for (let k = 0; k <= steps; k++) {
    const [a, b, at] = [way(k / steps - 0.003), way(k / steps + 0.003), way(k / steps)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (k) far += Math.hypot(at[0] - frames[k - 1].at[0], at[1] - frames[k - 1].at[1]);
    frames.push({at, out: [(b[1] - a[1]) / long, -(b[0] - a[0]) / long], far});
  }
  const girth = (/** @type {number} */ t) => 46 * Math.min(1, 0.62 + t * 5) * Math.min(1, ((1 - t) / 0.13) ** 0.8);
  /** @type {(k: number, d: number) => Point} */
  const off = (k, d) => [frames[k].at[0] + frames[k].out[0] * d, frames[k].at[1] + frames[k].out[1] * d];
  const tailFrom = Math.round(steps * 0.98);
  for (const side of [-1, 1])
    line(
      Array.from({length: tailFrom}, (_, k) => off(k + 4, side * girth((k + 4) / steps))),
      5.5,
    );
  // the runes stand on the inner edge of the band
  let glyph = 0;
  for (let s = 210; s < frames[steps].far * 0.86; s += rng.range(47, 56)) {
    const k = frames.findIndex((f) => f.far >= s);
    const {at, out} = frames[k];
    const rune = RUNES[(glyph++ * 7 + 3) % RUNES.length];
    if (glyph % 7 === 0) {
      for (const d of [-13, 13])
        line(
          [
            [at[0] + out[0] * d - 1, at[1] + out[1] * d],
            [at[0] + out[0] * d + 5, at[1] + out[1] * d],
          ],
          5,
          0.8,
        );
      continue;
    }
    // up is out of the stone's middle, forward is along the band
    const [fx, fy] = [-out[1], out[0]];
    const place = (/** @type {number} */ x, /** @type {number} */ y) =>
      /** @type {Point} */ ([
        at[0] + fx * (x - 0.21) * 62 + out[0] * (0.5 - y) * 64,
        at[1] + fy * (x - 0.21) * 62 + out[1] * (0.5 - y) * 64,
      ]);
    for (let i = 0; i < rune.length; i += 4) line([place(rune[i], rune[i + 1]), place(rune[i + 2], rune[i + 3])], 4.6, 0.8);
  }
  // the head, looking up into the ring: a long snout that curls back, an almond of an eye, and a crest
  const [hx, hy] = frames[4].at;
  bow(
    [
      [hx - 46, hy + 8],
      [hx - 58, hy - 34],
      [hx - 30, hy - 74],
      [hx + 22, hy - 92],
      [hx + 84, hy - 88],
      [hx + 122, hy - 110],
      [hx + 108, hy - 138],
      [hx + 84, hy - 126],
    ],
    6.5,
  );
  bow(
    [
      [hx + 44, hy + 10],
      [hx + 52, hy - 22],
      [hx + 84, hy - 40],
      [hx + 126, hy - 48],
      [hx + 140, hy - 28],
      [hx + 122, hy - 18],
    ],
    6.5,
  );
  bow(
    [
      [hx - 50, hy - 48],
      [hx - 92, hy - 70],
      [hx - 112, hy - 118],
      [hx - 84, hy - 136],
      [hx - 74, hy - 108],
    ],
    6,
  );
  bow(
    [
      [hx - 14, hy - 40],
      [hx + 10, hy - 62],
      [hx + 38, hy - 52],
      [hx + 12, hy - 34],
      [hx - 14, hy - 40],
    ],
    5,
  );
  line(
    [
      [hx + 8, hy - 48],
      [hx + 16, hy - 48],
    ],
    6,
    0.9,
  );
  // inside the band: a cross of four loops that run through each other
  const knot = /** @type {Point} */ ([386, 470]);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    /** @type {Point[]} */
    const loop = [];
    for (let i = 0; i <= 26; i++) {
      const t = (i / 26) * Math.PI * 2;
      const [x, y] = [92 + 78 * Math.cos(t), 50 * Math.sin(t)];
      loop.push([knot[0] + Math.cos(a) * x - Math.sin(a) * y, knot[1] + Math.sin(a) * x + Math.cos(a) * y]);
    }
    line(loop, 6);
  }
  ring(c, rng, knot, 64, 6, LINE, () => 0.7);
  ring(c, rng, knot, 20, 6, LINE, () => 0.8);
  // and below it a ship under sail
  const [sx, sy] = [386, 905];
  bow(
    [
      [sx - 146, sy - 94],
      [sx - 168, sy - 106],
      [sx - 178, sy - 82],
      [sx - 152, sy - 62],
      [sx - 128, sy - 6],
      [sx - 74, sy + 36],
      [sx, sy + 48],
      [sx + 74, sy + 36],
      [sx + 128, sy - 6],
      [sx + 152, sy - 62],
      [sx + 178, sy - 82],
      [sx + 168, sy - 106],
      [sx + 146, sy - 94],
    ],
    7,
  );
  bow(
    [
      [sx - 132, sy - 12],
      [sx - 60, sy + 6],
      [sx, sy + 10],
      [sx + 60, sy + 6],
      [sx + 132, sy - 12],
    ],
    5,
  );
  line(
    [
      [sx, sy + 8],
      [sx, sy - 190],
    ],
    6,
  );
  line(
    [
      [sx - 92, sy - 176],
      [sx + 92, sy - 176],
      [sx + 78, sy - 44],
      [sx - 78, sy - 44],
      [sx - 92, sy - 176],
    ],
    5.5,
  );
  for (const x of [-48, 0, 48])
    if (x)
      line(
        [
          [sx + x, sy - 174],
          [sx + x * 0.86, sy - 46],
        ],
        4,
      );
  return sheet(w, h, [[c.finish(), 0, 0]])
    .webp({quality: 80, alphaQuality: 80, effort: 6, exact: true})
    .toBuffer();
}
