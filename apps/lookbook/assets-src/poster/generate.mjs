// poster: the figures and the backdrop the pages of the site are pasted up from — the human, the
// agent, two beasts and the city. ComfyUI painted them once, ink on white (`raw/`, recorded in
// `raw/source.json`); this file cuts them out, dyes them in the colours of the site, puts the paper
// edge of a sticker around them, draws the flames and the shards, and lays the layers of the hero out
// on one canvas, a file per depth. README.md documents the files.
import path from 'node:path';
import sharp from 'sharp';
import {Rng} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {[number, number, number]} RGB */
/** @typedef {[at: number, color: RGB][]} Ramp stops from 0 to 1, ascending */
/** @typedef {{data: Buffer, width: number, height: number}} Raw four channels, 8 bit */

const RAW = path.join(ASSETS_SRC, 'poster/raw');

/** @param {string} color @returns {RGB} */
const rgb = (color) => /** @type {RGB} */ ([1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)));

/** @param {[number, string][]} stops @returns {Ramp} */
const ramp = (stops) => stops.map(([at, color]) => [at, rgb(color)]);

// the same colours as apps/lookbook/src/styles/skin.css
const INK = '#0a0a12';
const PAPER = '#f4f1e8';
const VIOLET = '#2d12a0';

const INK_TO_CYAN = ramp([
  [0, INK],
  [0.07, INK],
  [0.2, VIOLET],
  [0.45, '#12b9ff'],
  [0.75, '#c4f1ff'],
  [1, '#ffffff'],
]);
const INK_TO_VIOLET = ramp([
  [0, INK],
  [0.09, INK],
  [0.3, VIOLET],
  [0.6, '#8f7bff'],
  [1, '#ffffff'],
]);
const ACID = ramp([
  [0, INK],
  [0.5, '#5d8500'],
  [0.86, '#a8e000'],
  [0.95, '#c8ff00'],
  [1, '#d4ff2e'],
]);
const VISOR = ramp([
  [0, INK],
  [0.4, '#a80030'],
  [0.7, '#ff2bd0'],
  [1, '#ff4fd8'],
]);
const MAGENTA = ramp([
  [0, INK],
  [0.3, '#8a0a86'],
  [0.62, '#ff2bd0'],
  [1, '#ffd6f6'],
]);
const CYAN = ramp([
  [0, INK],
  [0.3, '#0a4f9e'],
  [0.62, '#19e3ff'],
  [1, '#e0fbff'],
]);

/** @param {Ramp} stops @param {number} t @returns {RGB} */
function sample(stops, t) {
  let i = 1;
  while (i < stops.length - 1 && t > stops[i][0]) i++;
  const [from, a] = stops[i - 1];
  const [to, b] = stops[i];
  const f = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return /** @type {RGB} */ (a.map((c, k) => Math.round(c + (b[k] - c) * f)));
}

/** @param {number} r @param {number} g @param {number} b @returns {{hue: number, saturation: number, value: number, light: number}} */
function measure(r, g, b) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = ((g - b) / d + 6) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  return {hue: hue * 60, saturation: max === 0 ? 0 : d / max, value: max / 255, light: (0.3 * r + 0.59 * g + 0.11 * b) / 255};
}

/**
 * A figure cut out and dyed. The matte lost the ink that flies free of the body — splashes, thin
 * lines —, so every dark pixel of the painting is opaque as well: on white paper the darkness of ink
 * is its coverage.
 *
 * @param {string} name
 * @param {(color: ReturnType<typeof measure>) => Ramp} rampOf the ramp of a pixel by what it was painted in
 * @returns {Promise<Raw>}
 */
async function figure(name, rampOf) {
  const {data, info} = await sharp(path.join(RAW, `${name}.webp`))
    .removeAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});
  const matte = await sharp(path.join(RAW, `${name}-matte.webp`))
    .extractChannel(0)
    .raw()
    .toBuffer();
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < matte.length; i++) {
    const color = measure(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
    const stops = rampOf(color);
    const gray = stops === INK_TO_CYAN || stops === INK_TO_VIOLET;
    const body = matte[i] / 255;
    const inked = color.light < 0.75 ? 1 - color.light : 0;
    // a hard matte: the soft edge of the network would leave a white haze around the ink
    const alpha = Math.max(Math.min(1, Math.max(0, (body - 0.45) / 0.3)), body > 0.5 ? 1 : inked);
    out.set(sample(stops, gray ? color.light : color.value), i * 4);
    out[i * 4 + 3] = Math.round(alpha * 255);
  }
  return {data: out, width: info.width, height: info.height};
}

