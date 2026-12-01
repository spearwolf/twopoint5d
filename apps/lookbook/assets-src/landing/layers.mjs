// The three layers behind the critter in the landing page's layer stack: a night sky with a sick
// green moon, a far city of muted violet silhouettes, and a near city in black with a few lit
// windows, a rooftop sign and a tag on a wall. 16-bit arcade HD: hard pixels, a handful of colours
// per layer, gradients and glows in ordered dither, edges lit from the moon. Every layer is painted
// by code in exactly the colours of its palette; the sky is opaque, the two cities are clear above
// their skyline. README.md documents the layers and their palettes.
import {bayer, ditherRamp, fbm, hex, Img, Rng} from '../lib/image.mjs';

/** @typedef {import('../lib/image.mjs').RGBA} RGBA */

/**
 * Like `ditherRamp`, but crisp: solid bands of each colour, dithered only in a narrow seam between
 * them — the shading of a sphere in 16-bit art, where a full dither would blur it.
 * @param {RGBA[]} colours
 * @param {number} t
 * @param {number} x
 * @param {number} y
 */
function bandRamp(colours, t, x, y) {
  const v = Math.max(0, Math.min(1, t)) * (colours.length - 1);
  const i = Math.floor(v);
  const seam = Math.max(0, Math.min(1, (v - i - 0.5) * 3 + 0.5));
  return colours[Math.min(colours.length - 1, seam > bayer(x, y) ? i + 1 : i)];
}

/** The size of every layer in art pixels; the stack draws them at pixel zoom 2, 320 × 216 CSS px. */
export const WIDTH = 160;
export const HEIGHT = 108;

/** The moon, in sky pixels: its centre and radius. The cities are lit from it. */
export const MOON = {x: 116, y: 31, r: 14};

/** The flat roof of the near city the critter stands on: the roof's top row and its free span. */
export const ROOF = {y: 80, x0: 40, x1: 74};

export const SKY = {
  night0: '#0b0614',
  night1: '#160b26',
  night2: '#2a1440',
  night3: '#3a1a55',
  glow: '#3a2f48',
  glowInner: '#4e5544',
  starDim: '#8a7fa6',
  star: '#f5f5f0',
  moonDeep: '#55703a',
  moonShadow: '#7f9c46',
  moon: '#adc962',
  moonLight: '#d0e888',
  moonHigh: '#effcc0',
  cloud: '#2c1a42',
  cloudLit: '#6a5f78',
};

export const FAR = {
  dark: '#3b1d5d',
  base: '#4a2672',
  rim: '#62388f',
  window: '#6c4398',
  warm: '#9b5c8f',
  blink: '#ff3d8b',
};

export const NEAR = {
  black: '#0a0a0a',
  detail: '#17141d',
  rim: '#2a2036',
  yellow: '#ffd400',
  yellowDim: '#a67f00',
  pink: '#ff3d8b',
  pinkDim: '#9c2258',
  pinkDead: '#40142c',
  neonGlow: '#2a0d1f',
  green: '#b6ff3b',
  greenShade: '#4fba3e',
};

/**
 * @template {Record<string, string>} T
 * @param {T} colours
 * @returns {{[K in keyof T]: RGBA}}
 */
function rgba(colours) {
  return /** @type {{[K in keyof T]: RGBA}} */ (Object.fromEntries(Object.entries(colours).map(([k, v]) => [k, hex(v)])));
}

/**
 * Lights the edges of a silhouette that face the moon: its top row, and the side towards the moon.
 * Only pixels of `mass` count as the silhouette; what is painted on top later keeps its colour.
 * @param {Img} img
 * @param {Img} mass
 * @param {RGBA} rim
 */
function rimLight(img, mass, rim) {
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!mass.alpha(x, y)) continue;
      const side = x < MOON.x ? 1 : -1;
      if (!mass.alpha(x, y - 1) || !mass.alpha(x + side, y)) img.set(x, y, rim);
    }
  }
}

/**
 * A cable sagging between two points, one pixel thick, no gaps.
 * @param {Img} img
 * @param {[number, number]} a
 * @param {[number, number]} b
 * @param {number} sag
 * @param {RGBA} c
 */
