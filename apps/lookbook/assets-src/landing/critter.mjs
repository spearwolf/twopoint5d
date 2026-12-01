// The critter, the mascot of the landing page: a one-eyed, tentacled blob, 16-bit arcade HD with a
// touch of horror art — black outline, a hue-shifted ramp of its body colour with a white-ish
// highlight upper left, one big off-white eye with a black pupil and a glint, a lid that blinks, a
// dark mouth band with off-white teeth, three stubby tentacles that curl. Every frame is painted by
// code from a pose in exactly the colours of palette row 0, so `PaletteSwap` turns the green
// critter into the pink, yellow, orange and violet ones of the rows below. README.md documents the
// frames and the palette.
import {hex, Img} from '../lib/image.mjs';

/** @typedef {import('../lib/image.mjs').RGBA} RGBA */

/** The canvas of a frame, square. */
export const SIZE = 32;
/** The pixel the critter stands on: the middle of the bottom row, where the outline of its tentacles ends. */
export const PIVOT = {x: 16, y: 31};

/** The palette entries, by what they paint; entries 1–6 change from row to row, the others stay. */
export const ENTRIES = [
  'outline, pupil, lid rim',
  'body highlight',
  'body light',
  'body',
  'body shadow',
  'body deep shadow',
  'mouth',
  'off-white: eye, teeth, glint',
  'eye and teeth shade',
  'veins',
];

const OUTLINE = '#000000';
const OFF_WHITE = '#f5f5f0';
const SHADE = '#bdb8cc';
const VEIN = '#e0445c';

/**
 * The palette, one row per colour variant, `ENTRIES.length` entries each. Row 0 is the source the
 * frames are painted in; entry 3 is the body colour of the mockup.
 * @type {{name: string, colours: string[]}[]}
 */
export const VARIANTS = [
  {
    name: 'green (source)',
    colours: [OUTLINE, '#f2ffd2', '#d8ff86', '#b6ff3b', '#4fba3e', '#1d6a4c', '#0e2a26', OFF_WHITE, SHADE, VEIN],
  },
  {
    name: 'pink',
    colours: [OUTLINE, '#ffe0ec', '#ff8cb9', '#ff3d8b', '#c41f74', '#6a1258', '#2a0822', OFF_WHITE, SHADE, VEIN],
  },
  {
    name: 'yellow',
    colours: [OUTLINE, '#fffbe0', '#fff071', '#ffd400', '#e08600', '#8f3d12', '#2e1206', OFF_WHITE, SHADE, VEIN],
  },
  {
    name: 'orange',
    colours: [OUTLINE, '#ffe4d2', '#ff9a5c', '#ff4a1c', '#bf2216', '#6b1226', '#2a0610', OFF_WHITE, SHADE, VEIN],
  },
  {
    name: 'violet',
    colours: [OUTLINE, '#f0e2ff', '#c68cff', '#9b3dff', '#6424c8', '#33157a', '#140828', OFF_WHITE, SHADE, VEIN],
  },
];

// palette entries by name
const INK = 0;
const HIGHLIGHT = 1;
const LIGHT = 2;
const BODY = 3;
const SHADOW = 4;
const DEEP = 5;
const MOUTH = 6;
const WHITE = 7;
const EYE_SHADE = 8;
const VEINS = 9;

/**
 * A tentacle: `a` the angle it leaves the body at (0 straight down, more turns its tip outward;
 * the middle one: more turns it right), `c` how far it curls over its length (radians, outward),
 * `l` its length in pixels.
 * @typedef {{a: number, c: number, l: number}} Tentacle
 */

