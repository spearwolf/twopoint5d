// The painted textures of the trees of shieldmaiden-ride, stroke by stroke with the brush of
// palm-grove: clusters of leaves, boughs of needles, berries, and four barks. What is painted is the
// colour of the plant, no sun and no cast shadow. The tones of one card stay close together, so that
// the steps of the cel light, not the paint, draw the volumes of a crown.
import {Rng, valueNoise} from '../lib/image.mjs';
import {Canvas, clamp01, LEAFLET, ramp, sheet} from '../palm-grove/paint.mjs';

/** @typedef {import('../palm-grove/paint.mjs').Point} Point */
/** @typedef {import('../palm-grove/paint.mjs').Curve} Curve */

const CELL = 512;

const OAK = ramp('#2b6b3c', '#3f8640', '#62a640', '#8cc147', '#b6da55', '#e2ef80');
const BIRCH = ramp('#3f8538', '#5fa03c', '#82b944', '#a8d052', '#cbe36c', '#e9f29a');
const GOLD = ramp('#c98f22', '#eab32f', '#f8cf4c', '#ffe88c');
const ROWAN = ramp('#1f6d4e', '#2f8c52', '#4faa53', '#78c45a', '#a8d96c', '#d6ee93');
const SPRUCE = ramp('#145060', '#1b646b', '#277c70', '#3f9a78', '#74bb86', '#b7dfa0');
const PINE = ramp('#1c5c52', '#28775a', '#3f945f', '#66b062', '#97cb6b', '#cbe48c');
const JUNIPER = ramp('#1f5f5c', '#2c7a68', '#469370', '#6cad79', '#9dc98a', '#d3e6a6');
const BERRY = ramp('#8e1424', '#c21f28', '#e8372c', '#ff5c3c', '#ff9470', '#ffd9c0');
const TWIG = ramp('#4a3a38', '#6d5245', '#94735a');

const BIRCH_BARK = ramp('#a9a6b4', '#cbc7cb', '#e4dfda', '#f4f0e6', '#fffdf4');
const BIRCH_MARK = ramp('#1f1c26', '#35303a', '#5c545a');
const PEACH = ramp('#d6a583', '#e9c3a0', '#f6dcc0');
const PINE_BARK = ramp('#7a3a2c', '#a4502f', '#c96c38', '#e38d4c', '#f3b272', '#ffd6a0');
const OAK_BARK = ramp('#46353a', '#6a5450', '#8f7562', '#b19676', '#d0b990', '#eadbb4');
const GREY_BARK = ramp('#635459', '#857377', '#a69390', '#c4b4a8', '#dccfbd', '#efe6d4');

/** The edge of an oak leaf: four rounded lobes on each side, widest past the middle. */
const LOBED = (/** @type {number} */ t) =>
  Math.min(1, 0.25 + t * 1.6) * (1 - t ** 5) ** 0.7 * (0.6 + 0.4 * Math.abs(Math.sin(Math.PI * (0.2 + t * 3.4))) ** 0.7);
/** The leaf of a birch: broad at its foot, drawn out into a point. */
const RHOMB = (/** @type {number} */ t) => (t < 0.32 ? 0.3 + (t / 0.32) * 0.7 : ((1 - t) / 0.68) ** 0.85);
const NEEDLE = (/** @type {number} */ t) => Math.min(1, 0.6 + t * 2) * (1 - t ** 3);

/**
 * One leaf: its blade, one half a little lighter than the other as if folded, and a light rib.
 * @param {Canvas} c
 * @param {Rng} rng
 * @param {object} leaf
 * @param {Point} leaf.at its foot
 * @param {number} leaf.angle in radians
 * @param {number} leaf.length
 * @param {number} leaf.width half its width
 * @param {number[][]} leaf.colours
 * @param {number} leaf.tone
 * @param {Curve} [leaf.shape]
 * @param {boolean} [leaf.rib]
 */
function leaf(c, rng, {at, angle, length, width, colours, tone, shape = LEAFLET, rib = true}) {
  /** @type {Point} */
  const to = [at[0] + Math.cos(angle) * length, at[1] + Math.sin(angle) * length];
  const bend = rng.range(-0.12, 0.12);
  const side = rng.next() < 0.5 ? 1 : -1;
  c.stroke({
    from: at,
    to,
    bend,
    width,
    profile: shape,
    ramp: colours,
    tone: (t, v) => tone + 0.12 * t + (v * side > 0 ? 0.055 : -0.045),
    bristle: 0.07,
    ragged: 0.03,
    seed: rng.int(1, 1e6),
  });
  if (!rib) return;
  c.stroke({
    from: at,
    to: [at[0] + Math.cos(angle) * length * 0.8, at[1] + Math.sin(angle) * length * 0.8],
    bend,
    width: Math.max(0.8, width * 0.09),
    ramp: colours,
    tone: () => tone + 0.12,
    bristle: 0.05,
    seed: rng.int(1, 1e6),
  });
}

