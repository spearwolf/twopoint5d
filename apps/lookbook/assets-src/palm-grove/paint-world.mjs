// The painted textures of the world around the palms, with the brush of `paint.mjs`: the sand of the
// dried-out lake, the sky over it, and the paint and rust of the radio telescope dish. Like the palms
// they carry the colour of the thing, no sun and no cast shadow, which the page lights at run time.
import sharp from 'sharp';
import {hex, Rng, valueNoise} from '../lib/image.mjs';
import {Canvas, clamp01, ramp, sheet} from './paint.mjs';

/** @typedef {number[]} Rgb */

const SAND = ramp('#85697b', '#9e8078', '#b49679', '#c6a685', '#d5b898', '#e3cbad', '#f0e1c9');

/**
 * @param {Rgb} a
 * @param {Rgb} b
 * @param {number} t
 * @returns {Rgb}
 */
const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * A colour of a ramp, `t` from 0 to 1.
 * @param {Rgb[]} colours
 * @param {number} t
 */
function at(colours, t) {
  const v = clamp01(t) * (colours.length - 1);
  const k = Math.min(Math.floor(v), colours.length - 2);
  return mixRgb(colours[k], colours[k + 1], v - k);
}

/**
 * Smooth noise over a square that tiles, `cells` across, in [0, 1].
 * @param {number} u 0 to 1
 * @param {number} v 0 to 1
 * @param {number} cells
 * @param {number} seed
 */
const tiling = (u, v, cells, seed) => valueNoise(u * cells, v * cells, seed, cells, cells);

/** Fills every pixel of the canvas, `colour(u, v)` with u and v from 0 to 1 over the picture. */
function fill(/** @type {Canvas} */ c, /** @type {(u: number, v: number) => Rgb} */ colour) {
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const rgb = colour((x + 0.5) / c.width, (y + 0.5) / c.height);
      c.data.set([rgb[0], rgb[1], rgb[2], 255], (y * c.width + x) * 4);
    }
  }
}

/**
 * The ripples of the sand as a field over the tile: `count` crests from top to bottom, wandering, each
 * at the phase where `crestAt()` is 0.
 * @param {number} count
 * @param {number} seed
 */
function ripples(count, seed) {
  /** how far a crest has wandered from its straight line, in rows of the tile, u and v from 0 to 1 */
  const drift = (/** @type {number} */ u, /** @type {number} */ v) =>
    0.03 * (tiling(u, v, 3, seed) - 0.5) + 0.018 * (tiling(u, v, 6, seed + 1) - 0.5) + 0.006 * (tiling(u, v, 13, seed + 2) - 0.5);
  return {
    /** the phase at (u, v): a whole number at every crest */
    phase: (/** @type {number} */ u, /** @type {number} */ v) => (v + drift(u, v)) * count,
    /** v of the crest `k` above u, close enough for a stroke along it */
    crest(/** @type {number} */ u, /** @type {number} */ k) {
      let v = k / count;
      for (let i = 0; i < 4; i++) v = k / count - drift(u, v);
      return v;
    },
  };
}

/**
 * `sand.webp`, 1024 × 1024, tiling: the floor of a dried-out lake, sand blown over a pale crust. The
 * wind blows along v, down the picture; the ripples it raises run across it, along u, each with a gentle
 * slope towards the wind, a pale crest and a short cool lee. Two fields of ripples take turns, so that a
 * crest forks, ends and begins again. Nothing stands out alone, so that tiles side by side do not show
 * their repeat.
 */
