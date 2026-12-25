// The face of the beast, a sheet of cells that lie on top of one another: the face out of the painting
// without its pupil, the pupil, the lid at two heights, and three mouths that stand in for the painted grin.
//
// A cell is a square of 1000 units, in which the places below are given; the painting has 444 pixels there.
import path from 'node:path';
import sharp from 'sharp';
import {INK} from '../poster/generate.mjs';
import {RAW} from './ink.mjs';

/** The square of the painting a cell shows, in its pixels. */
export const FACE = {left: 667, top: 300, size: 444};
export const CELL = 400;
/** The cells, in the order of the sheet, row by row; `none` is clear: an open lid, the painted grin. */
export const CELLS = ['none', 'face', 'pupil', 'lid-half', 'lid-shut', 'mouth-open', 'mouth-laugh', 'mouth-tongue', 'mouth-ooh'];
export const COLUMNS = 3;

const FLESH = '#ff2bd0';
const SHADE = '#8a0a86';
const TONGUE = '#8f7bff';
const THROAT = '#22063f';
const TOOTH = '#ffffff';

/** @typedef {[number, number]} P */
/** @param {P[]} c @param {number} t @returns {P} a point of a cubic curve */
const cubic = ([a, b, c, d], t) => {
  const s = 1 - t;
  return /** @type {P} */ ([0, 1].map((k) => s ** 3 * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t ** 3 * d[k]));
};
/** @param {P[]} c */
const curve = ([a, b, c, d]) => `M${a} C${b} ${c} ${d}`;

// the corners of the grin as it is painted
/** @type {P} */ const LEFT = [182, 512];
/** @type {P} */ const RIGHT = [832, 428];
const DISC = '<ellipse cx="500" cy="462" rx="357" ry="376"/>';

/**
 * A row of fangs along a curve. Each goes `length` towards the inside of the mouth.
 * @param {P[]} along @param {number} count @param {number} length @param {1 | -1} down @param {number} [shift]
 */
function fangs(along, count, length, down, shift = 0) {
  let d = '';
  for (let i = 0; i < count; i++) {
    const t0 = 0.05 + (0.9 * (i + shift)) / count;
    const t1 = Math.min(0.97, 0.05 + (0.9 * (i + 1 + shift)) / count);
    const [a, b, tip] = [cubic(along, t0), cubic(along, t1), cubic(along, (t0 + t1) / 2)];
    // short in the corners, and no two alike
    const long = length * (0.35 + 0.65 * Math.sin(Math.PI * ((t0 + t1) / 2))) * (0.85 + 0.3 * ((i * 7) % 3) * 0.5);
    d += `M${a} Q${(a[0] * 3 + b[0]) / 4},${a[1] + down * long * 0.75} ${tip[0]},${tip[1] + down * long} Q${(a[0] + b[0] * 3) / 4},${b[1] + down * long * 0.75} ${b} Z`;
  }
  return `<path d="${d}" fill="${TOOTH}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`;
}

/**
 * A mouth between two curves, on flesh that hides the painted one.
 * @param {{upper: P[], lower: P[], top: number, bottom: number, jaw?: string, tongue?: string, out?: string}} mouth
 */
function mouth({upper, lower, top, bottom, jaw = '', tongue = '', out = ''}) {
  const inside = `${curve(upper)} C${lower[2]} ${lower[1]} ${lower[0]} Z`;
  return `
    <defs><clipPath id="disc">${DISC}</clipPath><clipPath id="in"><path d="${inside}"/></clipPath></defs>
    ${jaw && `<path d="${jaw}" fill="${FLESH}" stroke="${INK}" stroke-width="12"/>`}
    <g clip-path="url(#disc)"><path d="M150 500 C260 690 690 730 850 420 L880 900 L120 900 Z" fill="${FLESH}"/></g>
    <path d="${inside}" fill="${THROAT}"/>
    <g clip-path="url(#in)">${tongue}${fangs(lower, 9, bottom, -1, 0.1)}${fangs(upper, 10, top, 1)}</g>
    <path d="${inside}" fill="none" stroke="${INK}" stroke-width="17" stroke-linejoin="round"/>
    <path d="M${LEFT[0] - 26} ${LEFT[1] - 4} Q${LEFT[0]} ${LEFT[1] - 14} ${LEFT[0] + 30} ${LEFT[1] - 4} M${RIGHT[0] - 32} ${RIGHT[1] - 2} Q${RIGHT[0]} ${RIGHT[1] - 14} ${RIGHT[0] + 20} ${RIGHT[1] + 6}" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/>
    ${out}`;
}

/** @type {P[]} */ const LIP = [LEFT, [300, 705], [700, 730], RIGHT];

/**
 * The lid down to `edge`, the height of its rim in the middle of the eye.
 * @param {number} edge @param {number} bend how far the rim hangs @param {string} lashes
 */