const lerp = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;

/** Keeps a leaf of `length` that starts at `at` inside the cell. */
const reachOf = (/** @type {Point} */ at, /** @type {number} */ angle, /** @type {number} */ length, w = CELL, h = CELL) => {
  const edge = 9;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const x = dx > 0 ? (w - edge - at[0]) / dx : dx < 0 ? (edge - at[0]) / dx : Infinity;
  const y = dy > 0 ? (h - edge - at[1]) / dy : dy < 0 ? (edge - at[1]) / dy : Infinity;
  return Math.max(0, Math.min(length, x, y));
};

/**
 * A cluster of leaves, seen from outside the crown: a dark, dense ground of leaves, and on it tufts,
 * each a rosette of its own with lighter leaves on top, so that its edge is made of the tips of leaves
 * and nothing in it looks like the middle of a flower.
 * @param {object} look
 * @param {number} look.seed
 * @param {string} look.ground
 * @param {number[][]} look.colours
 * @param {[number, number]} look.length
 * @param {number} look.slim half the width of a leaf as a share of its length
 * @param {Curve} [look.shape]
 * @param {number} look.leaves how many leaves a tuft has in each of its layers
 * @param {number} [look.gold] the share of leaves that have turned
 * @param {boolean} [look.pinnate] whether a leaf is made of leaflets along a stalk
 * @param {number} [look.light]
 */
function cluster({seed, ground, colours, length, slim, shape, leaves, gold = 0, pinnate = false, light = 0}) {
  const c = new Canvas(CELL, CELL, ground);
  const rng = new Rng(seed);
  const mid = CELL / 2;

  /** @type {(at: Point, angle: number, size: number, tone: number) => void} */
  const place = (at, angle, size, tone) => {
    // the reach of the cluster, a circle with bays in it, and never the edge of the cell
    const tip = Math.hypot(at[0] + Math.cos(angle) * size - mid, at[1] + Math.sin(angle) * size - mid);
    const bay = mid * (0.95 - 0.16 * valueNoise(Math.cos(angle) * 2.2 + 7, Math.sin(angle) * 2.2 + 7, seed));
    const long = Math.min(reachOf(at, angle, size), size - Math.max(0, tip - bay));
    if (long < size * 0.62) return;
    if (pinnate) {
      frond(c, rng, at, angle, long, colours, tone);
      return;
    }
    const turned = rng.next() < gold;
    leaf(c, rng, {
      at,
      angle,
      length: long,
      width: size * slim * rng.range(0.85, 1.12),
      colours: turned ? GOLD : colours,
      tone: turned ? 0.3 + 0.5 * tone : tone,
      shape,
    });
  };

  // the ground: leaves all over the middle, pointing anywhere but in
  const under = leaves * 9;
  for (let i = 0; i < under; i++) {
    const a = i * 2.39996;
    const ring = Math.sqrt((i + 0.5) / under) * mid * 0.5;
    place(
      [mid + Math.cos(a) * ring, mid + Math.sin(a) * ring],
      a + rng.range(-1.2, 1.2),
      rng.range(...length),
      0.1 + light + rng.range(-0.06, 0.06),
    );
  }
  // the tufts, the outer ones first: each tilts out, so it is laid over the ones further out
  /** @type {[number, number][]} ring and angle */
  const spots = [];
  const outer = 7;
  const turn = rng.range(0, 6);
  for (let i = 0; i < outer; i++) spots.push([rng.range(0.5, 0.64), turn + ((i + rng.range(-0.22, 0.22)) / outer) * Math.PI * 2]);
  for (let i = 0; i < 4; i++) spots.push([rng.range(0.2, 0.36), turn + 1 + ((i + rng.range(-0.25, 0.25)) / 4) * Math.PI * 2]);
  for (const [n, [ring, a]] of spots.entries()) {
    const x = mid + Math.cos(a) * ring * mid;
    const y = mid + Math.sin(a) * ring * mid;
    const mood = rng.range(-0.05, 0.06) + (n >= outer ? 0.05 : 0);
    for (let layer = 0; layer < 3; layer++) {
      const count = Math.round(leaves * [1, 0.8, 0.45][layer]);
      const start = rng.range(0, 6);
      for (let i = 0; i < count; i++) {
        const own = start + (i / count) * Math.PI * 2 + rng.range(-0.55, 0.55);
        // a leaf that would point to the middle of the card turns away from it
        const inward = Math.cos(own - a) < -0.35 && ring > 0.45;
        const angle = inward ? a + rng.range(-1.7, 1.7) : own;
        const size = rng.range(...length) * [1, 0.86, 0.68][layer];
        const off = size * [0.3, 0.14, 0.02][layer];
        place(
          [x + Math.cos(angle) * off, y + Math.sin(angle) * off],
          angle,
          size,
          0.25 + light + 0.14 * layer + mood + rng.range(-0.06, 0.06),
        );
      }
    }
  }
  return c.finish();
}