export function paintSand() {
  const size = 1024;
  const c = new Canvas(size, size, '#d7a874', 255, {x: true, y: true});
  const rng = new Rng(211);
  const fields = [ripples(28, 31), ripples(28, 47)];
  /** how much of the second field is seen, and how strong the ripples are, at (u, v) */
  const turn = (/** @type {number} */ u, /** @type {number} */ v) => clamp01((tiling(u, v, 7, 61) - 0.3) * 2.5);
  const strength = (/** @type {number} */ u, /** @type {number} */ v) => 0.5 + 0.5 * clamp01((tiling(u, v, 9, 67) - 0.2) * 2);
  /**
   * The tone of a ripple at its phase: up to the crest at 0.75 slowly, down behind it steeply.
   * @param {number} phase
   */
  const profile = (phase) => {
    const f = phase - Math.floor(phase);
    if (f < 0.75) return -0.25 + 0.5 * (f / 0.75) ** 2.2; // the slope towards the wind, lighter as it rises
    if (f < 0.79) return 0.42; // the crest
    return -0.5 * (1 - (f - 0.79) / 0.21) ** 1.4; // the lee, cool and short
  };
  fill(c, (u, v) => {
    const crust = 0.5 * tiling(u, v, 6, 5) + 0.5 * tiling(u, v, 11, 8);
    const grain = tiling(u, v, 90, 7) - 0.5;
    const w = turn(u, v);
    const ripple = (1 - w) * profile(fields[0].phase(u, v)) + w * profile(fields[1].phase(u, v));
    return at(SAND, 0.5 + 0.12 * (crust - 0.5) + 0.05 * grain + 0.55 * ripple * strength(u, v) * (1.25 - crust));
  });
  // broad strokes of the brush that laid the ground, along the ripples
  for (let i = 0; i < 600; i++) {
    const [x, y] = [rng.range(0, size), rng.range(0, size)];
    const length = rng.range(90, 260);
    const tone = 0.5 + rng.range(-0.07, 0.07);
    c.stroke({
      from: [x, y],
      to: [x + length, y + rng.range(-8, 8)],
      bend: rng.range(-0.04, 0.04),
      width: rng.range(6, 16),
      profile: (t) => Math.sin(Math.PI * t) ** 0.5,
      ramp: SAND,
      tone: () => tone,
      bristle: 0.06,
      ragged: 0.3,
      dry: 0.25,
      // a pixel is met by some three samples of a stroke, each laying this much on
      opacity: 0.06,
      seed: rng.int(1, 1e6),
    });
  }
  // touches of light along the crests, laid on with a dry brush where the ripples are strong
  for (let i = 0; i < 900; i++) {
    const u = rng.next();
    const k = rng.int(0, 27);
    const v0 = rng.next();
    const w = turn(u, v0);
    const field = fields[rng.next() < w ? 1 : 0];
    const length = rng.range(25, 80) / size;
    const points = [0, 0.5, 1].map((t) => {
      const uu = u + t * length;
      return [uu * size, (field.crest(uu, k) + 0.775 / 28) * size];
    });
    if (strength(u, points[0][1] / size) < 0.7) continue;
    const [[x0, y0], [, y1], [x2, y2]] = points;
    const tone = rng.range(0.78, 0.92);
    c.stroke({
      from: [x0, y0],
      to: [x2, y2],
      bend: ((y1 - (y0 + y2) / 2) / (x2 - x0)) * 2,
      width: rng.range(1.2, 2.2),
      profile: (t) => Math.sin(Math.PI * t) ** 0.6,
      ramp: SAND,
      tone: () => tone,
      bristle: 0.08,
      ragged: 0.3,
      dry: 0.35,
      opacity: 0.5,
      seed: rng.int(1, 1e6),
    });
  }
  // grains: dark and pale specks, even over the whole tile
  for (let i = 0; i < 900; i++) {
    const [x, y] = [rng.range(0, size), rng.range(0, size)];
    const shade = rng.next() < 0.55 ? rng.range(0.15, 0.3) : rng.range(0.82, 0.95);
    c.stroke({
      from: [x, y],
      to: [x + rng.range(1.5, 4), y + rng.range(-1, 1)],
      width: rng.range(0.8, 1.6),
      ramp: SAND,
      tone: () => shade,
      bristle: 0,
      ragged: 0,
      opacity: 0.7,
      seed: rng.int(1, 1e6),
    });
  }
  const {width, height, data} = c.finish();
  // near-lossless: the lossy coder works the border of the picture apart from its other side and leaves a seam
  return sharp(data, {raw: {width, height, channels: 4}})
    .removeAlpha()
    .webp({nearLossless: true, quality: 60, effort: 6})
    .toBuffer();
}

/** The colours of the sky, linear in nothing but taste. */
const SKY = {
  zenith: hex('#6a7ca4').slice(0, 3),
  highSun: hex('#b9b3b8').slice(0, 3),
  highAway: hex('#8e8cae').slice(0, 3),
  lowSun: hex('#f1cf9c').slice(0, 3),
  lowAway: hex('#bf9fa8').slice(0, 3),
  dustSun: hex('#f6dcaa').slice(0, 3),
  dustAway: hex('#c9a8a2').slice(0, 3),
  dune: hex('#b08a8c').slice(0, 3),
  salt: hex('#ecd9bd').slice(0, 3),
  plain: hex('#c99f7f').slice(0, 3),
  nadir: hex('#cfa577').slice(0, 3),
};

