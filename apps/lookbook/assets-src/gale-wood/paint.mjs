// The painted surfaces of gale-wood: the bark of the four species, the leaf cards of their crowns, the
// ground and the skin of the folk. Every patch of paint is a dab of a stroke that ComfyUI painted
// (stamps.mjs); code only decides where the dabs land, so the tiling surfaces close on themselves by
// construction. What is painted is the colour of the thing, no sun and no cast shadow: the light function
// of the demo makes light and shade, so a tree looks the same as a model and as an impostor.
import path from 'node:path';
import {Rng, valueNoise} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {LEAFLET, ramp} from '../palm-grove/paint.mjs';
import {loadStamps, StampCanvas} from './stamps.mjs';

/** @typedef {import('./stamps.mjs').Stamp} Stamp */
/** @typedef {{width: number, height: number, data: Buffer}} Picture */
/** @typedef {[number, number]} Point */

/** The species, in the order of the strips of `paintBark()` and the rows of `paintLeaves()`. */
export const SPECIES = ['tree_corkscrew', 'tree_lantern', 'tree_knot', 'fir_spire'];

const RAW = path.join(ASSETS_SRC, 'gale-wood', 'raw');
const [DABS, SWEEPS, DRIES] = await Promise.all(
  ['dab', 'sweep', 'dry'].map((name) => loadStamps(path.join(RAW, `stamps-${name}.webp`))),
);
const whole = (/** @type {Stamp} */ s) => s.width >= 200;
/** Round dabs, long sweeps with a frayed end, short dry strokes, and the spatter that broke off them. */
const DAB = DABS;
const SWEEP = SWEEPS.filter(whole);
const DRY = DRIES.filter(whole);
const SPECK = [...SWEEPS, ...DRIES].filter((s) => !whole(s));

const CORK_BARK = ramp('#3b2530', '#5f3a33', '#8a5839', '#b27e48', '#d4a462', '#eccb8e');
const LANTERN_BARK = ramp('#4c3442', '#6f505b', '#92717a', '#b29392', '#cfb3aa', '#e7d3c5');
const KNOT_BARK = ramp('#25192b', '#422838', '#643a3e', '#875244', '#a76f4e', '#c69365');
const FIR_BARK = ramp('#1c1424', '#30202e', '#482d35', '#634038', '#80553e', '#9e714d');
const CORK_LEAF = ramp('#76361d', '#a55224', '#cf762c', '#e89a37', '#f4bf55', '#fbe08f');
const LANTERN_LEAF = ramp('#6a2839', '#97404f', '#c2626a', '#de8986', '#f0b1a3', '#fbd8c7');
const KNOT_LEAF = ramp('#5a1c22', '#8b2a24', '#bb4226', '#dd632f', '#f08b45', '#f8b56b');
const NEEDLES = ramp('#131a29', '#1a2f3f', '#21464e', '#2e595d', '#475a71', '#665a88', '#87719f');
const POD = ramp('#5a2440', '#893a50', '#bd5b59', '#de8862', '#f2b677', '#fde0a8');
const SEAM = ramp('#1f1028', '#3a1c38', '#5c2c48');
const EARTH = ramp('#4a3329', '#5f4330', '#745436', '#89653e', '#9c7648');
const MOSS = ramp('#463b29', '#5a4f31', '#6e6339', '#827442', '#94854f');
const FALLEN_OCHRE = ramp('#6a4a2e', '#886236', '#a37a44', '#b99056');
const FALLEN_ROSE = ramp('#683a3a', '#82504c', '#9c665c', '#b17e6e');
const FALLEN_ORANGE = ramp('#704230', '#8e5634', '#a86c3e', '#bd834e');
const FOLK = ramp('#0b0f2e', '#131b46', '#1b295f', '#243777', '#2f4e8e', '#4868a6', '#6886be');

const WRAP = {x: true, y: true};

/**
 * One dab of a stamp picked from `stamps`, `length` pixels long, its tone around `tone`.
 * @param {StampCanvas} c
 * @param {Rng} rng
 * @param {Stamp[]} stamps
 * @param {object} o
 * @param {number} o.x
 * @param {number} o.y
 * @param {number} o.angle
 * @param {number} o.length
 * @param {number[][]} o.ramp
 * @param {number} o.tone
 * @param {number} [o.stretch]
 * @param {number} [o.contrast]
 * @param {number} [o.opacity]
 */