/**
 * The leaf of a rowan: leaflets in pairs along a stalk, one at its end.
 * @param {Canvas} c
 * @param {Rng} rng
 * @param {Point} at
 * @param {number} angle
 * @param {number} length
 * @param {number[][]} colours
 * @param {number} tone
 */
function frond(c, rng, at, angle, length, colours, tone) {
  const pairs = 5;
  const small = length * 0.36;
  /** @type {(s: number) => Point} */
  const along = (s) => [at[0] + Math.cos(angle) * length * s, at[1] + Math.sin(angle) * length * s];
  for (let k = 0; k < pairs; k++) {
    const s = 0.1 + (k / pairs) * 0.68;
    for (const side of [-1, 1]) {
      const p = along(s);
      const a = angle + side * rng.range(0.85, 1.05);
      const long = reachOf(p, a, small * (0.8 + 0.4 * Math.sin(Math.PI * (0.2 + s * 0.8))));
      leaf(c, rng, {
        at: p,
        angle: a,
        length: long,
        width: small * 0.19,
        colours,
        tone: tone + rng.range(-0.04, 0.05),
        rib: false,
      });
    }
  }
  leaf(c, rng, {at: along(0.72), angle, length: length * 0.28, width: small * 0.19, colours, tone: tone + 0.06, rib: false});
  c.stroke({from: at, to: along(0.8), width: 1.3, ramp: colours, tone: () => tone + 0.22, seed: rng.int(1, 1e6)});
}

/**
 * Twigs of a birch that hang from the top of the card, as strands side by side or, with `fan`, spread
 * out from the middle of its top edge: loose, each leaf to be seen on its own at the ends.
 * @param {number} seed
 * @param {number} strands
 * @param {{fan?: boolean, gold?: number}} [opts]
 */
function weeping(seed, strands, {fan = false, gold = 0.035} = {}) {
  const c = new Canvas(CELL, CELL, '#93c94c');
  const rng = new Rng(seed);
  const mid = CELL / 2;
  for (const layer of [0, 1]) {
    for (let i = 0; i < strands; i++) {
      const u = ((i + rng.range(0.25, 0.75)) / strands) * 2 - 1;
      const x0 = mid + u * mid * (fan ? 0.16 : 0.66);
      const x1 = mid + u * mid * (fan ? 0.88 : 0.84) + rng.range(-12, 12);
      const bottom =
        CELL * (fan ? 0.93 - 0.5 * u ** 2 - rng.range(0, 0.14) : 0.97 - 0.3 * u * u - rng.range(0, 0.26)) - (1 - layer) * 22;
      // the twigs of a fan leave it sideways and turn down
      const bend = fan ? u * 0.2 : rng.range(-0.06, 0.06);
      const [dx, dy] = [x1 - x0, bottom - 28];
      /** @type {(t: number) => Point} */
      const along = (t) => [x0 + dx * t - dy * bend * -2 * t * (1 - t), 20 + dy * t + dx * bend * -2 * t * (1 - t)];
      c.stroke({from: [x0, 6], to: [x1, 20 + dy], bend: -bend, width: 1.7, ramp: TWIG, tone: () => 0.4, seed: rng.int(1, 1e6)});
      const long = Math.hypot(dx, dy);
      const count = Math.round(long / 15);
      for (let k = 0; k <= count; k++) {
        const t = Math.min(1, (k + rng.range(0, 0.6)) / count);
        const at = along(t);
        const next = along(Math.min(1, t + 0.05));
        const down = t < 0.95 ? Math.atan2(next[1] - at[1], next[0] - at[0]) : Math.PI / 2;
        const side = k % 2 ? 1 : -1;
        const angle = down * 0.55 + (Math.PI / 2) * 0.45 - side * rng.range(0.5, 1.15) * (k === count ? 0.1 : 1);
        const size = rng.range(42, 58) * (1 - 0.18 * t);
        const reach = reachOf(at, angle, size);
        if (reach < size * 0.7) continue;
        const turned = rng.next() < gold;
        leaf(c, rng, {
          at,
          angle,
          length: reach,
          width: size * 0.31,
          colours: turned ? GOLD : BIRCH,
          tone: turned ? 0.5 : 0.16 + 0.26 * layer + 0.1 * t + rng.range(-0.1, 0.1),
          shape: RHOMB,
        });
      }
    }
  }
  return c.finish();
}