const smoothstep = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The height of the far dunes above the horizon at u, as a share of the picture's height.
 * @param {number} u
 */
function duneTop(u) {
  // a row of dunes, each rising slowly towards the wind and falling steeply behind its crest
  const x = u * 23 + 0.8 * (valueNoise(u * 5, 0.5, 403, 5) - 0.5);
  const f = x - Math.floor(x);
  const shape = f < 0.78 ? (f / 0.78) ** 1.5 : 1 - ((f - 0.78) / 0.22) ** 0.7;
  const tall = valueNoise(Math.floor(x) + 0.5, 0.5, 404, 23);
  return 0.003 + 0.004 * valueNoise(u * 7, 0.5, 401, 7) + (0.004 + 0.007 * tall) * shape;
}

/**
 * The colour of the sky before the brush, at u (0 to 1 around, the late light at 0.5) and v (0 the
 * zenith, 0.5 the horizon, 1 the nadir).
 * @param {number} u
 * @param {number} v
 * @returns {Rgb}
 */
function skyAt(u, v) {
  const around = Math.cos((u - 0.5) * 2 * Math.PI);
  const sun = ((1 + around) / 2) ** 1.6;
  const wobble = valueNoise(u * 7, v * 9, 411, 7) - 0.5;
  if (v < 0.5) {
    const h = (0.5 - v) * 2; // 0 at the horizon, 1 at the zenith
    const low = mixRgb(SKY.lowAway, SKY.lowSun, sun);
    const high = mixRgb(SKY.highAway, SKY.highSun, sun);
    let colour = mixRgb(low, high, smoothstep(0, 0.45, h + 0.04 * wobble));
    colour = mixRgb(colour, SKY.zenith, smoothstep(0.25, 1, h + 0.05 * wobble));
    // the late light: broad, low, no disc
    const glow = Math.exp(-((u - 0.5) ** 2) / (2 * 0.075 ** 2)) * Math.exp(-((h - 0.2) ** 2) / (2 * 0.16 ** 2));
    colour = mixRgb(colour, SKY.dustSun, 0.55 * glow);
    // dust, thick at the horizon
    const dust = Math.exp(-h / (0.07 + 0.02 * wobble));
    colour = mixRgb(colour, mixRgb(SKY.dustAway, SKY.dustSun, sun), 0.75 * dust);
    // the far dunes, hazy, and a pale line of salt at their foot
    const top = duneTop(u);
    if (0.5 - v < top) {
      const haze = 0.2 + 0.3 * sun;
      colour = mixRgb(SKY.dune, mixRgb(SKY.dustAway, SKY.dustSun, sun), haze - 0.25 * ((0.5 - v) / top));
      if (0.5 - v < 0.0012) colour = mixRgb(colour, SKY.salt, 0.6);
    }
    return colour;
  }
  const d = (v - 0.5) * 2; // 0 at the horizon, 1 at the nadir
  return mixRgb(mixRgb(SKY.salt, SKY.plain, smoothstep(0, 0.02, d)), SKY.nadir, smoothstep(0.02, 0.6, d));
}

/**
 * `sky.webp`, 4096 × 2048, equirectangular: a dome of dusty late light, warm and low around the middle
 * of the picture, violet and blue away from it, dust thick at the horizon, the far dunes standing in it.
 * No sun: the sun of the page moves. The left and right edge meet, the top row is the one colour of the
 * zenith and the bottom row that of the nadir.
 */