function dab(c, rng, stamps, {x, y, angle, length, ramp: colours, tone, stretch = 1, contrast = 0.6, opacity = 1}) {
  const stamp = rng.pick(stamps);
  c.dab({
    stamp,
    x,
    y,
    angle,
    scale: length / stamp.width / stretch,
    ramp: colours,
    toneShift: tone - 0.5,
    stretch,
    contrast,
    opacity,
    seed: rng.int(1, 1e6),
  });
}

/**
 * The point at `t` of the quadratic curve `Canvas#stroke` draws, and its direction there.
 * @param {Point} from
 * @param {Point} to
 * @param {number} bend
 * @param {number} t
 * @returns {[number, number, number]} x, y and the angle
 */
function along(from, to, bend, t) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const [mx, my] = [(from[0] + to[0]) / 2 - dy * bend, (from[1] + to[1]) / 2 + dx * bend];
  const x = (1 - t) ** 2 * from[0] + 2 * t * (1 - t) * mx + t * t * to[0];
  const y = (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * my + t * t * to[1];
  const angle = Math.atan2((1 - t) * (my - from[1]) + t * (to[1] - my), (1 - t) * (mx - from[0]) + t * (to[0] - mx));
  return [x, y, angle];
}

/**
 * Pictures laid side by side into one.
 * @param {number} width
 * @param {number} height
 * @param {[Picture, number, number][]} parts each with its left and top
 * @returns {Picture}
 */
function compose(width, height, parts) {
  const data = Buffer.alloc(width * height * 4);
  for (const [part, left, top] of parts) {
    for (let y = 0; y < part.height; y++) {
      part.data.copy(data, ((top + y) * width + left) * 4, y * part.width * 4, (y + 1) * part.width * 4);
    }
  }
  return {width, height, data};
}

// ——— bark: one strip 256 wide and 1024 high per species, closed left–right and top–bottom ———

/** The corkscrew: ochre-umber bark whose long strokes climb along the helix of the trunk. */
function corkscrewBark() {
  const c = new StampCanvas(256, 1024, '#5e3c32', 255, WRAP);
  const rng = new Rng(201);
  const lean = -1.12;
  // a stroke goes up the helix or down it, so the heads of the strokes do not all point one way
  const at = () => ({
    x: rng.range(0, 256),
    y: rng.range(0, 1024),
    angle: lean + rng.pick([0, Math.PI]) + rng.range(-0.06, 0.06),
    stretch: 2.2,
    ramp: CORK_BARK,
  });
  for (let i = 0; i < 130; i++) dab(c, rng, SWEEP, {...at(), length: rng.range(240, 360), tone: rng.range(0.12, 0.3)});
  for (let i = 0; i < 260; i++) {
    const stamps = rng.next() < 0.5 ? SWEEP : DRY;
    dab(c, rng, stamps, {...at(), length: rng.range(160, 300), tone: rng.range(0.28, 0.54), contrast: 0.7});
  }
  for (let i = 0; i < 90; i++)
    dab(c, rng, DRY, {...at(), length: rng.range(80, 160), tone: rng.range(0.56, 0.76), contrast: 0.8, opacity: 0.85});
  return c.finish();
}

/** The lantern tree: smooth rose-grey bulb bark in soft strokes around the trunk, the lenticels across it. */
function lanternBark() {
  const c = new StampCanvas(256, 1024, '#987a7e', 255, WRAP);
  const rng = new Rng(203);
  const at = () => ({x: rng.range(0, 256), y: rng.range(0, 1024), ramp: LANTERN_BARK});
  const around = () => rng.pick([0, Math.PI]) + rng.range(-0.05, 0.05);
  for (let i = 0; i < 170; i++) {
    const look = {tone: rng.range(0.34, 0.58), stretch: 2, contrast: 0.3, opacity: 0.6};
    dab(c, rng, SWEEP, {...at(), angle: around(), length: rng.range(160, 260), ...look});
  }
  for (let i = 0; i < 140; i++) {
    const look = {tone: rng.range(0.5, 0.72), contrast: 0.3, opacity: 0.3};
    dab(c, rng, DAB, {...at(), angle: rng.range(0, 6.3), length: rng.range(36, 70), ...look});
  }
  // the lenticels run around the trunk, short, thin and dark
  for (let i = 0; i < 90; i++) {
    const look = {tone: rng.range(0.08, 0.22), stretch: 1.8, contrast: 0.5, opacity: 0.85};
    dab(c, rng, DRY, {...at(), angle: around(), length: rng.range(18, 46), ...look});
  }
  return c.finish();
}