/**
 * A bough of a spruce, 2 : 1, its foot on the left, its tip on the right: side twigs in pairs, each
 * clad in short needles, dark along the wood and lighter towards every tip.
 * @param {number} seed
 */
function bough(seed) {
  const [w, h] = [CELL * 2, CELL];
  const c = new Canvas(w, h, '#286f5c');
  const rng = new Rng(seed);
  const mid = h / 2;

  /** @type {(from: Point, to: Point, bend: number, tone: number, size: number) => void} */
  const twig = (from, to, bend, tone, size) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const length = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    // the body of the twig, a broad stroke, so that needles never leave a gap along the wood
    c.stroke({
      from,
      to,
      bend,
      width: size * 0.5,
      profile: (t) => Math.min(1, 0.2 + t * 4) * (0.75 + 0.3 * Math.sin(Math.PI * t) - 0.6 * t ** 4),
      ramp: SPRUCE,
      tone: (t) => tone - 0.08 + 0.16 * t,
      bristle: 0.12,
      ragged: 0.1,
      seed: rng.int(1, 1e6),
    });
    const count = Math.round(length / 3.1);
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      const side = k % 2 ? 1 : -1;
      const x = from[0] + dx * t - dy * bend * 2 * t * (1 - t);
      const y = from[1] + dy * t + dx * bend * 2 * t * (1 - t);
      const a = angle + side * rng.range(0.4, 0.75) * (1 - 0.5 * t ** 3);
      const long = reachOf([x, y], a, size * rng.range(0.8, 1.15) * (1 - 0.3 * t), w, h);
      if (long < 4) continue;
      c.stroke({
        from: [x, y],
        to: [x + Math.cos(a) * long, y + Math.sin(a) * long],
        width: 4,
        profile: NEEDLE,
        ramp: SPRUCE,
        tone: (s) => tone + 0.13 * s + 0.4 * t ** 3 + rng.range(-0.01, 0.01),
        bristle: 0.06,
        seed: rng.int(1, 1e6),
      });
    }
  };

  // no rib and no pairs, as on a fern: fingers that overlap like shingles, laid from the shade up to the
  // light, all of them pointing out, inside the outline of a long, blunt leaf
  const half = (/** @type {number} */ x) => (mid - 26) * Math.min(1, 0.3 + x * 1.5) * Math.min(1, ((1 - x) / 0.42) ** 0.6);
  for (const layer of [0, 1, 2]) {
    const count = [58, 46, 26][layer];
    for (let i = 0; i < count; i++) {
      // scattered evenly over the bough, the ones on top closer to its middle
      const s = 0.01 + 0.8 * ((0.5 + i * 0.7549 + layer * 0.3) % 1);
      const y = (((0.5 + i * 0.5698 + layer * 0.2) % 1) * 2 - 1) * [0.8, 0.68, 0.45][layer];
      const x = w * s;
      const open = half(s + 0.12);
      const angle = y * lerp(1.0, 0.75, s) + rng.range(-0.12, 0.12);
      const length = rng.range(120, 185) * (1 - 0.25 * s);
      const from = /** @type {Point} */ ([x, mid + y * open * 0.75]);
      const tipY = from[1] + Math.sin(angle) * length;
      const over = Math.max(0, Math.abs(tipY - mid) - half(Math.min(0.99, (x + length * 0.8) / w)));
      const long = Math.max(60, Math.min(length - over, w - 34 - x));
      twig(
        from,
        [from[0] + Math.cos(angle) * long, from[1] + Math.sin(angle) * long],
        Math.sign(y) * rng.range(-0.02, 0.1),
        0.1 + 0.15 * layer + rng.range(-0.05, 0.05),
        rng.range(33, 41),
      );
    }
  }
  twig([4, mid], [w * 0.2, mid], 0, 0.2, 30);
  return c.finish();
}