export function paintSky() {
  const [width, height] = [4096, 2048];
  const c = new Canvas(width, height, '#cfa577', 255, {x: true});
  const rng = new Rng(307);
  fill(c, skyAt);
  // broad brushwork across the sky, each stroke in the colour the sky has where it lies
  for (let i = 0; i < 1800; i++) {
    const v = 0.5 - 0.5 * rng.next() ** 1.35;
    const u = rng.next();
    const h = (0.5 - v) * 2;
    // the closer to the zenith, the wider a stroke is drawn, as the picture stretches it there
    const stretch = 1 / Math.max(0.25, Math.cos(h * Math.PI * 0.5));
    const length = rng.range(140, 380) * Math.min(stretch, 3);
    const colour = skyAt(u + length / width / 2, v);
    const tone = 0.5 + rng.range(-0.3, 0.3);
    c.stroke({
      from: [u * width, v * height],
      to: [u * width + length, v * height + rng.range(-6, 6)],
      bend: rng.range(-0.04, 0.04),
      width: rng.range(7, 20),
      profile: (t) => Math.sin(Math.PI * t) ** 0.35,
      ramp: [mixRgb(colour, SKY.highAway, 0.1), colour, mixRgb(colour, SKY.dustSun, 0.1)],
      tone: () => tone,
      bristle: 0.4,
      ragged: 0.25,
      dry: 0.2,
      opacity: 0.14,
      seed: rng.int(1, 1e6),
    });
  }
  // veils of dust in the low sky, long and thin, warm and light towards the late light
  for (let i = 0; i < 200; i++) {
    const h = 0.008 + 0.16 * rng.next() ** 2;
    const v = 0.5 - h / 2;
    const u = rng.next();
    const length = rng.range(500, 1500);
    const sun = ((1 + Math.cos((u + length / width / 2 - 0.5) * 2 * Math.PI)) / 2) ** 1.6;
    const colour = mixRgb(skyAt(u + length / width / 2, v), mixRgb(SKY.dustAway, SKY.dustSun, sun), 0.45 + 0.25 * sun);
    c.stroke({
      from: [u * width, v * height],
      to: [u * width + length, v * height + rng.range(-3, 3)],
      bend: rng.range(-0.015, 0.015),
      width: rng.range(2.5, 9) * (1 - h),
      profile: (t) => Math.sin(Math.PI * t) ** 0.8,
      ramp: [mixRgb(colour, SKY.dune, 0.15), colour, mixRgb(colour, SKY.salt, 0.3)],
      tone: () => 0.45 + 0.4 * sun,
      bristle: 0.35,
      ragged: 0.4,
      dry: 0.3,
      opacity: 0.16,
      seed: rng.int(1, 1e6),
    });
  }
  const out = c.finish();
  // the poles: one colour each in the first and last row, and towards them
  const [zenith, nadir] = [skyAt(0, 0), skyAt(0, 1)];
  for (let y = 0; y < height; y++) {
    const pole = y < height / 2 ? zenith : nadir;
    const w = smoothstep(0.035, 0, Math.min(y, height - 1 - y) / height);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) out.data[i + k] = Math.round(out.data[i + k] + (pole[k] - out.data[i + k]) * w);
    }
  }
  // near-lossless, as the sand: lossy, the left and right edge would no longer meet
  return sharp(out.data, {raw: {width, height, channels: 4}})
    .removeAlpha()
    .webp({nearLossless: true, quality: 60, effort: 6})
    .toBuffer();
}

const PAINT = ramp('#8d8c96', '#afadb1', '#c9c7c4', '#dcdad4', '#ebe9e3', '#f5f3ee');
const RUST = ramp('#2e1d1a', '#4a2a20', '#6b3a24', '#8e4c27', '#ad642f', '#c4803f', '#d6a065');
/** The darker metal of the cabin, weathered. */
const IRON = ramp('#3f3c42', '#57535a', '#6f6a6c', '#86807d', '#9b958e', '#b0a99f');

/**
 * Rust run down from a joint or a bolt at (x, y): a few thin strokes down the picture, thinning out,
 * as water carried it. The page turns each panel so that down in the picture is down in the world.
 * @param {Canvas} c
 * @param {Rng} rng
 * @param {number} x
 * @param {number} y
 * @param {number} length in pixels
 * @param {number} strength 0 to 1
 */
function streak(c, rng, x, y, length, strength) {
  const runs = 1 + Math.round(rng.next() * 2 * strength);
  for (let i = 0; i < runs; i++) {
    const px = x + rng.range(-3, 3);
    const tone = rng.range(0.25, 0.55);
    const reach = length * rng.range(0.45, 1);
    c.stroke({
      from: [px, y],
      to: [px + rng.range(-4, 4), y + reach],
      bend: rng.range(-0.03, 0.03),
      width: rng.range(0.8, 1.6 + 1.6 * strength),
      profile: (t) => (1 - t) ** 0.7 * Math.min(1, t * 12 + 0.3),
      ramp: RUST,
      tone: (t) => tone + 0.25 * t,
      bristle: 0.3,
      ragged: 0.25,
      dry: 0.25,
      opacity: 0.35 + 0.3 * strength,
      seed: rng.int(1, 1e6),
    });
  }
  // the bolt or the joint itself, rusted
  const head = rng.range(0.1, 0.3);
  c.stroke({
    from: [x - 2, y],
    to: [x + 2, y + rng.range(-0.5, 0.5)],
    width: 1.6 + strength,
    ramp: RUST,
    tone: () => head,
    bristle: 0.2,
    ragged: 0,
    opacity: 0.8,
    seed: rng.int(1, 1e6),
  });
}