/** The knot tree: rough umber-violet bark in dry strokes, its grain bending around three knots. */
function knotBark() {
  const c = new StampCanvas(256, 1024, '#4e2e3a', 255, WRAP);
  const rng = new Rng(207);
  /** @type {Point[]} */
  const knots = Array.from({length: 3}, (_, i) => [rng.range(0, 256), ((i + rng.range(0.25, 0.75)) * 1024) / 3]);
  const near = (/** @type {number} */ d, /** @type {number} */ period) => d - period * Math.round(d / period);
  // The grain runs up the trunk and parts around a knot as water around a stone (the potential flow
  // around a cylinder of radius 34), measured across the seams of the strip.
  const flow = (/** @type {number} */ x, /** @type {number} */ y) => {
    let [up, across] = [1, 0];
    for (const [kx, ky] of knots) {
      const [w, u] = [near(x - kx, 256), -near(y - ky, 1024)];
      const r2 = Math.max(34 * 34, u * u + w * w);
      const theta = Math.atan2(w, u);
      up -= ((34 * 34) / r2) * Math.cos(2 * theta);
      across -= ((34 * 34) / r2) * Math.sin(2 * theta);
    }
    return Math.atan2(-up, across);
  };
  const at = () => {
    const [x, y] = [rng.range(0, 256), rng.range(0, 1024)];
    return {x, y, angle: flow(x, y) + rng.pick([0, Math.PI]) + rng.range(-0.12, 0.12), stretch: 1.8};
  };
  for (let i = 0; i < 170; i++)
    dab(c, rng, DRY, {...at(), length: rng.range(180, 300), ramp: KNOT_BARK, tone: rng.range(0.12, 0.3), contrast: 0.8});
  for (let i = 0; i < 360; i++)
    dab(c, rng, DRY, {...at(), length: rng.range(110, 240), ramp: KNOT_BARK, tone: rng.range(0.3, 0.56), contrast: 0.9});
  for (let i = 0; i < 170; i++) {
    const look = {ramp: KNOT_BARK, tone: rng.range(0.6, 0.84), contrast: 0.9, opacity: 0.8};
    dab(c, rng, DRY, {...at(), length: rng.range(50, 120), ...look});
  }
  // the eye of a knot, dark, with a light lip
  for (const [x, y] of knots) {
    dab(c, rng, DAB, {x, y, angle: rng.range(0, 6), length: 46, ramp: KNOT_BARK, tone: 0.5, contrast: 0.7});
    dab(c, rng, DAB, {x, y, angle: rng.range(0, 6), length: 30, ramp: KNOT_BARK, tone: 0.08, contrast: 0.5});
  }
  return c.finish();
}

/** The fir: dark violet-brown bark that comes off in flakes. */
function firBark() {
  const c = new StampCanvas(256, 1024, '#35232e', 255, WRAP);
  const rng = new Rng(211);
  const at = () => ({x: rng.range(0, 256), y: rng.range(0, 1024)});
  for (let i = 0; i < 150; i++) {
    const look = {ramp: FIR_BARK, tone: rng.range(0.08, 0.24), contrast: 0.7};
    dab(c, rng, DRY, {...at(), angle: -Math.PI / 2 + rng.range(-0.1, 0.1), length: rng.range(120, 200), ...look});
  }
  // the flakes lie across the trunk, each a short stroke with a lighter one on its upper edge
  for (let i = 0; i < 620; i++) {
    const {x, y} = at();
    const angle = rng.pick([0, Math.PI]) + rng.range(-0.3, 0.3);
    const length = rng.range(38, 72);
    const tone = rng.range(0.28, 0.6);
    dab(c, rng, DRY, {x, y, angle, length, ramp: FIR_BARK, tone, contrast: 0.8});
    if (rng.next() < 0.5) {
      const look = {ramp: FIR_BARK, tone: tone + 0.24, contrast: 0.8, opacity: 0.8};
      dab(c, rng, DRY, {x, y: y - length * 0.12, angle, length: length * 0.55, ...look});
    }
  }
  for (let i = 0; i < 90; i++)
    dab(c, rng, SPECK, {...at(), angle: rng.range(0, 6), length: rng.range(14, 26), ramp: FIR_BARK, tone: 0.8, opacity: 0.7});
  return c.finish();
}