/**
 * Tufts of long needles, each a burst from the end of its twig.
 * @param {object} look
 * @param {number} look.seed
 * @param {string} look.ground
 * @param {number[][]} look.colours
 * @param {number} look.tufts
 * @param {number} look.length
 * @param {number} look.needles
 * @param {number} look.spread half the angle a burst opens to
 * @param {boolean} [look.upright] all tufts point up the card
 */
function tufts({seed, ground, colours, tufts: count, length, needles, spread, upright = false}) {
  const c = new Canvas(CELL, CELL, ground);
  const rng = new Rng(seed);
  const mid = CELL / 2;
  for (const layer of [0, 1, 2]) {
    const n = Math.round(count * [1.2, 1, 0.55][layer]);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + layer;
      const ring = Math.sqrt((i + 0.4) / n) * [0.72, 0.66, 0.5][layer];
      let x = mid + Math.cos(a) * mid * ring;
      let y = mid + Math.sin(a) * mid * ring;
      if (upright) {
        // inside a flame: broad below, drawn out into a point above
        const s = ((i + 0.5) / n) * 0.8;
        y = CELL * (0.17 + s) + length * 0.25;
        x =
          mid +
          (((i * 0.618 + layer * 0.3) % 1) * 2 - 1) *
            mid *
            0.74 *
            [1, 0.85, 0.6][layer] *
            Math.sin(Math.PI * Math.min(0.62, s * 0.78 + 0.02));
      }
      const out = upright ? -Math.PI / 2 + ((x - mid) / CELL) * 1.7 + rng.range(-0.18, 0.18) : a + rng.range(-0.6, 0.6);
      const tone = 0.1 + 0.18 * layer + rng.range(-0.06, 0.06);
      // the back of the burst, short and dark, all around; then its needles, the ones ahead the longest
      for (let k = 0; k < needles * 1.5; k++) {
        const back = k < needles * 0.7;
        const open = (((k * 0.618) % 1) * 2 - 1) * (back ? Math.PI : spread);
        const angle = out + open + rng.range(-0.08, 0.08);
        const share = back ? 0.62 : 1 - 0.22 * Math.abs(open);
        const long = reachOf([x, y], angle, length * rng.range(0.8, 1.12) * share);
        if (long < 4) continue;
        c.stroke({
          from: [x, y],
          to: [x + Math.cos(angle) * long, y + Math.sin(angle) * long],
          bend: rng.range(-0.08, 0.08),
          width: back ? 5 : 3.7,
          profile: NEEDLE,
          ramp: colours,
          tone: (t) => tone + (back ? -0.03 : 0.06 + 0.22 * t) + rng.range(-0.01, 0.01),
          bristle: 0.07,
          seed: rng.int(1, 1e6),
        });
      }
    }
  }
  return c.finish();
}

/** A bunch of rowan berries: fruit that hangs from the top of the card on its stalks. */
function berries(/** @type {number} */ seed) {
  const c = new Canvas(CELL, CELL, '#d92c2a');
  const rng = new Rng(seed);
  const mid = CELL / 2;
  /** @type {{x: number, y: number, z: number}[]} */
  const fruits = [];
  const count = 56;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt((i + 0.5) / count);
    // a flat dome, its lower edge hanging in bays
    const reach = 0.86 + 0.2 * valueNoise(Math.cos(a) * 2.4 + 9, Math.sin(a) * 2.4 + 9, seed);
    const x = mid + Math.cos(a) * r * 198 * reach + rng.range(-9, 9);
    const y = CELL * 0.58 + Math.sin(a) * r * 142 * reach + rng.range(-9, 9);
    fruits.push({x, y, z: 1 - r + rng.range(0, 0.7)});
    if (i % 5 === 4)
      c.stroke({
        from: [mid, 8],
        to: [x, y],
        bend: (x - mid) * -0.0006,
        width: 4,
        ramp: ROWAN,
        tone: () => 0.45,
        seed: rng.int(1, 1e6),
      });
  }
  fruits.sort((p, q) => p.z - q.z);
  for (const {x, y, z} of fruits) {
    const r = rng.range(24, 30);
    const tone = 0.16 + 0.24 * clamp01(z);
    c.stroke({
      from: [x - r, y],
      to: [x + r, y],
      width: r,
      profile: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
      ramp: BERRY,
      tone: (t, v) => tone + 0.2 - 0.34 * Math.max(0, Math.hypot(2 * t - 1, v) - 0.45),
      bristle: 0.05,
      ragged: 0,
      seed: rng.int(1, 1e6),
    });
    c.stroke({
      from: [x - 9, y - 11],
      to: [x + 2, y - 13],
      width: 4.5,
      profile: (t) => Math.sin(Math.PI * t),
      ramp: BERRY,
      tone: () => 0.86,
      bristle: 0.04,
      seed: rng.int(1, 1e6),
    });
    c.stroke({
      from: [x - 2, y + r * 0.62],
      to: [x + 3, y + r * 0.62],
      width: 2.5,
      ramp: BERRY,
      tone: () => 0,
      bristle: 0.02,
      seed: rng.int(1, 1e6),
    });
  }
  return c.finish();
}