/**
 * A run of rust wide enough to be seen across the grove: dark umber where it starts, at a bolt, a seam
 * or a joint, warming to orange-brown as it runs down the picture and thins out, with a faint stain
 * beside it. Down in the picture is down in the world.
 * @param {Canvas} c
 * @param {Rng} rng
 * @param {number} x
 * @param {number} y
 * @param {number} length in pixels
 * @param {number} width half the width at its start, in pixels
 */
function run(c, rng, x, y, length, width) {
  // a band of strands side by side, each of its own length, so that the run frays out instead of ending in a point
  const strands = Math.max(2, Math.round(width / 2));
  for (let k = 0; k < strands; k++) {
    const px = x + (k / (strands - 1) - 0.5) * 2 * width + rng.range(-1, 1);
    const reach = length * rng.range(0.35, 1) * (1 - 0.5 * Math.abs(k / (strands - 1) - 0.5));
    const tone = rng.range(0.05, 0.2);
    c.stroke({
      from: [px, y + rng.range(0, 4)],
      to: [px + rng.range(-3, 3), y + reach],
      bend: rng.range(-0.04, 0.04),
      width: rng.range(2.4, 4.2),
      profile: (t) => 1 - 0.6 * t,
      ramp: RUST,
      tone: (t) => tone + 0.6 * t,
      bristle: 0.35,
      ragged: 0.2,
      dry: 0.08 + 0.2 * rng.next(),
      opacity: 0.78,
      seed: rng.int(1, 1e6),
    });
  }
}

/**
 * A seam rusted along its length: a ragged band of dark rust, `width` wide, from one point to another.
 * @param {Canvas} c
 * @param {Rng} rng
 * @param {[number, number]} from
 * @param {[number, number]} to
 * @param {number} width
 */
function rustedSeam(c, rng, from, to, width) {
  const tone = rng.range(0.2, 0.35);
  c.stroke({
    from,
    to,
    width,
    ramp: RUST,
    tone: (t, v) => tone + 0.25 * Math.abs(v) + 0.05 * Math.sin(t * 30),
    bristle: 0.4,
    ragged: 0.2,
    dry: 0.15,
    opacity: 0.6,
    seed: rng.int(1, 1e6),
  });
}

/**
 * One panel of the reflector, 256 × 256, down in the picture being down in the world: pale grey metal in
 * flat strokes, light seams at its edges, a row of bolts along each, and rust run down from bolts and
 * seams, few runs but wide and dark, the more of them the larger `wear`. With `through` its edges have
 * rusted through, as at the rim and beside the gaps. No blotches: rust on such a dish runs, it does not
 * spread.
 * @param {number} seed
 * @param {number} wear 0 to 1
 * @param {boolean} [through]
 */