/**
 * `bark`, 1024 × 1024: one strip 256 wide per species, in the order of `SPECIES`, each closed left–right,
 * so that a trunk maps one turn around onto its strip, and top–bottom.
 * @returns {Picture}
 */
export function paintBark() {
  const strips = [corkscrewBark(), lanternBark(), knotBark(), firBark()];
  return compose(
    1024,
    1024,
    strips.map((strip, i) => [strip, i * 256, 0]),
  );
}

// ——— leaves: cards of 512 × 512 with clear pixels around the leaves ———

/**
 * A place in a lumpy disc of radius `radius` around the middle of a card, spread evenly over its area;
 * the lumps of its edge are those of `seed`, the same for every rank of a card.
 * @param {Rng} rng
 * @param {number} radius
 * @param {number} seed
 * @returns {Point}
 */
function inDisc(rng, radius, seed) {
  const angle = rng.range(0, Math.PI * 2);
  const edge = radius * (0.78 + 0.22 * valueNoise((angle / (Math.PI * 2)) * 6, 0, seed, 6));
  const r = Math.sqrt(rng.next()) * edge;
  return [256 + Math.cos(angle) * r, 256 + Math.sin(angle) * r];
}

/**
 * Twigs from the middle of a card out under the leaves.
 * @param {StampCanvas} c
 * @param {Rng} rng
 * @param {number[][]} bark
 * @param {number} count
 * @param {number} reach
 */
function twigs(c, rng, bark, count, reach) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const r = reach * rng.range(0.7, 1);
    c.stroke({
      from: [256, 256],
      to: [256 + Math.cos(angle) * r, 256 + Math.sin(angle) * r],
      bend: rng.range(-0.1, 0.1),
      width: 4,
      profile: (t) => 1 - 0.7 * t,
      ramp: bark,
      tone: () => 0.3,
      bristle: 0.2,
      seed: rng.int(1, 1e6),
    });
  }
}

/** A cluster of the corkscrew's round leaves, laid flat: a dark rank under, lighter ones over it. */
function corkscrewCard(/** @type {number} */ seed) {
  const c = new StampCanvas(512, 512, '#cf762c');
  const rng = new Rng(seed);
  twigs(c, rng, CORK_BARK, 7, 190);
  for (const [rank, count] of [24, 20, 15].entries()) {
    for (let i = 0; i < count; i++) {
      const [x, y] = inDisc(rng, 196 - rank * 26, seed);
      const look = {ramp: CORK_LEAF, tone: 0.24 + rank * 0.18 + rng.range(-0.08, 0.08), contrast: 0.55};
      dab(c, rng, DAB, {x, y, angle: rng.range(0, 6.3), length: rng.range(52, 80) * (1 - rank * 0.1), ...look});
    }
  }
  return c.finish();
}

/** Loose rose leaves of the lantern tree, along stems that hang from the top of the card. */
function lanternCard(/** @type {number} */ seed) {
  const c = new StampCanvas(512, 512, '#c2626a');
  const rng = new Rng(seed);
  for (let s = 0; s < 3; s++) {
    /** @type {Point} */
    const from = [130 + s * 126 + rng.range(-30, 30), 26];
    /** @type {Point} */
    const to = [from[0] + rng.range(-80, 80), rng.range(400, 470)];
    const bend = rng.range(-0.2, 0.2);
    c.stroke({
      from,
      to,
      bend,
      width: 3.5,
      profile: (t) => 1 - 0.6 * t,
      ramp: LANTERN_BARK,
      tone: () => 0.3,
      seed: rng.int(1, 1e6),
    });
    for (let t = 0.12; t < 1; t += rng.range(0.07, 0.12)) {
      const [x, y, angle] = along(from, to, bend, t);
      const side = rng.pick([-1, 1]);
      const out = angle + side * rng.range(0.6, 1.1);
      const length = rng.range(84, 120) * (1 - 0.3 * t);
      const look = {ramp: LANTERN_LEAF, tone: rng.range(0.3, 0.68), stretch: 1.5, contrast: 0.6};
      const [lx, ly] = [x + (Math.cos(out) * length) / 2, y + (Math.sin(out) * length) / 2];
      dab(c, rng, DRY, {x: lx, y: ly, angle: out, length, ...look});
    }
  }
  return c.finish();
}