/**
 * `leaves.webp`, 2048 × 2048, cells of 512: birch (two fans of twigs, two cards of strands); spruce (two boughs,
 * 1024 × 512); oak (two clusters), rowan (two clusters); pine (two cards of tufts), juniper, berries.
 * The clear pixels keep the colour of the leaves (`exact`), or the mipmaps would darken every edge.
 */
export function paintLeaves() {
  const oak = {ground: '#4f8f3a', colours: OAK, slim: 0.34, shape: LOBED};
  const rowan = {ground: '#469848', colours: ROWAN, slim: 0.2, pinnate: true};
  const pine = {ground: '#3c8453', colours: PINE, length: 92, needles: 34, spread: 1.7};
  const cells = [
    [weeping(3, 7, {fan: true, gold: 0.02}), 0, 0],
    [weeping(8, 7, {fan: true, gold: 0.2}), 1, 0],
    [weeping(12, 7), 2, 0],
    [weeping(19, 6), 3, 0],
    [bough(23), 0, 1],
    [bough(29), 2, 1],
    [cluster({...oak, seed: 31, length: [84, 106], leaves: 8}), 0, 2],
    [cluster({...oak, seed: 37, length: [80, 102], leaves: 8}), 1, 2],
    [cluster({...rowan, seed: 41, length: [104, 128], leaves: 7}), 2, 2],
    [cluster({...rowan, seed: 43, length: [100, 122], leaves: 7}), 3, 2],
    [tufts({...pine, seed: 47, tufts: 13}), 0, 3],
    [tufts({...pine, seed: 53, tufts: 12}), 1, 3],
    [
      tufts({seed: 59, ground: '#47897a', colours: JUNIPER, tufts: 27, length: 92, needles: 24, spread: 0.6, upright: true}),
      2,
      3,
    ],
    [berries(61), 3, 3],
  ];
  return sheet(
    CELL * 4,
    CELL * 4,
    /** @type {[ReturnType<Canvas['finish']>, number, number][]} */ (cells).map(([part, x, y]) => [part, x * CELL, y * CELL]),
  )
    .webp({quality: 80, alphaQuality: 80, effort: 6, smartSubsample: true, exact: true})
    .toBuffer();
}

const [STRIP, RISE] = [512, 1024];

/** A bark that closes left to right and top to bottom, laid over with long strokes along the trunk. */
function bark(
  /** @type {number} */ seed,
  /** @type {string} */ ground,
  /** @type {number[][]} */ colours,
  /** @type {number} */ light,
) {
  const c = new Canvas(STRIP, RISE, ground, 255, {x: true, y: true});
  const rng = new Rng(seed);
  for (let i = 0; i < 260; i++) {
    const [x, y] = [rng.range(0, STRIP), rng.range(0, RISE)];
    const tone = light + rng.range(-0.13, 0.13);
    c.stroke({
      from: [x, y],
      to: [x + rng.range(-16, 16), y - rng.range(110, 260)],
      width: rng.range(10, 24),
      profile: (t) => Math.sin(Math.PI * (0.08 + 0.84 * t)) ** 0.5,
      ramp: colours,
      tone: () => tone,
      bristle: 0.14,
      ragged: 0.3,
      seed: rng.int(1, 1e6),
    });
  }
  return {c, rng};
}