function panel(seed, wear, through = false) {
  const size = 256;
  const c = new Canvas(size, size, '#d6d3cc', 255);
  const rng = new Rng(seed);
  for (let i = 0; i < 46; i++) {
    const [x, y] = [rng.range(-80, size), rng.range(0, size)];
    const tone = rng.range(0.5, 0.82) - 0.15 * wear;
    c.stroke({
      from: [x, y],
      to: [x + rng.range(90, 200), y + rng.range(-5, 5)],
      width: rng.range(9, 18),
      ramp: PAINT,
      tone: (_t, v) => tone + 0.03 * v,
      bristle: 0.14,
      ragged: 0.35,
      seed: rng.int(1, 1e6),
    });
  }
  // grime washed down the panel
  for (let i = 0; i < 8 + 14 * wear; i++) {
    const x = rng.range(0, size);
    const tone = rng.range(0.15, 0.35);
    c.stroke({
      from: [x, rng.range(0, size * 0.2)],
      to: [x + rng.range(-6, 6), size * rng.range(0.6, 1.05)],
      width: rng.range(3, 8),
      profile: (t) => 1 - 0.7 * t,
      ramp: PAINT,
      tone: () => tone,
      bristle: 0.25,
      ragged: 0.4,
      dry: 0.35,
      opacity: 0.05 + 0.08 * wear,
      seed: rng.int(1, 1e6),
    });
  }
  // the seams, and the bolts along them
  for (const [from, to] of /** @type {[[number, number], [number, number]][]} */ ([
    [
      [0, 1.5],
      [size, 1.5],
    ],
    [
      [0, size - 1.5],
      [size, size - 1.5],
    ],
    [
      [1.5, 0],
      [1.5, size],
    ],
    [
      [size - 1.5, 0],
      [size - 1.5, size],
    ],
  ])) {
    c.stroke({from, to, width: 1.2, ramp: PAINT, tone: () => 0.3, bristle: 0.2, ragged: 0.1, seed: rng.int(1, 1e6)});
  }
  for (let x = 16; x < size; x += 32) {
    const y = 6 + rng.range(-1, 1);
    if (rng.next() < 0.15) streak(c, rng, x, y, size * rng.range(0.1, 0.3), 0.3);
    else c.stroke({from: [x - 1, y], to: [x + 1, y], width: 1, ramp: PAINT, tone: () => 0.3, ragged: 0, seed: rng.int(1, 1e6)});
  }
  // a few wide runs from the upper seam and the bolts down the sides
  const runs = Math.round(wear * 3.4 + rng.range(-0.4, 0.4));
  for (let i = 0; i < runs; i++) {
    const side = rng.next();
    const [x, y] = side < 0.6 ? [rng.range(20, size - 20), 4] : [side < 0.8 ? 8 : size - 8, rng.range(10, size * 0.5)];
    run(c, rng, x, y, size * rng.range(0.45, 0.95), rng.range(6, 8 + 8 * wear));
  }
  // what ran down collects on the lower seam
  if (wear > 0.5) rustedSeam(c, rng, [rng.range(0, size * 0.4), size - 4], [rng.range(size * 0.6, size), size - 4], 2 + 4 * wear);
  if (through) {
    // rusted through along every edge: a broad ragged rim of rust, runs from the upper one
    for (const [from, to] of /** @type {[[number, number], [number, number]][]} */ ([
      [
        [0, 6],
        [size, 6],
      ],
      [
        [0, size - 6],
        [size, size - 6],
      ],
      [
        [6, 0],
        [6, size],
      ],
      [
        [size - 6, 0],
        [size - 6, size],
      ],
    ])) {
      rustedSeam(c, rng, from, to, rng.range(8, 13));
    }
    for (let i = 0; i < 3; i++) run(c, rng, rng.range(20, size - 20), 10, size * rng.range(0.5, 0.9), rng.range(8, 14));
  }
  if (wear >= 1 && !through) {
    // rusted all over: the paint left in flakes between the runs
    for (let i = 0; i < 5; i++)
      run(c, rng, rng.range(10, size - 10), rng.range(4, 60), size * rng.range(0.6, 1), rng.range(10, 18));
  }
  return c.finish();
}

/** The back of a panel, 512 × 256: bare, rusted steel in short strokes, two stiffeners across it. */
function panelBack(/** @type {number} */ seed) {
  const [w, h] = [512, 256];
  const c = new Canvas(w, h, '#75432f', 255);
  const rng = new Rng(seed);
  for (let i = 0; i < 320; i++) {
    const [x, y] = [rng.range(-60, w), rng.range(0, h)];
    const tone = rng.range(0.25, 0.6);
    const [length, turn] = [rng.range(30, 90), rng.range(-0.35, 0.35)];
    c.stroke({
      from: [x, y],
      to: [x + Math.cos(turn) * length, y + Math.sin(turn) * length],
      width: rng.range(6, 14),
      ramp: RUST,
      tone: (_t, v) => tone + 0.08 * v,
      bristle: 0.3,
      ragged: 0.4,
      seed: rng.int(1, 1e6),
    });
  }
  for (const y of [h * 0.33, h * 0.7]) {
    c.stroke({from: [0, y + 6], to: [w, y + 6], width: 7, ramp: RUST, tone: () => 0.08, bristle: 0.2, seed: rng.int(1, 1e6)});
    c.stroke({from: [0, y], to: [w, y], width: 5, ramp: RUST, tone: () => 0.55, bristle: 0.3, dry: 0.2, seed: rng.int(1, 1e6)});
  }
  return c.finish();
}