/**
 * The pod of the lantern tree, opaque: the skin of a spindle body, its length along x and its turn along
 * y (closed top–bottom), shut along the middle like an eye, lids and lashes.
 */
function pod() {
  const c = new StampCanvas(512, 512, '#bd5b59', 255, {y: true});
  const rng = new Rng(223);
  for (let i = 0; i < 160; i++) {
    const look = {ramp: POD, tone: rng.range(0.3, 0.6), contrast: 0.5};
    dab(c, rng, SWEEP, {
      x: rng.range(0, 512),
      y: rng.range(0, 512),
      angle: rng.range(-0.06, 0.06),
      length: rng.range(140, 240),
      ...look,
    });
  }
  // the lids, lighter, swelling towards the middle of the length, in strokes that follow their curve
  const lid = (/** @type {number} */ x) => 78 * Math.sin(Math.PI * Math.min(1, Math.max(0, (x - 40) / 432))) ** 0.8;
  for (let i = 0; i < 90; i++) {
    const x = rng.range(70, 442);
    const across = rng.range(-0.85, 0.85);
    const y = 256 + across * lid(x);
    // the slope of the curve `256 + across · lid(x)` at x
    const angle = Math.atan(across * (lid(x + 1) - lid(x - 1)) * 0.5) + rng.pick([0, Math.PI]);
    const look = {ramp: POD, tone: rng.range(0.62, 0.86) - Math.abs(across) * 0.2, stretch: 1.6, contrast: 0.45};
    dab(c, rng, DRY, {x, y, angle, length: rng.range(70, 130) * (1 - Math.abs(across) * 0.4), ...look});
  }
  // the crease of the upper lid, the seam, and the lashes hanging from it
  c.stroke({
    from: [44, 256],
    to: [468, 256],
    bend: -0.17,
    width: 3,
    profile: (t) => Math.sin(Math.PI * t),
    ramp: SEAM,
    tone: () => 0.8,
    dry: 0.2,
    seed: 1,
  });
  c.stroke({
    from: [40, 256],
    to: [472, 256],
    bend: 0.04,
    width: 6,
    profile: (t) => Math.sin(Math.PI * t) ** 0.6,
    ramp: SEAM,
    tone: () => 0.3,
    seed: 2,
  });
  for (let i = 0; i < 11; i++) {
    const t = 0.14 + (i / 10) * 0.72;
    const [x, y] = along([40, 256], [472, 256], 0.04, t);
    const lean = (t - 0.5) * 0.9;
    const length = 26 * Math.sin(Math.PI * t) + 8;
    const to = /** @type {Point} */ ([x + Math.sin(lean) * length, y + Math.cos(lean) * length]);
    c.stroke({from: [x, y], to, bend: 0.12, width: 2.6, profile: LEAFLET, ramp: SEAM, tone: () => 0.2, seed: 3 + i});
  }
  return c.finish();
}

/** An orange-red puff of the knot tree: small round leaves heaped into a lumpy ball. */
function knotCard(/** @type {number} */ seed) {
  const c = new StampCanvas(512, 512, '#bb4226');
  const rng = new Rng(seed);
  twigs(c, rng, KNOT_BARK, 5, 170);
  for (const [rank, count] of [70, 56, 38].entries()) {
    for (let i = 0; i < count; i++) {
      const [x, y] = inDisc(rng, 200 - rank * 30, seed);
      const look = {ramp: KNOT_LEAF, tone: 0.2 + rank * 0.2 + rng.range(-0.08, 0.08), contrast: 0.55};
      dab(c, rng, DAB, {x, y, angle: rng.range(0, 6.3), length: rng.range(34, 52), ...look});
    }
  }
  return c.finish();
}