/** Birch: white, with fine dark dashes around the trunk, a few black scars and peach where it peels. */
function birchBark() {
  const {c, rng} = bark(71, '#efeae0', BIRCH_BARK, 0.66);
  const lens = (/** @type {number} */ t) => Math.sin(Math.PI * t) ** 0.7;
  for (let i = 0; i < 16; i++) {
    const [x, y] = [rng.range(0, STRIP), rng.range(0, RISE)];
    const long = rng.range(60, 150);
    c.stroke({
      from: [x, y],
      to: [x + long, y + rng.range(-6, 6)],
      width: rng.range(8, 18),
      profile: lens,
      ramp: PEACH,
      tone: (_t, v) => 0.55 - 0.3 * v,
      bristle: 0.2,
      ragged: 0.3,
      dry: 0.2,
      opacity: 0.75,
      seed: rng.int(1, 1e6),
    });
  }
  for (let i = 0; i < 120; i++) {
    const [x, y] = [rng.range(0, STRIP), rng.range(0, RISE)];
    const long = rng.range(16, 92);
    c.stroke({
      from: [x, y],
      to: [x + long, y + rng.range(-4, 4)],
      width: rng.range(1.6, 4.4),
      profile: lens,
      ramp: BIRCH_MARK,
      tone: () => rng.range(0.3, 0.8),
      bristle: 0.2,
      ragged: 0.2,
      seed: rng.int(1, 1e6),
    });
  }
  // the scars where branches were: a dark lens with two brows drooping from it
  for (let i = 0; i < 11; i++) {
    const x = ((i * 0.618) % 1) * STRIP;
    const y = ((i + rng.range(0.1, 0.9)) / 11) * RISE;
    const size = rng.range(30, 66);
    for (const side of [-1, 1]) {
      c.stroke({
        from: [x, y - size * 0.18],
        to: [x + side * size * 1.35, y + size * 0.55],
        bend: side * 0.14,
        width: size * 0.17,
        profile: (t) => (1 - t) ** 0.6,
        ramp: BIRCH_MARK,
        tone: (t) => 0.1 + 0.4 * t,
        bristle: 0.22,
        ragged: 0.35,
        dry: 0.15,
        seed: rng.int(1, 1e6),
      });
    }
    c.stroke({
      from: [x - size * 0.62, y],
      to: [x + size * 0.62, y + 3],
      width: size * 0.34,
      profile: lens,
      ramp: BIRCH_MARK,
      tone: () => 0.12,
      bristle: 0.25,
      ragged: 0.2,
      seed: rng.int(1, 1e6),
    });
  }
  return c.finish();
}

/** Pine: papery plates of orange, their lower edges in shade, their upper ones lit by a dry brush. */
function pineBark() {
  const {c, rng} = bark(73, '#8e4630', PINE_BARK, 0.16);
  const rows = 15;
  const across = 7;
  for (const layer of [0, 1]) {
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < across; i++) {
        if (layer && rng.next() < 0.45) continue;
        const x = ((i + ((r * 0.37 + layer * 0.5) % 1) + rng.range(-0.25, 0.25)) / across) * STRIP;
        const y = ((r + layer * 0.5 + rng.range(-0.35, 0.35)) / rows) * RISE;
        const [w, h] = [rng.range(20, 42), rng.range(74, 150)];
        const tone = 0.42 + 0.1 * layer + rng.range(-0.13, 0.13);
        const [p, q] = [rng.range(0, 9), rng.range(0, 9)];
        const plate = (/** @type {number} */ t) =>
          Math.min(1, 5 * t + 0.1, 5 * (1 - t) + 0.1) * (0.72 + 0.4 * valueNoise(t * 4 + p, q, 5));
        // the edge of the plate below it in the shade of the furrow, then the plate, then its dry light
        c.stroke({
          from: [x + 3, y + h / 2 + 6],
          to: [x + 3, y - h / 2 + 4],
          width: w * 1.08,
          profile: plate,
          ramp: PINE_BARK,
          tone: () => 0.06,
          bristle: 0.08,
          ragged: 0.1,
          seed: rng.int(1, 1e6),
        });
        c.stroke({
          from: [x, y + h / 2],
          to: [x + rng.range(-8, 8), y - h / 2],
          width: w,
          profile: plate,
          ramp: PINE_BARK,
          tone: (t, v) => tone + 0.1 * t - 0.08 * v,
          bristle: 0.16,
          ragged: 0.12,
          seed: rng.int(1, 1e6),
        });
        c.stroke({
          from: [x - w * 0.45, y + h * 0.3],
          to: [x - w * 0.45, y - h * 0.4],
          width: 5,
          profile: LEAFLET,
          ramp: PINE_BARK,
          tone: () => tone + 0.26,
          bristle: 0.2,
          dry: 0.4,
          seed: rng.int(1, 1e6),
        });
      }
    }
  }
  return c.finish();
}