function cable(img, a, b, sag, c) {
  let prev = a;
  for (let x = a[0] + 1; x <= b[0]; x++) {
    const t = (x - a[0]) / (b[0] - a[0]);
    const y = Math.round(a[1] + (b[1] - a[1]) * t + sag * 4 * t * (1 - t));
    img.line(prev[0], prev[1], x, y, c);
    prev = [x, y];
  }
}

/**
 * Pixel art from rows of characters, drawn at (x, y); `.` and space are clear.
 * @param {Img} img
 * @param {number} x
 * @param {number} y
 * @param {string[]} rows
 * @param {Record<string, RGBA>} palette
 */
function stamp(img, x, y, rows, palette) {
  rows.forEach((row, j) => {
    [...row].forEach((ch, i) => {
      if (ch !== '.' && ch !== ' ') img.set(x + i, y + j, palette[ch]);
    });
  });
}

// --- sky ---------------------------------------------------------------------------------------

/** The craters of the moon: offset from its centre and radius. */
const CRATERS = [
  [-4, -4, 3.2],
  [5, 1, 2.4],
  [-1, 6, 2.6],
  [6, -6, 1.7],
  [-8, 3, 1.6],
  [2, -9, 1.3],
];

/** The night sky: a dithered gradient, stars, the moon with its glow ring, two streaks of cloud. */
export function paintSky() {
  const c = rgba(SKY);
  const img = new Img(WIDTH, HEIGHT);
  const night = [c.night0, c.night1, c.night2, c.night3];
  img.paint((x, y) => {
    const t = (y / (HEIGHT - 1)) ** 0.8 + (fbm(x / 22, y / 9, 11, 3) - 0.5) * 0.22;
    return ditherRamp(night, t, x, y);
  });

  // the glow ring, in dither: denser near the moon, a second, greener ring right at its rim
  img.paint((x, y) => {
    const d = Math.hypot(x + 0.5 - MOON.x, y + 0.5 - MOON.y);
    if (d <= MOON.r || d > MOON.r + 15) return undefined;
    const t = 1 - (d - MOON.r) / 15;
    if (d < MOON.r + 2.5 && t * 0.9 > bayer(x, y)) return c.glowInner;
    if (t * t * 0.9 > bayer(x, y)) return c.glow;
    return undefined;
  });

  const rng = new Rng(2026);
  for (let i = 0; i < 30; i++) {
    const x = rng.int(1, WIDTH - 2);
    const y = rng.int(1, 74);
    const bright = rng.next();
    if (Math.hypot(x - MOON.x, y - MOON.y) < MOON.r + 17) continue;
    if (i < 4) {
      // a star with a cross of light
      img.set(x, y, c.star);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        img.set(x + dx, y + dy, c.starDim);
    } else img.set(x, y, bright < 0.35 ? c.star : c.starDim);
  }

  // the moon, lit from the upper left, its seas from noise, its craters dark on the lit side
  const ramp = [c.moonDeep, c.moonShadow, c.moon, c.moonLight, c.moonHigh];
  const light = [-0.55, -0.55, 0.63];
  img.paint((x, y) => {
    const nx = (x + 0.5 - MOON.x) / MOON.r;
    const ny = (y + 0.5 - MOON.y) / MOON.r;
    const nn = nx * nx + ny * ny;
    if (nn > 1) return undefined;
    const nz = Math.sqrt(1 - nn);
    let v = 0.12 + 0.88 * Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
    if (fbm(x / 5, y / 5, 5, 3) > 0.56) v -= 0.17;
    for (const [cx, cy, cr] of CRATERS) {
      const dx = x + 0.5 - MOON.x - cx;
      const dy = y + 0.5 - MOON.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < cr) v -= dx + dy < 0 ? 0.32 : 0.12;
      else if (d < cr + 1 && dx + dy > 0.5) v += 0.16;
    }
    return bandRamp(ramp, v, x, y);
  });

  // two thin streaks of cloud, one across the lower third of the moon; lit on top where they cross it
  for (const [x0, x1, y0, seed] of [
    [74, WIDTH, 38, 3],
    [0, 66, 20, 9],
  ]) {
    for (let x = x0; x < x1; x++) {
      const wave = Math.round(Math.sin(x / 9 + seed) * 1.2);
      const thick = Math.round(fbm(x / 7, 0, seed, 2) * 4);
      const fade = Math.min(x - x0, x1 - 1 - x);
      for (let j = 0; j < thick; j++) {
        const y = y0 + wave + j;
        if (fade < 3 && bayer(x, y) > fade / 3) continue;
        const onMoon = Math.hypot(x + 0.5 - MOON.x, y + 0.5 - MOON.y) < MOON.r;
        img.set(x, y, onMoon && j === thick - 1 ? c.cloudLit : c.cloud);
      }
    }
  }
  return img;
}