/** A spray of the fir: a twig from the left edge with side twigs, dark teal needles turning violet. */
function firCard(/** @type {number} */ seed) {
  const c = new StampCanvas(512, 512, '#21464e');
  const rng = new Rng(seed);
  /** @type {[Point, Point, number, number][]} from, to, bend and width of every twig */
  const branches = [];
  /** @type {Point} */
  const start = [14, 256 + rng.range(-12, 12)];
  /** @type {Point} */
  const end = [452, 256 + rng.range(-40, 20)];
  const bend = rng.range(-0.06, 0.06);
  branches.push([start, end, bend, 4.5]);
  for (let t = 0.14, side = rng.pick([-1, 1]); t < 0.86; t += rng.range(0.1, 0.14), side = -side) {
    const [x, y, angle] = along(start, end, bend, t);
    const out = angle + side * rng.range(0.55, 0.85);
    // the needles reach about 46 pixels past a twig; they stay inside the card
    const room = Math.min(
      (Math.cos(out) > 0 ? 462 - x : x - 50) / Math.abs(Math.cos(out)),
      (210 - Math.abs(y - 256)) / Math.abs(Math.sin(out)),
    );
    const length = Math.min(room, rng.range(170, 230) * (1 - 0.5 * t));
    branches.push([[x, y], [x + Math.cos(out) * length, y + Math.sin(out) * length], -side * 0.08, 2.6]);
  }
  // a body of paint under the needles, so the spray keeps its mass when it is drawn small
  for (const [from, to, b] of branches) {
    for (let t = 0.1; t < 0.8; t += 0.12) {
      const [x, y, angle] = along(from, to, b, t);
      dab(c, rng, DRY, {x, y, angle, length: rng.range(60, 90), ramp: NEEDLES, tone: rng.range(0.14, 0.26), contrast: 0.5});
    }
  }
  for (const [from, to, b, width] of branches) {
    const look = {ramp: FIR_BARK, tone: () => 0.35, bristle: 0.2};
    c.stroke({from, to, bend: b, width, profile: (t) => 1 - 0.6 * t, ...look, seed: rng.int(1, 1e6)});
  }
  for (const [from, to, b] of branches) {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 6);
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const [x, y, angle] = along(from, to, b, t);
      for (const side of [-1, 1]) {
        const out = angle + side * rng.range(0.45, 0.8);
        const length = rng.range(30, 46) * (1 - 0.35 * t);
        // dark teal at the twig, violet towards the tips of the spray
        const base = 0.2 + 0.5 * t + rng.range(-0.12, 0.12);
        c.stroke({
          from: [x, y],
          to: [x + Math.cos(out) * length, y + Math.sin(out) * length],
          width: 2.8,
          profile: LEAFLET,
          ramp: NEEDLES,
          tone: (s) => base + 0.15 * s,
          bristle: 0.15,
          ragged: 0,
          seed: rng.int(1, 1e6),
        });
      }
    }
  }
  return c.finish();
}

/**
 * `leaves`, 2048 × 2048: one row of four cards 512 × 512 per species, in the order of `SPECIES`; the
 * last card of the lantern row is its pod, opaque, for the material `pods`. The clear pixels keep the
 * colour of the leaves, or the mipmaps would darken every edge.
 * @returns {Picture}
 */
export function paintLeaves() {
  const rows = [
    [0, 1, 2, 3].map((i) => corkscrewCard(301 + i * 11)),
    [...[0, 1, 2].map((i) => lanternCard(401 + i * 11)), pod()],
    [0, 1, 2, 3].map((i) => knotCard(501 + i * 11)),
    [0, 1, 2, 3].map((i) => firCard(601 + i * 11)),
  ];
  return compose(
    2048,
    2048,
    rows.flatMap((cards, row) => cards.map((card, i) => /** @type {[Picture, number, number]} */ ([card, i * 512, row * 512]))),
  );
}

// ——— ground and folk ———