/**
 * A pose of the critter.
 * @typedef {object} Pose
 * @property {number} [sx] horizontal stretch of the body, 1 at rest
 * @property {number} [sy] vertical stretch of the body, 1 at rest
 * @property {number} [lean] how far the top of the body leans right, in pixels
 * @property {number} [lift] how far the whole critter is lifted, in pixels
 * @property {number} [lid] 0 open, 0.5 half shut, 1 shut
 * @property {[number, number]} [look] where the pupil sits off the middle of the eye, in pixels
 * @property {number} [pupil] the radius of the pupil
 * @property {[Tentacle, Tentacle, Tentacle]} tentacles left, middle, right
 */

// the body at rest: its bottom row, half its width, the height of its dome above and of its boxy
// lower part below the widest row
const BOTTOM = 26;
const HALF_WIDTH = 12;
const DOME = 11;
const LOWER = 10;
const EYE_RADIUS = 6;

/**
 * Paints one frame: an image of `SIZE` × `SIZE` in the colours of `palette` (row 0 by default).
 * @param {Pose} pose
 * @param {string[]} [palette]
 * @returns {Img}
 */
export function drawCritter(pose, palette = VARIANTS[0].colours) {
  const {sx = 1, sy = 1, lean = 0, lift = 0, lid = 0, look = [0.5, 0.5], pupil = 3, tentacles} = pose;
  const cx = SIZE / 2;
  const bottom = BOTTOM - lift;
  const rx = HALF_WIDTH * sx;
  const dome = DOME * sy;
  const lower = LOWER * sy;
  const widest = bottom - lower;
  const top = widest - dome;
  // the lean shears the body: nothing at the bottom, `lean` at the top
  const shear = (/** @type {number} */ py) => (lean * (bottom - py)) / (bottom - top);

  /** @type {Int8Array} the palette entry of each pixel, −1 clear */
  const px = new Int8Array(SIZE * SIZE).fill(-1);
  /** @type {Int8Array} which tentacle a pixel belongs to, −1 none */
  const owner = new Int8Array(SIZE * SIZE).fill(-1);
  const at = (/** @type {number} */ x, /** @type {number} */ y) => y * SIZE + x;
  const inside = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;

  const inBody = (/** @type {number} */ x, /** @type {number} */ y) => {
    const fx = x + 0.5 - shear(y + 0.5);
    const fy = y + 0.5;
    const u = (fx - cx) / rx;
    if (fy < widest) {
      const v = (fy - widest) / dome;
      return u * u + v * v <= 1;
    }
    const v = (fy - widest) / lower;
    return u ** 4 + v ** 4 <= 1;
  };

  // the tentacles: a stroke of shrinking discs along a path that turns by its curl, most near the tip
  tentacles.forEach((t, i) => {
    const side = i - 1;
    const mirror = side < 0 ? -1 : 1;
    let x = cx + side * 7.5 * sx + shear(bottom - 2);
    let y = bottom - 2.5;
    let angle = t.a * mirror;
    const steps = Math.ceil(t.l * 4);
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const r = 2.7 - 1.75 * f;
      for (let py = Math.floor(y - r); py <= Math.ceil(y + r); py++) {
        for (let qx = Math.floor(x - r); qx <= Math.ceil(x + r); qx++) {
          const dx = qx + 0.5 - x;
          const dy = py + 0.5 - y;
          if (inside(qx, py) && dx * dx + dy * dy <= r * r) {
            px[at(qx, py)] = BODY;
            owner[at(qx, py)] = i;
          }
        }
      }
      x += Math.sin(angle) * 0.25;
      y += Math.cos(angle) * 0.25;
      angle += t.c * mirror * 2 * f * (1 / steps);
    }
  });

  // the tentacles shaded by their edges, lit from the upper left: dark where the right or the
  // bottom is open, light where the left is, and in the shade of the body near their roots
  const tentacleShade = new Int8Array(SIZE * SIZE).fill(-1);
  const clear = (/** @type {number} */ x, /** @type {number} */ y) => !inside(x, y) || px[at(x, y)] < 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (owner[at(x, y)] < 0) continue;
      let e = BODY;
      if (clear(x - 1, y) || clear(x - 1, y - 1)) e = LIGHT;
      if (clear(x + 1, y) || clear(x + 1, y + 1)) e = SHADOW;
      if (clear(x, y + 1)) e = clear(x - 1, y + 1) && !clear(x - 1, y) ? SHADOW : DEEP;
      if (y < bottom + 1) e = Math.max(e, SHADOW);
      tentacleShade[at(x, y)] = e;
    }
  }
  for (let i = 0; i < tentacleShade.length; i++) if (tentacleShade[i] >= 0) px[i] = tentacleShade[i];
  // where two tentacles touch, a line of ink keeps them apart
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const o = owner[at(x, y)];
      if (o < 0 || y < bottom) continue;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const n = inside(x + dx, y + dy) ? owner[at(x + dx, y + dy)] : -1;
        if (n >= 0 && n !== o) px[at(x, y)] = INK;
      }
    }
  }

  // the body, shaded as a ball lit from the upper left, its highlight a spot of its own
  const midY = (top + bottom) / 2;
  const halfH = (bottom - top) / 2;
  const hx = cx - 0.52 * rx;
  const hy = top + 0.3 * dome;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!inBody(x, y)) continue;
      const fx = x + 0.5 - shear(y + 0.5);
      const u = (fx - cx) / rx;
      const v = (y + 0.5 - midY) / halfH;
      const nz = Math.sqrt(Math.max(0, 1 - u * u - v * v * 0.7));
      const light = -0.62 * u - 0.55 * v + 0.56 * nz;
      let e = light > 0.74 ? LIGHT : light > 0.12 ? BODY : light > -0.38 ? SHADOW : DEEP;
      const sh = ((fx - hx) / 2.3) ** 2 + ((y + 0.5 - hy) / 1.5) ** 2;
      if (sh <= 1) e = HIGHLIGHT;
      px[at(x, y)] = e;
    }
  }
  // a second, smaller glint of the highlight
  const dotX = Math.round(hx + 2.6 + shear(hy - 2));
  const dotY = Math.round(hy - 2.2);
  if (inside(dotX, dotY) && inBody(dotX, dotY)) px[at(dotX, dotY)] = HIGHLIGHT;

  // the mouth: a band of ink with the dark inside and the teeth, its ends turned up into a grin
  const mouthTop = bottom - 6;
  const mouthHalf = Math.round(7.5 * sx);
  for (let dx = -mouthHalf; dx < mouthHalf; dx++) {
    const x = Math.round(cx + dx + shear(mouthTop + 2));
    const k = (dx + 0.5) / mouthHalf;
    const curve = Math.round(-1.6 * k * k);
    const y0 = mouthTop + curve;
    const end = dx === -mouthHalf || dx === mouthHalf - 1;
    for (let j = 0; j < 5; j++) {
      if (!inside(x, y0 + j)) continue;
      px[at(x, y0 + j)] = end || j === 0 || j === 4 ? INK : MOUTH;
    }
    if (end) continue;
    // the upper teeth two pixels wide with a shaded tip, one apart; the lower ones fangs under the gaps
    const phase = (((dx + mouthHalf) % 3) + 3) % 3;
    if (phase !== 0) px[at(x, y0 + 1)] = WHITE;
    if (phase === 1) px[at(x, y0 + 2)] = EYE_SHADE;
    if (phase === 0 && dx > -mouthHalf + 1 && dx < mouthHalf - 2) px[at(x, y0 + 3)] = WHITE;
  }

  // the eye: a ring of ink round an off-white ball, shaded at its lower right and under the brow
  const ery = EYE_RADIUS * Math.min(1, sy ** 1.5);
  const erx = EYE_RADIUS * Math.min(1.1, Math.sqrt(sx));
  const ecy = mouthTop - 1.5 - ery;
  const ecx = cx + shear(ecy);
  const eyeD = (/** @type {number} */ x, /** @type {number} */ y) => Math.hypot((x + 0.5 - ecx) / erx, (y + 0.5 - ecy) / ery);
  const pcx = ecx + look[0];
  const pcy = ecy + look[1];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const d = eyeD(x, y);
      const ring = Math.hypot((x + 0.5 - ecx) / (erx + 1), (y + 0.5 - ecy) / (ery + 1));
      if (d > 1 && ring <= 1) {
        px[at(x, y)] = INK;
        continue;
      }
      if (d > 1) continue;
      const lx = (x + 0.5 - ecx) / erx;
      const ly = (y + 0.5 - ecy) / ery;
      let e = WHITE;
      if (lx * 0.55 + ly * 0.85 > 0.6 || ly < -0.78) e = EYE_SHADE;
      if (Math.hypot(x + 0.5 - pcx, y + 0.5 - pcy) <= pupil) e = INK;
      px[at(x, y)] = e;
    }
  }
  // the veins at the edge of the white, a hint of a night without sleep
  for (const [vx, vy] of [
    [-5, 1],
    [-4, 1],
    [-3, 2],
    [-4, 2],
    [-5, 3],
    [5, -2],
    [4, -1],
  ]) {
    const x = Math.round(ecx + vx * (erx / EYE_RADIUS) - 0.5);
    const y = Math.round(ecy + vy * (ery / EYE_RADIUS) - 0.5);
    if (inside(x, y) && px[at(x, y)] === WHITE && eyeD(x, y) <= 1) px[at(x, y)] = VEINS;
  }
  // the glint: two pixels upper left of the middle of the pupil, one at its lower right
  const gx = Math.floor(pcx - 1.6);
  const gy = Math.floor(pcy - 1.6);
  for (const [x, y] of [
    [gx, gy],
    [gx + 1, gy],
    [gx, gy + 1],
    [Math.floor(pcx + 1), Math.floor(pcy + 1)],
  ]) {
    if (inside(x, y) && eyeD(x, y) <= 1) px[at(x, y)] = WHITE;
  }

  // the lid: skin over the upper part of the eye down to a curved rim of ink; shut, skin over the
  // whole eye, the rim a seam across its middle with three lashes splayed under it
  if (lid > 0) {
    const shut = lid >= 1;
    const reach = shut ? ecy - 0.9 : ecy - ery + lid * 2 * ery;
    /** @param {number} x the row of the rim in column x */
    const rimAt = (x) => {
      const k = (x + 0.5 - ecx) / erx;
      return Math.ceil(reach + 1.4 * (1 - k * k) - 1.5);
    };
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (eyeD(x, y) > 1) continue;
        const rim = rimAt(x);
        const k = (x + 0.5 - ecx) / erx;
        if (y < rim) px[at(x, y)] = y < rim - 1 && (k < -0.2 || y + 0.5 < ecy - ery + 2.5) ? LIGHT : BODY;
        else if (y === rim) px[at(x, y)] = INK;
        else if (shut) px[at(x, y)] = y === rim + 1 ? SHADOW : BODY;
      }
    }
    if (shut) {
      for (const [lx, dx] of [
        [-3.5, -1],
        [0, 0],
        [3.5, 1],
      ]) {
        const x = Math.round(ecx + lx - 0.5);
        const y = rimAt(x);
        for (const [qx, qy] of [
          [x, y + 1],
          [x + dx, y + 2],
        ]) {
          if (inside(qx, qy) && eyeD(qx, qy) <= 1) px[at(qx, qy)] = INK;
        }
      }
    }
  }

  const img = new Img(SIZE, SIZE);
  const colours = palette.map((c) => hex(c));
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const e = px[at(x, y)];
      if (e >= 0) img.set(x, y, colours[e]);
    }
  }
  img.outline(colours[INK]);
  return img;
}

