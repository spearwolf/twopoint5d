// The painted textures of the shieldmaiden that are drawn by code: her cape with its border of knotwork and the tree of
// the nine worlds, the round shield, the swatches of bow, quiver and helmet, and the strands of her hair. All of it is
// flat paint, the light is the page's. Vectors, rasterized by sharp.
import sharp from 'sharp';
import {Rng} from '../lib/image.mjs';

/** @typedef {[number, number]} Point */

export const INK = '#1c2348';
const GOLD = '#efb944';
const GOLD_LIGHT = '#ffe08a';
const GOLD_DARK = '#b87722';

const f = (/** @type {number} */ x) => x.toFixed(1);
const line = (/** @type {Point[]} */ pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');
const stroke = (/** @type {string} */ d, /** @type {string} */ colour, /** @type {number} */ width, cap = 'butt') =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${f(width)}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;

/** Points of a Catmull-Rom curve through `pts`. @param {Point[]} pts @param {number} [steps] @returns {Point[]} */
function curve(pts, steps = 14) {
  /** @type {Point[]} */
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const at = (/** @type {0 | 1} */ a) =>
        0.5 *
        (2 * p[1][a] +
          (p[2][a] - p[0][a]) * t +
          (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * t * t +
          (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * t ** 3);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A band along `pts`, as wide as `width` says at each share of its length. @param {Point[]} pts @param {(t: number) => number} width */
function band(pts, width) {
  /** @type {Point[]} */
  const left = [];
  /** @type {Point[]} */
  const right = [];
  pts.forEach(([x, y], i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = width(i / (pts.length - 1)) / 2;
    left.push([x - ((b[1] - a[1]) / l) * w, y + ((b[0] - a[0]) / l) * w]);
    right.push([x + ((b[1] - a[1]) / l) * w, y - ((b[0] - a[0]) / l) * w]);
  });
  return `${line([...left, ...right.reverse()])}Z`;
}

/** A band with its dark edge, so that what is drawn later lies above it. @param {Point[]} pts @param {(t: number) => number} width @param {string} [colour] @param {number} [edge] @param {string} [ink] */
function limb(pts, width, colour = GOLD, edge = 6, ink = INK) {
  const d = band(pts, width);
  return `<path d="${d}" fill="${ink}" stroke="${ink}" stroke-width="${edge * 2}" stroke-linejoin="round"/><path d="${d}" fill="${colour}"/>`;
}

/**
 * A plait of three strands along a closed or open path: each strand swings across it, a third of a turn behind the
 * last, and passes over and under the others.
 * @param {(s: number) => {at: Point, normal: Point}} path a place by its share of the length
 * @param {object} o @param {number} o.turns @param {number} o.swing @param {number} o.width @param {string} [o.colour] @param {string} [o.ink] @param {number} [o.edge]
 */
function plait(path, {turns, swing, width, colour = GOLD, ink = INK, edge = 4}) {
  const n = Math.round(turns * 24);
  /** @type {{z: number, pts: Point[]}[]} */
  const pieces = [];
  for (let k = 0; k < 3; k++) {
    const place = (/** @type {number} */ i) => {
      const a = (i / n) * turns * 2 * Math.PI + (k * 2 * Math.PI) / 3;
      const {at, normal} = path(i / n);
      const o = Math.sin(a) * swing;
      return {z: Math.sin(2 * a), p: /** @type {Point} */ ([at[0] + normal[0] * o, at[1] + normal[1] * o])};
    };
    for (let i = 0; i < n; i++) pieces.push({z: place(i + 0.5).z, pts: [place(i - 0.12).p, place(i + 0.5).p, place(i + 1.12).p]});
  }
  pieces.sort((a, b) => a.z - b.z);
  // every piece lays its dark edge over what is under it, then its colour
  return pieces
    .map(({pts}) => stroke(line(pts), ink, width + 2 * edge) + stroke(line([pts[0], pts[1], pts[2]]), colour, width, 'round'))
    .join('');
}

const straight = (/** @type {Point} */ a, /** @type {Point} */ b) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  /** @type {Point} */
  const normal = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  return (/** @type {number} */ s) => ({at: /** @type {Point} */ ([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]), normal});
};
const circle = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => (/** @type {number} */ s) => {
  const a = s * 2 * Math.PI;
  return {
    at: /** @type {Point} */ ([x + Math.cos(a) * r, y + Math.sin(a) * r]),
    normal: /** @type {Point} */ ([Math.cos(a), Math.sin(a)]),
  };
};

/** The tree of the nine worlds in its ring, 640 wide around 0, 0. @param {string} ink */
function tree(ink) {
  const mirror = (/** @type {string} */ s) => `${s}<g transform="scale(-1 1)">${s}</g>`;
  const leaf = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ a, /** @type {number} */ s) =>
    `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M0 0C10 -16 34 -18 50 0C34 18 10 16 0 0Z" fill="${GOLD_LIGHT}" stroke="${ink}" stroke-width="5"/><path d="M4 0H36" stroke="${GOLD_DARK}" stroke-width="4"/></g>`;
  const taper = (/** @type {number} */ a, /** @type {number} */ b) => (/** @type {number} */ t) => a + (b - a) * t ** 0.8;
  const spiral = (
    /** @type {number} */ x,
    /** @type {number} */ y,
    /** @type {number} */ r,
    /** @type {number} */ from,
    /** @type {number} */ turns,
  ) =>
    Array.from({length: 11}, (_, i) => {
      const t = i / 10;
      const a = from + turns * 2 * Math.PI * t;
      return /** @type {Point} */ ([x + Math.cos(a) * r * (1 - t * 0.82), y + Math.sin(a) * r * (1 - t * 0.82)]);
    });
  const crown = [
    limb(
      curve([[4, 40], [26, -30], [84, -60], [140, -40], ...spiral(150, 6, 46, -Math.PI / 2, 1.1)]),
      taper(30, 9),
      GOLD,
      6,
      ink,
    ),
    limb(
      curve([[2, 0], [24, -80], [74, -126], [128, -132], ...spiral(150, -96, 40, -Math.PI / 2, 1.05)]),
      taper(28, 8),
      GOLD,
      6,
      ink,
    ),
    limb(
      curve([[2, -40], [12, -120], [36, -170], [66, -190], ...spiral(74, -160, 30, -Math.PI / 2, 1)]),
      taper(24, 7),
      GOLD,
      6,
      ink,
    ),
    leaf(60, -62, -70, 0.8),
    leaf(112, -56, -80, 0.8),
    leaf(186, -40, -30, 0.75),
    leaf(60, -118, -110, 0.8),
    leaf(104, -134, -80, 0.8),
    leaf(180, -128, -30, 0.8),
    leaf(22, -150, -120, 0.7),
    leaf(98, -190, -40, 0.75),
    leaf(196, 22, 40, 0.7),
  ].join('');
  const roots = [
    limb(
      curve([[6, 60], [24, 120], [80, 138], [136, 112], [176, 124], ...spiral(168, 156, 32, -Math.PI / 2, 0.95)]),
      taper(30, 8),
      GOLD,
      6,
      ink,
    ),
    limb(
      curve([[4, 80], [10, 140], [44, 176], [92, 176], ...spiral(100, 206, 28, -Math.PI / 2, 0.95)]),
      taper(26, 7),
      GOLD,
      6,
      ink,
    ),
  ].join('');
  // the trunk is a rope of two strands
  const twist = (/** @type {number} */ side) =>
    curve(
      Array.from({length: 13}, (_, i) => /** @type {Point} */ ([Math.sin((i / 12) * Math.PI * 3) * 17 * side, -96 + i * 17])),
      6,
    );
  const trunk = [];
  for (let i = 0; i < 3; i++) {
    const side = i % 2 ? -1 : 1;
    const cut = (/** @type {Point[]} */ p) => p.slice(Math.floor((i * p.length) / 3), Math.ceil(((i + 1) * p.length) / 3) + 1);
    trunk.push(
      limb(cut(twist(-side)), () => 27, GOLD, 6, ink),
      limb(cut(twist(side)), () => 27, GOLD, 6, ink),
    );
  }
  const top =
    limb(
      curve([
        [0, -80],
        [0, -150],
        [0, -214],
      ]),
      taper(26, 5),
      GOLD,
      6,
      ink,
    ) + leaf(0, -196, -90, 0.8);
  return [
    `<circle r="288" fill="none" stroke="${ink}" stroke-width="74"/>`,
    plait(circle(0, 0, 288), {turns: 16, swing: 17, width: 11, ink}),
    `<circle r="320" fill="none" stroke="${GOLD}" stroke-width="8"/><circle r="254" fill="none" stroke="${GOLD}" stroke-width="8"/>`,
    mirror(roots),
    mirror(crown),
    top,
    trunk.join(''),
  ].join('');
}

export const CAPE = {width: 1152, height: 1280};

/** The outside of the cape, 1024 wide, and its lining as a strip beside it. */
export function paintCape() {
  const {height: h} = CAPE;
  const w = 1024;
  const [blue, dark] = ['#2350a8', INK];
  const m = 62;
  const rng = new Rng(7);
  // the weave: a few soft long streaks, a tone apart
  const weave = Array.from({length: 46}, () => {
    const x = rng.range(0, w);
    return `<path d="M${f(x)} 0Q${f(x + rng.range(-30, 30))} ${h / 2} ${f(x + rng.range(-40, 40))} ${h}" stroke="${rng.next() < 0.5 ? '#2a5cba' : '#1f489b'}" stroke-width="${f(rng.range(3, 16))}" fill="none" opacity=".5"/>`;
  }).join('');
  const rail = (/** @type {number} */ o, /** @type {number} */ sw) =>
    stroke(`M${o} ${-20}V${h - o}H${w - o}V${-20}`, GOLD, sw, 'butt');
  const knot = [
    plait(straight([m, 0], [m, h - m - 40]), {turns: 15, swing: 17, width: 11}),
    plait(straight([w - m, 0], [w - m, h - m - 40]), {turns: 15, swing: 17, width: 11}),
    plait(straight([m + 40, h - m], [w - m - 40, h - m]), {turns: 10, swing: 17, width: 11}),
  ].join('');
  const corner = (/** @type {number} */ x) =>
    `<g transform="translate(${x} ${h - m})"><rect x="-41" y="-41" width="82" height="82" fill="${dark}"/><path d="M0 -36L36 0L0 36L-36 0Z" fill="${GOLD}"/><path d="M0 -20L20 0L0 20L-20 0Z" fill="#38b6ff" stroke="${INK}" stroke-width="4"/></g>`;
  return svg(
    CAPE.width,
    h,
    `<rect x="${w}" width="128" height="${h}" fill="#b8434a"/><rect x="${w}" y="${h - 60}" width="128" height="60" fill="${GOLD}"/><rect width="${w}" height="${h}" fill="${blue}"/>${weave}
    <path d="M0 0H${m * 2}V${h - m * 2}H${w - m * 2}V0H${w}V${h}H0Z" fill="${dark}"/>${knot}${corner(m)}${corner(w - m)}${rail(12, 14)}${rail(m * 2 - 10, 9)}
    <g transform="translate(${w / 2} 800) scale(1.04)">${tree(INK)}</g>`,
  );
}

export const GEAR = {width: 2048, height: 1024};

/**
 * Swatches and pictures of the gear. The left upper square of 640 is the shield; the rest are ramps that run along v.
 * The rectangles are repeated in blender_maiden_gear.py (SWATCH).
 */
export function paintGear() {
  const S = 640;
  const c = S / 2;
  const planks = Array.from(
    {length: 7},
    (_, i) => `<path d="M${(i + 1) * 80} 0V${S}" stroke="${INK}" stroke-width="4" opacity=".55"/>`,
  ).join('');
  const wave = (/** @type {number} */ a) =>
    `<g transform="rotate(${a})"><path d="M0 0C60 -70 150 -90 262 -60A270 270 0 0 1 190 190C150 110 90 60 0 0Z" fill="#f4efe4" stroke="${GOLD}" stroke-width="10" stroke-linejoin="round"/></g>`;
  const shield = `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><rect width="${S}" height="${S}" fill="#2b66c4"/><g transform="translate(${c} ${c})">${[0, 90, 180, 270].map(wave).join('')}</g>${planks}
    <g transform="translate(${c} ${c})"><circle r="243" fill="none" stroke="${INK}" stroke-width="64"/>${plait(circle(0, 0, 243), {turns: 18, swing: 15, width: 10})}<circle r="272" fill="none" stroke="${GOLD}" stroke-width="8"/><circle r="213" fill="none" stroke="${GOLD}" stroke-width="8"/>
    <circle r="298" fill="none" stroke="${GOLD}" stroke-width="44"/>${Array.from({length: 16}, (_, i) => `<circle cx="${f(Math.cos((i * Math.PI) / 8) * 297)}" cy="${f(Math.sin((i * Math.PI) / 8) * 297)}" r="10" fill="${GOLD_LIGHT}" stroke="${GOLD_DARK}" stroke-width="4"/>`).join('')}
    <circle r="112" fill="${GOLD}" stroke="${INK}" stroke-width="6"/>${Array.from({length: 8}, (_, i) => `<circle cx="${f(Math.cos((i * Math.PI) / 4) * 98)}" cy="${f(Math.sin((i * Math.PI) / 4) * 98)}" r="7" fill="${GOLD_DARK}"/>`).join('')}</g></svg>`;
  /** @type {[string, string[]][]} ramps, each 48 wide from x = 640 */
  const ramps = [
    ['gold', ['#c98a2a', GOLD, GOLD_LIGHT]],
    ['iron', ['#7f8aa3', '#b9c3d4', '#e6edf6']],
    ['wood', ['#8a4a26', '#b56a35', '#d08a4c']],
    ['leather', ['#3f261f', '#5d392b', '#7a4d38']],
    ['white', ['#c9d3ea', '#eef2fb', '#ffffff']],
    ['blue', ['#1b4aa6', '#2f76d8', '#58a8f5']],
    ['string', ['#e8dcc0', '#fff6de', '#ffffff']],
    ['lining', ['#7e2436', '#a8364a', '#c04a58']],
  ];
  const defs = ramps
    .map(
      ([n, cs]) =>
        `<linearGradient id="${n}" x1="0" y1="1" x2="0" y2="0">${cs.map((col, i) => `<stop offset="${i / 2}" stop-color="${col}"/>`).join('')}</linearGradient>`,
    )
    .join('');
  const bars = ramps.map(([n], i) => `<rect x="${640 + i * 48}" width="48" height="640" fill="url(#${n})"/>`).join('');
  // the feather: a quill, two vanes with cuts, a blue-grey foot
  const feather = `<svg x="0" y="640" width="256" height="384" viewBox="0 0 256 384"><defs><linearGradient id="fe" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#b9c8e6"/><stop offset=".35" stop-color="#eaf0fb"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs><rect width="256" height="384" fill="url(#fe)"/>${Array.from({length: 11}, (_, i) => `<path d="M128 ${350 - i * 32}Q${60} ${325 - i * 32} 0 ${262 - i * 32}M128 ${350 - i * 32}Q196 ${325 - i * 32} 256 ${262 - i * 32}" fill="none" stroke="#b6c4e0" stroke-width="${i % 3 === 0 ? 6 : 3}" opacity=".75"/>`).join('')}<path d="M128 384V20" stroke="#a9b9da" stroke-width="9"/></svg>`;
  // the leather of the quiver with its band of knotwork
  const quiver = `<svg x="256" y="640" width="512" height="384" viewBox="0 0 512 384"><rect width="512" height="384" fill="#6a4030"/><rect width="512" height="70" fill="${INK}"/><rect y="314" width="512" height="70" fill="${INK}"/>${plait(straight([0, 35], [512, 35]), {turns: 8, swing: 14, width: 9})}${plait(straight([0, 349], [512, 349]), {turns: 8, swing: 14, width: 9})}<path d="M0 6H512M0 66H512M0 318H512M0 378H512" stroke="${GOLD}" stroke-width="10"/><path d="M0 192L64 100L128 192L64 284ZM128 192L192 100L256 192L192 284ZM256 192L320 100L384 192L320 284ZM384 192L448 100L512 192L448 284Z" fill="none" stroke="${GOLD}" stroke-width="7"/>${[64, 192, 320, 448].map((x) => `<circle cx="${x}" cy="192" r="17" fill="#38b6ff" stroke="${GOLD}" stroke-width="7"/>`).join('')}</svg>`;
  const gem = `<svg x="768" y="640" width="256" height="384" viewBox="0 0 256 384"><rect width="256" height="384" fill="#2aa5f5"/><path d="M0 0H256L128 190Z" fill="#7fd6ff"/><path d="M0 0L128 190L0 384Z" fill="#3cb4ff"/><path d="M256 0L128 190L256 384Z" fill="#1680dc"/><path d="M0 384L128 190L256 384Z" fill="#0f5fbe"/></svg>`;
  return svg(
    GEAR.width,
    GEAR.height,
    `<defs>${defs}</defs>${shield}${bars}${feather}${quiver}${gem}<svg x="1024" width="1024" height="1024" viewBox="0 0 1024 1024">${skirt()}</svg>`,
  );
}

/** The cloth of the skirt: u once around her from the slit ahead, over the slit behind (512), v from the belt to the hem. */
function skirt() {
  const [blue, y] = ['#1f74b8', 900];
  const hem = `<rect y="${y - 62}" width="1024" height="186" fill="${INK}"/>${plait(straight([0, y], [1024, y]), {turns: 26, swing: 22, width: 13})}<path d="M0 ${y - 54}H1024" stroke="${GOLD}" stroke-width="12"/><path d="M0 ${y + 74}H1024" stroke="${GOLD}" stroke-width="60"/>`;
  const fleur = (/** @type {number} */ x) =>
    `<g transform="translate(${x} ${y - 78})" fill="${GOLD}"><path d="M0 0C-14 -22 -14 -44 0 -70C14 -44 14 -22 0 0Z"/><path d="M-6 0C-34 -8 -42 -26 -34 -44C-20 -36 -8 -22 -6 0ZM6 0C34 -8 42 -26 34 -44C20 -36 8 -22 6 0Z"/></g>`;
  const slit = (/** @type {number} */ x) =>
    `<rect x="${x - 16}" width="32" height="1024" fill="${GOLD}"/><path d="M${x - 26} 0V${y - 54}M${x + 26} 0V${y - 54}" stroke="#124a86" stroke-width="5"/>`;
  return `<rect width="1024" height="1024" fill="${blue}"/>${Array.from({length: 16}, (_, i) => fleur(32 + i * 64)).join('')}${hem}${[0, 512, 1024].map(slit).join('')}`;
}

/** The ornament of the breastplate as grey: 0.5 is bare gold, dark is engraved, light is raised. */
export function paintPlate() {
  const mirror = (/** @type {string} */ m) => `${m}<g transform="scale(-1 1)">${m}</g>`;
  const vine = (/** @type {Point[]} */ pts, /** @type {number} */ a, /** @type {number} */ b) =>
    limb(curve(pts), (t) => a + (b - a) * t, '#f4f4f4', 7, '#101010');
  const half = [
    vine(
      [
        [0, 150],
        [70, 140],
        [128, 90],
        [150, 20],
        [118, -30],
        [72, -24],
        [62, 14],
        [88, 34],
      ],
      22,
      9,
    ),
    vine(
      [
        [0, 170],
        [60, 196],
        [128, 190],
        [176, 140],
        [196, 84],
      ],
      20,
      5,
    ),
    vine(
      [
        [8, -60],
        [54, -90],
        [120, -92],
        [164, -58],
        [170, -16],
      ],
      18,
      5,
    ),
    vine(
      [
        [6, -90],
        [30, -140],
        [76, -156],
        [104, -130],
        [88, -106],
      ],
      16,
      7,
    ),
  ].join('');
  return svg(
    512,
    512,
    `<rect width="512" height="512" fill="#808080"/><g transform="translate(256 262) scale(1.05)">${mirror(half)}${vine(
      [
        [0, 230],
        [0, 120],
        [0, 0],
        [0, -120],
        [0, -200],
      ],
      26,
      8,
    )}<path d="M0 -74L46 0L0 74L-46 0Z" fill="#f4f4f4" stroke="#101010" stroke-width="12"/><path d="M0 -40L25 0L0 40L-25 0Z" fill="#808080" stroke="#101010" stroke-width="7"/></g>`,
  );
}

export const HAIR = {width: 1024, height: 1024};

/**
 * The strands. u runs across a lock, v from its tip (0, below) to its root (1, above). Eight columns, each another lock:
 * darker at the root and along the edges, drawn-in strands, a lighter ridge.
 */
export function paintHair() {
  const {width: w, height: h} = HAIR;
  const rng = new Rng(21);
  const cw = w / 8;
  let body = '';
  for (let k = 0; k < 8; k++) {
    let s = '';
    const strand = (
      /** @type {string} */ colour,
      /** @type {number} */ width,
      /** @type {number} */ opacity,
      /** @type {[number, number]} */ from,
      /** @type {[number, number]} */ to,
    ) => {
      const x = rng.range(4, cw - 4);
      const y0 = rng.range(...from) * h;
      const y1 = rng.range(...to) * h;
      const d = band(
        curve(
          [
            [x, y0],
            [x + rng.range(-5, 5), (y0 + y1) / 2],
            [cw / 2 + (x - cw / 2) * 0.8, y1],
          ],
          8,
        ),
        (t) => Math.sin(Math.PI * Math.min(1, t * 0.96 + 0.02)) * width,
      );
      s += `<path d="${d}" fill="${colour}" opacity="${opacity}"/>`;
    };
    for (let i = 0; i < 9; i++) strand('#ffe9a6', rng.range(4, 12), 0.75, [0.02, 0.4], [0.5, 1]);
    for (let i = 0; i < 9; i++) strand('#dca04a', rng.range(3, 7), 0.75, [0, 0.4], [0.55, 1]);
    for (let i = 0; i < 4; i++) strand('#b87a35', rng.range(2, 3.5), 0.8, [0, 0.3], [0.5, 1]);
    body += `<svg x="${k * cw}" width="${cw}" height="${h}" viewBox="0 0 ${cw} ${h}"><rect width="${cw}" height="${h}" fill="url(#h)"/>${s}<rect width="${cw}" height="${h}" fill="url(#root)"/><rect width="${cw}" height="${h}" fill="url(#side)"/></svg>`;
  }
  return svg(
    w,
    h,
    `<defs><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3a94f"/><stop offset=".3" stop-color="#f4c866"/><stop offset="1" stop-color="#fbd987"/></linearGradient>
    <linearGradient id="root" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a86a2c" stop-opacity=".85"/><stop offset=".22" stop-color="#c98a3c" stop-opacity="0"/></linearGradient>
    <linearGradient id="side"><stop offset="0" stop-color="#b87a35" stop-opacity=".7"/><stop offset=".16" stop-color="#c98a3c" stop-opacity="0"/><stop offset=".84" stop-color="#c98a3c" stop-opacity="0"/><stop offset="1" stop-color="#b87a35" stop-opacity=".7"/></linearGradient></defs>${body}`,
  );
}

export const FACE = 1024;

/**
 * The face as seen straight from ahead. 900 of its units are half a unit of raw/maiden-head.glb, 451, 451 is x = 0, z = -0.05
 * there; blender_maiden_head.py maps it the same way. The two squares at the lower edge are plain skin and its shade.
 */
export function paintFace() {
  const lash = '#3b1c1d';
  const eye = (/** @type {string} */ id, /** @type {string} */ transform, /** @type {number} */ x) => {
    const white = 'M786 374C766 354 722 343 678 343C636 344 598 370 576 420C588 442 624 464 668 467C720 466 762 432 786 374Z';
    // the light comes from the same side in both eyes
    const light = `<ellipse cx="${x - 21}" cy="380" rx="15" ry="19" fill="#fff"/><ellipse cx="${x + 20}" cy="432" rx="8" ry="10" fill="#e4fbff"/><circle cx="${x + 5}" cy="363" r="5" fill="#fff"/>`;
    return `<defs><clipPath id="c${id}"><path d="${white}"/></clipPath></defs><g transform="${transform}"><g transform="translate(0 44) scale(1 .9)"><path d="${white}" fill="#fcf8fa"/>
      <g clip-path="url(#c${id})"><ellipse cx="664" cy="404" rx="57" ry="70" fill="#13235a"/><ellipse cx="664" cy="406" rx="51" ry="64" fill="url(#iris)"/>
      <path d="M613 406A51 61 0 0 1 715 406C700 384 630 384 613 406Z" fill="#132c80" opacity=".5"/>
      <ellipse cx="664" cy="442" rx="33" ry="22" fill="url(#glow)"/><ellipse cx="664" cy="402" rx="19" ry="25" fill="#0b1843"/><path d="M640 428C650 440 678 440 688 428C680 452 648 452 640 428Z" fill="#bdf6ff" opacity=".8"/>
      <path d="M560 430C586 356 632 334 676 331C730 330 780 346 800 370V388C770 370 722 361 676 362C638 363 608 386 588 424Z" fill="#7f86bd" opacity=".55"/></g>
      <path d="M560 432C574 378 620 332 678 328C728 325 768 336 794 351C806 354 822 350 842 336C836 356 824 366 814 370C822 374 832 374 842 372C828 386 806 390 790 379C766 361 722 351 676 351C636 352 600 378 578 424C572 430 566 433 560 432Z" fill="${lash}"/>
      <path d="M776 343C788 334 798 322 802 308C808 326 806 342 798 354ZM748 334C758 326 766 314 768 302C774 318 772 332 764 342Z" fill="${lash}"/>
      <path d="M606 326C638 303 690 296 736 304C764 309 786 319 800 330C772 319 730 311 690 311C654 312 628 318 606 326Z" fill="#bf7a66"/>
      <path d="M632 468C690 476 744 454 782 396C750 442 702 463 632 464Z" fill="#7a3a34" opacity=".9"/>
      <path d="M576 420C578 430 590 440 602 446C596 434 592 426 592 414Z" fill="#f0a59a"/></g>
      <path d="M550 304C572 276 640 252 712 248C776 246 822 252 852 266C808 260 760 260 710 266C650 272 602 288 568 309C558 314 546 312 550 304Z" fill="#a86c2c"/>
      </g><g>${light}</g>`;
  };
  return svg(
    FACE,
    FACE,
    `<defs><linearGradient id="iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17358c"/><stop offset=".42" stop-color="#2a78dc"/><stop offset="1" stop-color="#7fe0ff"/></linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#d8fbff"/><stop offset="1" stop-color="#7fe0ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="blush"><stop offset="0" stop-color="#ff9a8e" stop-opacity=".42"/><stop offset=".5" stop-color="#ffa79a" stop-opacity=".22"/><stop offset="1" stop-color="#ffb0a4" stop-opacity="0"/></radialGradient></defs>
    <rect width="${FACE}" height="${FACE}" fill="${SKIN}"/>
    <g transform="translate(53.8 72.2) scale(1.016)">
      <ellipse cx="205" cy="540" rx="120" ry="74" fill="url(#blush)"/><ellipse cx="697" cy="540" rx="120" ry="74" fill="url(#blush)"/>
      <ellipse cx="451" cy="590" rx="44" ry="34" fill="url(#blush)" opacity=".8"/><ellipse cx="451" cy="880" rx="90" ry="40" fill="url(#blush)" opacity=".5"/>
      <path d="M390 268C378 290 374 312 378 332C392 314 401 294 404 272ZM512 268C524 290 528 312 524 332C510 314 501 294 498 272Z" fill="#f3b8a2" opacity=".45"/>
      ${eye('l', 'translate(902 0) scale(-1 1)', 238)}${eye('r', '', 664)}
      <path d="M434 611C442 617 460 617 468 611C462 621 440 621 434 611Z" fill="#cf8370"/><ellipse cx="446" cy="560" rx="4" ry="10" fill="#fff" opacity=".6"/>
      <path d="M398 706C416 698 438 693 451 698C464 693 486 698 504 706C486 711 468 713 451 712C434 713 416 711 398 706Z" fill="#ec978b"/>
      <path d="M412 713C432 717 470 717 490 713C480 731 466 737 451 737C436 737 422 731 412 713Z" fill="#f4aa9e"/><ellipse cx="451" cy="724" rx="16" ry="4" fill="#ffe6de" opacity=".9"/>
      <path d="M388 705C408 708 430 713 451 711C472 713 494 708 514 705C496 713 474 716 451 715C428 716 406 713 388 705Z" fill="#96433b"/>
    </g><rect y="984" width="40" height="40" fill="${SKIN}"/><rect x="984" y="984" width="40" height="40" fill="#eba58f"/>`,
  );
}

const SKIN = '#ffe4d3';

const svg = (/** @type {number} */ w, /** @type {number} */ h, /** @type {string} */ body) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`))
    .flatten({background: '#000'})
    .png()
    .toBuffer();