/** Oak: long ridges that part and meet again over dark furrows. */
function oakBark() {
  const {c, rng} = bark(79, '#4a3b40', OAK_BARK, 0.1);
  const ridges = 8;
  for (const layer of [0, 1]) {
    for (let i = 0; i < ridges; i++) {
      // a way that closes over the height of the strip
      const way = (/** @type {number} */ y) => {
        const a = (y / RISE) * Math.PI * 2;
        return (
          ((i + 0.5 * layer + 0.5) / ridges) * STRIP + 15 * Math.sin(a * 2 + i * 2.1 + layer) + 9 * Math.sin(a * 3 + i * 4.7)
        );
      };
      for (let y = rng.range(0, 90); y < RISE + 60; y += rng.range(66, 118)) {
        const long = rng.range(150, 260);
        const tone = 0.32 + 0.12 * layer + rng.range(-0.1, 0.12);
        const width = rng.range(13, 25);
        const bend = rng.range(-0.05, 0.05);
        /** @type {[Point, Point]} */
        const [from, to] = [
          [way(y) + rng.range(-5, 5), y],
          [way(y - long) + rng.range(-5, 5), y - long],
        ];
        const body = (/** @type {number} */ t) => Math.min(1, 2.6 * t + 0.08, 2.6 * (1 - t) + 0.08);
        c.stroke({
          from: [from[0] + 5, from[1] + 4],
          to: [to[0] + 5, to[1] + 4],
          bend,
          width: width * 1.12,
          profile: body,
          ramp: OAK_BARK,
          tone: () => 0.05,
          bristle: 0.1,
          ragged: 0.1,
          seed: rng.int(1, 1e6),
        });
        c.stroke({
          from,
          to,
          bend,
          width,
          profile: body,
          ramp: OAK_BARK,
          tone: (t, v) => tone + 0.06 * t - 0.14 * v,
          bristle: 0.2,
          ragged: 0.12,
          seed: rng.int(1, 1e6),
        });
        c.stroke({
          from: [from[0] - width * 0.45, from[1] - long * 0.2],
          to: [to[0] - width * 0.45, to[1] + long * 0.2],
          bend,
          width: 4,
          profile: LEAFLET,
          ramp: OAK_BARK,
          tone: () => tone + 0.26,
          bristle: 0.2,
          dry: 0.4,
          seed: rng.int(1, 1e6),
        });
      }
    }
  }
  return c.finish();
}

/** Spruce, rowan and juniper, each under a tint of its own: small scales and fine pores on grey. */
function greyBark() {
  const {c, rng} = bark(83, '#8a7a7a', GREY_BARK, 0.42);
  for (let i = 0; i < 230; i++) {
    const [x, y] = [rng.range(0, STRIP), rng.range(0, RISE)];
    const [w, h] = [rng.range(8, 18), rng.range(60, 130)];
    const tone = 0.42 + rng.range(-0.13, 0.15);
    c.stroke({
      from: [x, y + h / 2],
      to: [x + rng.range(-5, 5), y - h / 2],
      width: w,
      profile: (t) => Math.sin(Math.PI * (0.12 + 0.8 * t)) ** 0.6,
      ramp: GREY_BARK,
      tone: (t) => tone - 0.06 + 0.12 * t,
      bristle: 0.16,
      ragged: 0.2,
      seed: rng.int(1, 1e6),
    });
  }
  for (let i = 0; i < 60; i++) {
    const [x, y] = [rng.range(0, STRIP), rng.range(0, RISE)];
    c.stroke({
      from: [x, y],
      to: [x + rng.range(18, 50), y],
      width: rng.range(2, 4),
      profile: LEAFLET,
      ramp: GREY_BARK,
      tone: () => 0.06,
      bristle: 0.1,
      seed: rng.int(1, 1e6),
    });
  }
  return c.finish();
}

/** `bark.webp`, 2048 × 1024: four strips 512 wide — birch, pine, oak, grey —, each closed both ways. */
export function paintBark() {
  return sheet(STRIP * 4, RISE, [
    [birchBark(), 0, 0],
    [pineBark(), STRIP, 0],
    [oakBark(), STRIP * 2, 0],
    [greyBark(), STRIP * 3, 0],
  ])
    .removeAlpha()
    .webp({quality: 80, effort: 6, smartSubsample: true})
    .toBuffer();
}