/**
 * @param {number} a
 * @param {number} c
 * @param {number} l
 * @returns {Tentacle}
 */
const t = (a, c, l) => ({a, c, l});

/** The rest: open eye, tentacles a little apart, their tips curled out. */
const REST = /** @type {Pose} */ ({
  tentacles: [t(0.32, 0.9, 6.6), t(0.05, 0.4, 6.8), t(0.32, 0.9, 6.6)],
});

/**
 * The animations, frame by frame: a pose and its duration in ms. `hop` squashes and stretches in
 * place — the lift of a hop is the scene's to give —; `wobble` sways the tentacles; `blink` shuts
 * the eye.
 * @type {{name: string, direction: 'forward', color: string, frames: [Pose, number][]}[]}
 */
export const ANIMATIONS = [
  {
    name: 'hop',
    direction: 'forward',
    color: '#b6ff3b',
    frames: [
      // crouch: squashed, eye narrowed, tentacles splayed
      [
        {
          sx: 1.08,
          sy: 0.88,
          lift: -1,
          lid: 0.22,
          look: [0.5, 1.2],
          tentacles: [t(0.75, 0.8, 5.8), t(0.12, 0.4, 5.6), t(0.75, 0.8, 5.8)],
        },
        80,
      ],
      // take-off: stretched, tentacles pushed straight down
      [{sx: 0.9, sy: 1.08, look: [0.5, -1.2], tentacles: [t(0.1, -0.15, 6.8), t(0, 0, 7.0), t(0.1, -0.15, 6.8)]}, 70],
      // rise: tentacles trailing, drawn in
      [
        {sx: 0.95, sy: 1.04, lift: 1, look: [1, -0.8], tentacles: [t(-0.05, -0.5, 6.2), t(0, 0.15, 6.4), t(-0.05, -0.5, 6.2)]},
        110,
      ],
      // the top of the hop: tentacles curled right up
      [{sx: 1.04, sy: 0.98, lift: 2, look: [1.2, 0.2], tentacles: [t(0.8, 1.3, 6.2), t(-0.1, 0.9, 5.8), t(0.8, 1.3, 6.2)]}, 140],
      // fall: eye wide, tentacles reaching for the ground
      [
        {
          sx: 0.97,
          sy: 1.03,
          lift: 1,
          look: [0.6, 1.4],
          pupil: 2.3,
          tentacles: [t(0.6, 0.2, 6.8), t(0.08, 0.1, 7.0), t(0.6, 0.2, 6.8)],
        },
        110,
      ],
      // land: squashed flat, tentacles flattened sideways
      [
        {
          sx: 1.1,
          sy: 0.86,
          lift: -2,
          lid: 0.3,
          look: [0.5, 1.3],
          tentacles: [t(0.95, 0.6, 6.0), t(0.2, 0.5, 5.4), t(0.95, 0.6, 6.0)],
        },
        90,
      ],
    ],
  },
  {
    name: 'wobble',
    direction: 'forward',
    color: '#ff3d8b',
    frames: [
      [{lean: -1, look: [-0.6, 0.5], tentacles: [t(0.55, 1.4, 6.6), t(-0.3, -0.8, 6.8), t(0.05, 0.2, 6.6)]}, 150],
      [{lean: 0, look: [0, 0.6], tentacles: [t(0.3, 0.6, 6.6), t(0.05, 0.6, 6.8), t(0.4, 1.4, 6.6)]}, 150],
      [{lean: 1, look: [0.9, 0.5], tentacles: [t(0.05, 0.2, 6.6), t(0.3, 0.9, 6.8), t(0.55, 1.4, 6.6)]}, 150],
      [{lean: 0, look: [0.4, 0.6], tentacles: [t(0.4, 1.4, 6.6), t(0.05, -0.4, 6.8), t(0.3, 0.6, 6.6)]}, 150],
    ],
  },
  {
    name: 'blink',
    direction: 'forward',
    color: '#ffd400',
    frames: [
      [REST, 2400],
      [{...REST, lid: 0.5}, 60],
      [{...REST, lid: 1}, 130],
    ],
  },
];