/**
 * The receiver cabin and the hub, 512 × 256, down in the picture being down in the world: darker,
 * weathered plates, their seams, rivets and wide rust runs from them, a band of rust along the bottom.
 */
function cabin(/** @type {number} */ seed) {
  const [w, h] = [512, 256];
  const c = new Canvas(w, h, '#86807d', 255);
  const rng = new Rng(seed);
  for (let i = 0; i < 70; i++) {
    const [x, y] = [rng.range(0, w), rng.range(-40, h)];
    const tone = rng.range(0.35, 0.8);
    c.stroke({
      from: [x, y],
      to: [x + rng.range(-6, 6), y + rng.range(80, 160)],
      width: rng.range(10, 20),
      ramp: IRON,
      tone: (_t, v) => tone + 0.05 * v,
      bristle: 0.25,
      ragged: 0.3,
      seed: rng.int(1, 1e6),
    });
  }
  for (const x of [w * 0.125, w * 0.375, w * 0.625, w * 0.875]) {
    c.stroke({from: [x, 0], to: [x, h], width: 2.5, ramp: IRON, tone: () => 0.02, bristle: 0.2, seed: rng.int(1, 1e6)});
    for (let y = 14; y < h; y += 30) streak(c, rng, x + 6, y, rng.range(15, 40), 0.6);
    run(c, rng, x + rng.range(4, 12), rng.range(4, 40), h * rng.range(0.4, 0.8), rng.range(5, 9));
  }
  rustedSeam(c, rng, [0, 6], [w, 6], 8);
  rustedSeam(c, rng, [0, h - 8], [w, h - 8], 14);
  return c.finish();
}

/**
 * A strip of steel, 1024 × 128, u along the beam: pale paint with rust run from its joints, or rusted
 * through with flakes of paint left.
 * @param {number} seed
 * @param {boolean} painted
 */
function beam(seed, painted) {
  const [w, h] = [1024, 128];
  const c = new Canvas(w, h, painted ? '#dcdad4' : '#75432f', 255);
  const rng = new Rng(seed);
  for (let i = 0; i < 70; i++) {
    const [x, y] = [rng.range(-100, w), rng.range(0, h)];
    const tone = painted ? rng.range(0.45, 0.85) : rng.range(0.2, 0.6);
    c.stroke({
      from: [x, y],
      to: [x + rng.range(150, 330), y + rng.range(-4, 4)],
      width: rng.range(6, 14),
      ramp: painted ? PAINT : RUST,
      tone: (_t, v) => tone + 0.06 * v,
      bristle: 0.3,
      ragged: 0.3,
      seed: rng.int(1, 1e6),
    });
  }
  if (painted) for (let i = 0; i < 22; i++) streak(c, rng, rng.range(0, w), rng.range(4, h * 0.4), rng.range(20, 70), 0.6);
  else {
    for (let i = 0; i < 50; i++) {
      const [x, y] = [rng.range(0, w), rng.range(0, h)];
      const tone = rng.range(0.4, 0.8);
      c.stroke({
        from: [x, y],
        to: [x + rng.range(5, 18), y + rng.range(-3, 3)],
        width: rng.range(1.5, 3.5),
        profile: (t) => Math.sin(Math.PI * t) ** 0.5,
        ramp: PAINT,
        tone: () => tone,
        bristle: 0.2,
        ragged: 0.3,
        seed: rng.int(1, 1e6),
      });
    }
  }
  return c.finish();
}

/**
 * `dish.webp`, 1024 × 1024, the paint of the dish: in the upper half eight panels of 256 × 256, six from
 * fresh to worn, one rusted through at its edges and one all over, down in each picture being down in the world; then the back of a panel and the plates of the
 * cabin; then a painted and a rusted strip of steel for the beams.
 */
export function paintDish() {
  // six from fresh to worn, one rusted through at its edges, one rusted all over
  /** @type {[{width: number, height: number, data: Buffer}, number, number][]} */
  const panels = Array.from({length: 8}, (_, i) => [panel(511 + i, Math.min(1, i / 5), i === 6), (i % 4) * 256, (i >> 2) * 256]);
  return sheet(1024, 1024, [
    ...panels,
    [panelBack(505), 0, 512],
    [cabin(506), 512, 512],
    [beam(507, true), 0, 768],
    [beam(508, false), 0, 896],
  ])
    .removeAlpha()
    .webp({quality: 86, effort: 6, smartSubsample: true})
    .toBuffer();
}