// --- far city ----------------------------------------------------------------------------------

/** The far city's blocks: [x0, x1, top], x1 exclusive, each down to the bottom edge. */
const FAR_BLOCKS = [
  [0, 12, 60],
  [8, 24, 47],
  [11, 20, 42],
  [24, 40, 66],
  [38, 50, 54],
  [48, 70, 62],
  [68, 79, 34],
  [70, 77, 30],
  [77, 96, 57],
  [106, 124, 64],
  [122, 134, 50],
  [132, 150, 60],
  [148, 160, 52],
  [152, 160, 47],
];

/** The far city: blocks, an office tower, a crane, a water tower, masts with blinking lights. */
export function paintFarCity() {
  const c = rgba(FAR);
  const mass = new Img(WIDTH, HEIGHT);
  for (const [x0, x1, top] of FAR_BLOCKS) {
    mass.fillRect(x0, top, x1 - x0, HEIGHT - top, c.base);
    // the side away from the moon in shadow, so that the blocks stand apart
    mass.fillRect(x1 <= MOON.x ? x0 : x1 - 1, top + 1, 1, HEIGHT - top, c.dark);
  }
  // a block with a slanted roof, rising to the right
  for (let x = 94; x < 108; x++) mass.fillRect(x, 46 - Math.floor((x - 94) / 2.5), 1, HEIGHT, c.base);

  const img = new Img(WIDTH, HEIGHT);
  img.blit(mass, 0, 0);
  // haze: the foot of the city sinks into the dark
  img.paint((x, y, cur) => (cur[3] && (y - 84) / 30 > bayer(x, y) ? c.dark : undefined));
  rimLight(img, mass, c.rim);

  // windows: one pixel wide, two high, sparse, a few warm
  const rng = new Rng(77);
  for (let y = 36; y < HEIGHT - 6; y += 4) {
    for (let x = 1; x < WIDTH - 1; x += 3) {
      if (!mass.alpha(x, y - 2) || !mass.alpha(x - 1, y) || !mass.alpha(x + 1, y + 2)) continue;
      const r = rng.next();
      if (r < 0.22) img.fillRect(x, y, 1, 2, c.window);
      else if (r < 0.26) img.fillRect(x, y, 1, 2, c.warm);
    }
  }

  // the crane: a lattice tower on the low block, a long jib, a counter-jib with its weight, a hook
  for (let y = 14; y < 66; y++) {
    img.set(30, y, c.base);
    img.set(33, y, c.base);
    if (y % 4 === 0) img.fillRect(30, y, 4, 1, c.base);
    const k = y % 4;
    img.set(31 + (k < 2 ? 0 : 1), y, c.base);
  }
  img.fillRect(14, 15, 50, 1, c.base);
  img.fillRect(14, 18, 50, 1, c.base);
  for (let x = 14; x < 64; x++) if (x % 3 === 0) img.line(x, 15, x + 1, 18, c.base);
  img.fillRect(17, 18, 6, 4, c.base);
  img.line(31, 8, 14, 15, c.base);
  img.line(32, 8, 62, 15, c.base);
  img.fillRect(31, 8, 2, 7, c.base);
  img.fillRect(53, 19, 1, 17, c.base);
  img.fillRect(52, 36, 3, 2, c.base);
  img.set(53, 38, c.base);
  img.set(31, 7, c.blink);

  // the water tower on its block: legs, a tank with two hoops, a cone roof
  for (const x of [55, 58, 61, 64]) img.fillRect(x, 54, 1, 8, c.base);
  img.line(55, 58, 64, 54, c.base);
  img.line(55, 54, 64, 58, c.base);
  img.fillRect(54, 45, 12, 9, c.base);
  img.fillRect(55, 44, 10, 1, c.base);
  img.fillRect(57, 43, 6, 1, c.base);
  img.fillRect(59, 42, 2, 1, c.base);
  img.fillRect(54, 47, 12, 1, c.dark);
  img.fillRect(54, 51, 12, 1, c.dark);
  img.fillRect(65, 45, 1, 9, c.rim);

  // masts: on the setback, on the office tower, and the radio mast with its dish
  img.fillRect(15, 32, 1, 10, c.base);
  img.fillRect(13, 35, 5, 1, c.base);
  img.fillRect(73, 15, 1, 15, c.base);
  img.fillRect(72, 22, 3, 1, c.base);
  img.set(73, 14, c.blink);
  for (let y = 21; y < 50; y++) {
    img.set(127, y, c.base);
    img.set(129, y, c.base);
    if (y % 3 === 0) img.set(128, y, c.base);
  }
  for (let y = 24; y < 50; y += 6) img.fillRect(125, y, 7, 1, c.base);
  img.fillRect(128, 17, 1, 4, c.base);
  img.set(128, 16, c.blink);
  stamp(img, 131, 34, ['.##', '#..', '#..', '.##', '..#'], {'#': c.base});
  return img;
}