const lid = (edge, bend, lashes) => `
  <defs><clipPath id="socket"><ellipse cx="497" cy="420" rx="226" ry="190"/></clipPath></defs>
  <g clip-path="url(#socket)">
    ${lashes && `<path d="M240 200 H760 V640 H240 Z" fill="${INK}"/>`}
    <path d="M240 200 L760 200 L760 ${edge - bend} Q497 ${edge + bend} 240 ${edge - bend} Z" fill="${FLESH}" stroke="${INK}" stroke-width="22"/>
    <path d="M250 ${edge - bend - 42} Q497 ${edge + bend - 48} 750 ${edge - bend - 42}" fill="none" stroke="${SHADE}" stroke-width="13"/>
    <path d="M395 268 Q440 246 500 250" fill="none" stroke="#fff" stroke-width="15" stroke-linecap="round"/>
  </g>
  <ellipse cx="497" cy="420" rx="226" ry="190" fill="none" stroke="${INK}" stroke-width="13"/>
  ${lashes}`;

/** @type {Record<string, string>} */
const DRAWN = {
  none: '',
  // in the middle of its cell, about which it is moved and scaled; in the painting it is 80 units higher
  pupil: `<ellipse cx="500" cy="500" rx="76" ry="79" fill="${INK}"/><circle cx="478" cy="476" r="17" fill="#fff"/><circle cx="526" cy="528" r="8" fill="#fff"/>`,
  'lid-half': lid(392, 26, ''),
  'lid-shut': lid(
    528,
    56,
    `<path d="M330 548 L306 592 M414 584 L400 632 M500 594 L500 646 M586 582 L602 630 M668 546 L694 588" stroke="${INK}" stroke-width="16" stroke-linecap="round"/>`,
  ),
  'mouth-open': mouth({upper: LIP, lower: [LEFT, [240, 895], [740, 950], RIGHT], top: 62, bottom: 54}),
  'mouth-laugh': mouth({
    upper: LIP,
    lower: [LEFT, [190, 1040], [810, 1085], RIGHT],
    top: 82,
    bottom: 66,
    jaw: 'M146 520 C150 1000 850 1060 862 440 L832 428 C700 730 300 705 182 512 Z',
    tongue: `<path d="M330 960 C330 800 480 790 520 830 C580 780 720 800 700 960 Z" fill="${TONGUE}" stroke="${INK}" stroke-width="12"/><path d="M518 836 L512 940" stroke="${INK}" stroke-width="9"/>`,
  }),
  'mouth-tongue': mouth({
    upper: LIP,
    lower: [LEFT, [250, 870], [740, 930], RIGHT],
    top: 58,
    bottom: 0,
    out: `<path d="M470 745 C462 850 440 975 545 978 C655 975 640 840 622 735 C575 760 520 762 470 745 Z" fill="${TONGUE}" stroke="${INK}" stroke-width="14" stroke-linejoin="round"/><path d="M546 775 C548 830 546 860 548 905" fill="none" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M592 880 Q600 920 578 940" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/>`,
  }),
  'mouth-ooh': mouth({upper: LIP, lower: [LEFT, [270, 800], [730, 850], RIGHT], top: 48, bottom: 44}),
};

/** @param {string} shapes */
const svg = (shapes) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${CELL}" height="${CELL}" viewBox="0 0 1000 1000">${shapes}</svg>`,
    ),
  )
    .png()
    .toBuffer();

/** The face as it is painted, dyed by `dye`, its pupil painted out. @param {(rgb: Buffer) => Buffer} dye */
async function painted(dye) {
  const {left, top, size} = FACE;
  const rgb = await sharp(path.join(RAW, 'painting.webp'))
    .extract({left, top, width: size, height: size})
    .removeAlpha()
    .raw()
    .toBuffer();
  return sharp(dye(rgb), {raw: {width: size, height: size, channels: 3}})
    .resize(CELL, CELL, {kernel: 'lanczos3'})
    .composite([
      {input: await svg('<ellipse cx="502" cy="420" rx="92" ry="96" fill="#fff"/>')},
      {input: await svg(DISC), blend: 'dest-in'},
    ])
    .png()
    .toBuffer();
}

/** The sheet. @param {(rgb: Buffer) => Buffer} dye */
export async function paintFace(dye) {
  const cells = [];
  for (const [i, name] of CELLS.entries()) {
    const input = name === 'face' ? await painted(dye) : await svg(DRAWN[name]);
    cells.push({input, left: (i % COLUMNS) * CELL, top: Math.floor(i / COLUMNS) * CELL});
  }
  const rows = Math.ceil(CELLS.length / COLUMNS);
  return sharp({
    create: {width: COLUMNS * CELL, height: rows * CELL, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}},
  }).composite(cells);
}