/**
 * The pixels no farther than `radius` from one that is more than a third opaque: 255, every other 0.
 *
 * @param {Buffer} alpha @param {number} width @param {number} height @param {number} radius
 */
function grow(alpha, width, height, radius) {
  const out = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] < 85) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        if (y + dy < 0 || y + dy >= height) continue;
        const reach = Math.floor(Math.sqrt(radius * radius - dy * dy));
        const row = (y + dy) * width;
        out.fill(255, row + Math.max(0, x - reach), row + Math.min(width - 1, x + reach) + 1);
      }
    }
  }
  return out;
}

/**
 * `image` with the white edge of a die-cut sticker, `edge` pixels wide, on a canvas that much larger.
 *
 * @param {Raw} image
 * @param {number} edge
 * @returns {Promise<Buffer>} PNG
 */
async function sticker({data, width, height}, edge) {
  const pad = edge + 6;
  const extended = await sharp(data, {raw: {width, height, channels: 4}})
    .extend({top: pad, bottom: pad, left: pad, right: pad, background: {r: 0, g: 0, b: 0, alpha: 0}})
    .png()
    .toBuffer();
  const size = {width: width + 2 * pad, height: height + 2 * pad};
  const alpha = await sharp(extended).extractChannel(3).raw().toBuffer();
  const gray = {raw: {...size, channels: /** @type {const} */ (1)}};
  const mask = await sharp(grow(alpha, size.width, size.height, edge), gray)
    .blur(1.2)
    .extractChannel(0)
    .raw()
    .toBuffer();
  const paper = Buffer.alloc(size.width * size.height * 4);
  const [r, g, b] = rgb(PAPER);
  for (let i = 0; i < mask.length; i++) paper.set([r, g, b, mask[i]], i * 4);
  return sharp(paper, {raw: {...size, channels: 4}})
    .composite([{input: extended}])
    .png()
    .toBuffer();
}

/** @param {Raw} image */
const png = ({data, width, height}) =>
  sharp(data, {raw: {width, height, channels: 4}})
    .png()
    .toBuffer();

// the canvas of the hero, and the box in its middle that every screen shows whole (src/landing/hero.ts)
const HERO = {width: 2600, height: 1300};

/**
 * One layer of the hero: `parts` on the clear canvas of all layers.
 * @param {{input: Buffer, left: number, top: number}[]} parts
 */
async function layer(parts) {
  /** @type {{input: Buffer, left: number, top: number}[]} */
  const placed = [];
  for (const {input, left, top} of parts) {
    // sharp refuses a part that reaches over the canvas: it is cut to it
    const {width = 0, height = 0} = await sharp(input).metadata();
    const x = Math.max(0, -left);
    const y = Math.max(0, -top);
    const cut = {
      left: x,
      top: y,
      width: Math.min(width - x, HERO.width - Math.max(0, left)),
      height: Math.min(height - y, HERO.height - Math.max(0, top)),
    };
    placed.push({input: await sharp(input).extract(cut).png().toBuffer(), left: Math.max(0, left), top: Math.max(0, top)});
  }
  return sharp({create: {...HERO, channels: 4, background: {r: 0, g: 0, b: 0, alpha: 0}}})
    .composite(placed)
    .png()
    .toBuffer();
}

/** The city: its ink alone, in one colour, the paper between the lines clear. @param {string} color */
async function city(color) {
  const width = HERO.width;
  const {data, info} = await sharp(path.join(RAW, 'city.webp'))
    .resize({width, kernel: 'lanczos3'})
    .greyscale()
    .raw()
    .toBuffer({resolveWithObject: true});
  const out = Buffer.alloc(info.width * info.height * 4);
  const [r, g, b] = rgb(color);
  for (let i = 0; i < info.width * info.height; i++) {
    // a steep curve: the enlarged lines get their edge back
    const ink = Math.min(1, Math.max(0, (0.62 - data[i * info.channels] / 255) / 0.24));
    out.set([r, g, b, Math.round(ink * 255)], i * 4);
  }
  return {data: out, width: info.width, height: info.height};
}

/**
 * Flames cut with a knife: spikes along the bottom of the canvas, high at its sides and low in the
 * middle, and splinters that have come off them.
 */