// --- near city ---------------------------------------------------------------------------------

/** The near city's blocks: [x0, x1, top], x1 exclusive. */
const NEAR_BLOCKS = [
  [0, 30, 50],
  [3, 12, 44],
  [30, 36, 62],
  [36, 86, ROOF.y],
  [86, 92, 98],
  [92, 124, 66],
  [111, 120, 60],
  [124, WIDTH, 56],
];

/** A tiny neon font, five pixels high. */
const NEON = /** @type {Record<string, string[]>} */ ({
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  S: ['###', '#..', '###', '..#', '###'],
  I: ['#', '#', '#', '#', '#'],
  G: ['###', '#..', '#.#', '#.#', '###'],
  A: ['###', '#.#', '###', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  ' ': ['..', '..', '..', '..', '..'],
});

/** The tag on the wall: `G` the paint, its drips hang from the bottom row. */
const TAG = [
  '.GGGG.......GGGGGG..GGGGG.',
  'GG..GG......GG......GG..GG',
  '....GG......GGGGG...GG..GG',
  '..GGG...........GG..GG..GG',
  '.GG.....GG..GG..GG..GG..GG',
  'GGGGGG..GG...GGGG...GGGGG.',
];

/** The near city: black blocks, lit windows, a fire escape, a rooftop sign, a tag, cables. */
export function paintNearCity() {
  const c = rgba(NEAR);
  const mass = new Img(WIDTH, HEIGHT);
  for (const [x0, x1, top] of NEAR_BLOCKS) mass.fillRect(x0, top, x1 - x0, HEIGHT - top, c.black);

  const img = new Img(WIDTH, HEIGHT);
  img.blit(mass, 0, 0);
  rimLight(img, mass, c.rim);

  // ledges and parapets
  for (const [x0, x1, y] of [
    [0, 30, 52],
    [36, 86, ROOF.y + 2],
    [92, 124, 68],
    [124, WIDTH, 58],
    [0, 30, 74],
    [92, 124, 88],
  ])
    img.fillRect(x0, y, x1 - x0, 1, c.detail);

  // windows, three by four: dark, or lit with a darker sill row
  /** @type {[number, number, 'yellow' | 'pink' | undefined][]} */
  const windows = [];
  for (let y = 56; y < HEIGHT - 4; y += 7) for (let x = 2; x < 20; x += 5) windows.push([x, y, undefined]);
  for (let y = 86; y < HEIGHT - 4; y += 7) for (let x = 39; x < 84; x += 6) windows.push([x, y, undefined]);
  for (let y = 92; y < HEIGHT - 4; y += 7) for (let x = 95; x < 122; x += 6) windows.push([x, y, undefined]);
  for (let y = 62; y < HEIGHT - 4; y += 7) for (let x = 127; x < WIDTH; x += 6) windows.push([x, y, undefined]);
  /** the lit ones, by position */
  const lit = new Map([
    ['7,63', 'yellow'],
    ['2,77', 'pink'],
    ['12,91', 'yellow'],
    ['45,93', 'pink'],
    ['63,86', 'yellow'],
    ['75,100', 'yellow'],
    ['101,92', 'pink'],
    ['133,62', 'yellow'],
    ['145,76', 'pink'],
    ['151,83', 'yellow'],
    ['139,97', 'pink'],
  ]);
  for (const [x, y] of windows) {
    const glow = lit.get(`${x},${y}`);
    if (glow === 'yellow') {
      img.fillRect(x, y, 3, 3, c.yellow);
      img.fillRect(x, y + 3, 3, 1, c.yellowDim);
    } else if (glow === 'pink') {
      img.fillRect(x, y, 3, 3, c.pink);
      img.fillRect(x, y + 3, 3, 1, c.pinkDim);
    } else img.fillRect(x, y, 3, 4, c.detail);
  }

  // the fire escape down the left block: landings with rails, stairs between them
  for (let y = 60; y < HEIGHT; y += 10) {
    img.fillRect(19, y, 10, 1, c.rim);
    img.fillRect(19, y - 3, 10, 1, c.detail);
    for (let x = 19; x < 29; x += 3) img.fillRect(x, y - 3, 1, 3, c.detail);
    if (y + 10 < HEIGHT) img.line(27, y + 1, 21, y + 9, c.detail);
  }

  // on the roofs: a stair house door, a mast, vents and an air conditioner beside the critter's span
  img.fillRect(6, 47, 3, 3, c.detail);
  img.fillRect(25, 36, 1, 14, c.black);
  img.fillRect(23, 40, 5, 1, c.black);
  img.fillRect(24, 44, 3, 1, c.black);
  img.set(25, 35, c.pink);
  img.fillRect(37, 76, 2, 4, c.black);
  img.fillRect(36, 75, 4, 1, c.black);
  img.fillRect(76, 73, 8, 7, c.black);
  img.fillRect(76, 73, 8, 1, c.rim);
  for (let x = 77; x < 83; x += 2) img.fillRect(x, 75, 1, 4, c.detail);
  img.fillRect(113, 63, 3, 3, c.detail);

  // the rooftop sign, bleeding off the right edge: a board on legs, NO SIGNAL in pink neon, the I dead
  for (const x of [130, 144, 158]) img.fillRect(x, 50, 1, 6, c.black);
  img.line(130, 55, 144, 50, c.black);
  img.line(144, 55, 158, 50, c.black);
  img.fillRect(126, 37, WIDTH - 126, 13, c.black);
  img.fillRect(126, 37, WIDTH - 126, 1, c.rim);
  img.fillRect(126, 37, 1, 13, c.rim);
  img.fillRect(126, 49, WIDTH - 126, 1, c.detail);
  let gx = 129;
  for (const ch of 'NO SIGNAL') {
    const glyph = NEON[ch];
    const colour = ch === 'I' ? c.pinkDead : c.pink;
    stamp(img, gx, 41, glyph, {'#': colour});
    gx += glyph[0].length + 1;
  }
  // the neon's glow on the board
  img.paint((x, y, cur) => {
    if (x < 127 || y < 38 || y > 48 || cur[0] !== c.black[0] || cur[1] !== c.black[1]) return undefined;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const n = img.get(x + dx, y + dy);
      if (n[0] === c.pink[0] && n[1] === c.pink[1] && bayer(x, y) < 0.6) return c.neonGlow;
    }
    return undefined;
  });

  // the tag: green paint outlined in pink, leaning right, dripping
  const tx = 94;
  const ty = 73;
  const tag = new Img(TAG[0].length + 5, TAG.length + 2);
  TAG.forEach((row, j) => {
    const skew = Math.floor((TAG.length - 1 - j) / 2);
    [...row].forEach((ch, i) => {
      if (ch === 'G') tag.set(i + skew + 1, j + 1, c.green);
    });
  });
  tag.outline(c.pink);
  img.blit(tag, tx - 1, ty - 1);
  for (const [x, len] of [
    [95, 3],
    [98, 6],
    [103, 2],
    [108, 4],
    [116, 3],
  ]) {
    img.fillRect(x, ty + TAG.length + 1, 1, len - 1, c.greenShade);
    img.set(x, ty + TAG.length + len, c.green);
  }

  // cables: two power lines from the left block across the critter's roof to the tag wall, one to the sign
  cable(img, [29, 54], [92, 70], 11, c.black);
  cable(img, [29, 57], [92, 72], 13, c.black);
  cable(img, [119, 61], [130, 51], 3, c.black);
  return img;
}