/**
 * `ground`, 1024 × 1024, tiling, about 6 m a tile: a calm floor that lies under the grass, the flowers and
 * the trees without competing with them — broad, low strokes of umber-ochre earth, moss worked into it in
 * the same values, and fallen leaves, few and large, in drifts.
 * @returns {Picture}
 */
export function paintGround() {
  const c = new StampCanvas(1024, 1024, '#6e5034', 255, WRAP);
  const rng = new Rng(701);
  /** Value noise in cells that repeat with the tile. */
  const cells = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ n, /** @type {number} */ seed) =>
    valueNoise((x / 1024) * n, (y / 1024) * n, seed, n, n);
  const at = () => ({x: rng.range(0, 1024), y: rng.range(0, 1024), angle: rng.range(0, Math.PI * 2)});
  // the earth: few tones, large strokes, the value barely moving over the tile
  for (let i = 0; i < 420; i++) {
    const place = at();
    const tone = 0.46 + 0.08 * (cells(place.x, place.y, 3, 74) - 0.5) + rng.range(-0.04, 0.04);
    const stamps = rng.next() < 0.5 ? SWEEP : DRY;
    dab(c, rng, stamps, {...place, length: rng.range(260, 420), stretch: 1.5, ramp: EARTH, tone, contrast: 0.3});
  }
  // the moss, in the values of the earth, so it changes the colour of the floor and not its brightness;
  // the patches are small and many, so none of them stands out where the tile repeats
  for (let i = 0; i < 360; i++) {
    const place = at();
    if (cells(place.x, place.y, 8, 71) < 0.5 + rng.range(0, 0.25)) continue;
    const look = {ramp: MOSS, tone: rng.range(0.4, 0.56), stretch: 1.4, contrast: 0.4, opacity: 0.45};
    dab(c, rng, DRY, {...place, length: rng.range(140, 260), ...look});
  }
  for (let i = 0; i < 36; i++) {
    const {x, y, angle} = at();
    const length = rng.range(30, 70);
    c.stroke({
      from: [x, y],
      to: [x + Math.cos(angle) * length, y + Math.sin(angle) * length],
      bend: rng.range(-0.15, 0.15),
      width: rng.range(1.6, 2.4),
      ramp: EARTH,
      tone: () => 0.26,
      bristle: 0.15,
      seed: rng.int(1, 1e6),
    });
  }
  // the fallen leaves: long, leaf-shaped dabs in muted colours, a few everywhere and more in many small
  // drifts that the wind turned one way, overlapping there
  const fallen = [FALLEN_OCHRE, FALLEN_ROSE, FALLEN_ORANGE, FALLEN_ROSE];
  for (let i = 0; i < 900; i++) {
    const {x, y} = at();
    const drift = cells(x, y, 7, 73);
    if (rng.next() > 0.1 + 0.55 * Math.min(1, Math.max(0, (drift - 0.45) / 0.3))) continue;
    const angle = drift * 9 + rng.pick([-0.5, 0, 0.5, Math.PI]) + rng.range(-0.15, 0.15);
    const round = rng.next() < 0.5;
    const look = {ramp: rng.pick(fallen), tone: rng.range(0.26, 0.56), contrast: 0.45};
    dab(c, rng, round ? DAB : DRY, {x, y, angle, length: rng.range(34, 54), stretch: round ? 1.9 : 1.5, ...look});
  }
  return c.finish();
}

/**
 * `folk-skin`, 512 × 512, tiling: the deep blue paint of the folk, for their model in Blender.
 * @returns {Picture}
 */
export function paintFolkSkin() {
  const c = new StampCanvas(512, 512, '#1b295f', 255, WRAP);
  const rng = new Rng(801);
  const at = () => ({x: rng.range(0, 512), y: rng.range(0, 512), angle: rng.range(0, Math.PI * 2)});
  for (let i = 0; i < 260; i++)
    dab(c, rng, DAB, {...at(), length: rng.range(50, 90), ramp: FOLK, tone: rng.range(0.28, 0.5), contrast: 0.4});
  for (let i = 0; i < 140; i++)
    dab(c, rng, DRY, {...at(), length: rng.range(50, 100), ramp: FOLK, tone: rng.range(0.4, 0.6), contrast: 0.5, opacity: 0.55});
  return c.finish();
}