function flames() {
  const {width: w, height: h} = HERO;
  const rng = new Rng(25);
  let d = `M -20 ${h + 20} L -20 ${h - 120}`;
  let off = '';
  for (let x = -20; x < w + 20; ) {
    const side = Math.abs(x - w / 2) / (w / 2);
    const tall = 40 + 520 * side ** 2.2 * rng.range(0.35, 1);
    const step = rng.range(44, 130);
    d += ` L ${x + step * 0.45 + rng.range(-22, 22)} ${h - tall} L ${x + step * 0.72} ${h - tall * rng.range(0.35, 0.6)} L ${x + step} ${h - rng.range(14, 60) - 60 * side}`;
    if (side > 0.45 && rng.next() > 0.7) {
      const y = h - tall - rng.range(40, 190);
      off += `<path d="M ${x} ${y} l ${rng.range(8, 20)} ${rng.range(-90, -50)} l ${rng.range(10, 24)} ${rng.range(60, 110)} Z"/>`;
    }
    x += step;
  }
  d += ` L ${w + 20} ${h + 20} Z`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g fill="#ff8a00" stroke="${INK}" stroke-width="5" stroke-linejoin="miter"><path d="${d}"/>${off}</g></svg>`,
  );
}

/** Splinters of paper and glass in front of everything. */
function shards() {
  const {width: w, height: h} = HERO;
  const rng = new Rng(9);
  const colors = ['#c8ff00', PAPER, '#19e3ff', PAPER, '#ffd400'];
  let out = '';
  for (let i = 0; i < 26; i++) {
    const x = rng.range(120, w - 120);
    const y = rng.range(60, h - 260);
    // clear of the faces in the middle
    if (Math.abs(x - w / 2) < 420 && y > 120 && y < 760) continue;
    const size = rng.range(18, 74);
    out += `<path transform="translate(${x} ${y}) rotate(${rng.range(0, 360)})" d="M 0 ${-size} L ${size * rng.range(0.2, 0.45)} ${size * rng.range(-0.1, 0.3)} L ${size * rng.range(-0.1, 0.1)} ${size} L ${-size * rng.range(0.15, 0.35)} ${size * 0.1} Z" fill="${colors[i % colors.length]}"/>`;
  }
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><g stroke="${INK}" stroke-width="4" stroke-linejoin="miter">${out}</g></svg>`,
  );
}

/** @param {Output} out */
export async function generate(out) {
  const human = await figure('human', ({hue, saturation}) => (saturation > 0.45 && hue > 40 && hue < 75 ? ACID : INK_TO_CYAN));
  const robot = await figure('robot', ({hue, saturation, value}) => {
    if (saturation > 0.5 && value > 0.25 && (hue < 45 || hue > 330)) return ACID;
    if (saturation > 0.5 && value > 0.4 && hue > 90 && hue < 170) return VISOR;
    return INK_TO_VIOLET;
  });
  const isGreen = (/** @type {ReturnType<typeof measure>} */ {hue, saturation, value}) =>
    saturation > 0.16 && value > 0.22 && hue > 50 && hue < 175;
  const beast = await figure('beast', (color) => (isGreen(color) ? MAGENTA : INK_TO_VIOLET));
  const eye = await figure('eye', (color) => (isGreen(color) ? CYAN : INK_TO_VIOLET));

  for (const [name, image] of /** @type {[string, Raw][]} */ ([
    ['human', human],
    ['robot', robot],
    ['beast', beast],
    ['eye', eye],
  ])) {
    await sharp(await sticker(image, 9))
      .trim()
      .resize({height: 1100, withoutEnlargement: true})
      .webp({quality: 86, alphaQuality: 90})
      .toFile(out.path(`${name}.webp`));
  }

  const humanCut = await sharp(await sticker(human, 8))
    .trim()
    .resize({height: 1010})
    .png()
    .toBuffer();
  const robotCut = await sharp(await png(robot))
    .trim()
    .resize({height: 1240})
    .png()
    .toBuffer();
  const backdrop = await city('#8d0030');
  /** @type {[string, Buffer][]} bottom first; the depth behind the plane of the figures stands in the name */
  const layers = [
    ['city@900', await layer([{input: await png(backdrop), left: 0, top: HERO.height - backdrop.height + 40}])],
    ['robot@260', await layer([{input: robotCut, left: 1110, top: 92}])],
    ['human', await layer([{input: humanCut, left: 610, top: 170}])],
    ['flames@-160', await sharp(flames()).png().toBuffer()],
    ['shards@-420', await sharp(shards()).png().toBuffer()],
  ];
  for (const [name, image] of layers)
    await sharp(image)
      .webp({quality: 84, alphaQuality: 88})
      .toFile(out.path(`hero/${name}.webp`));

  // the still: the same layers, flat
  await sharp(layers[0][1])
    .composite(layers.slice(1).map(([, input]) => ({input})))
    .webp({quality: 82, alphaQuality: 88})
    .toFile(out.path('hero-still.webp'));
}
