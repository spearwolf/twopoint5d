// The world around the pier, and what stands on it: strips that repeat — each a photograph and its
// mirror image side by side, so that both ends meet —, and two atlases of cut-out pieces.
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {fbm, Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {decodeImage} from '../lib/png.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const RAW = path.join(ASSETS_SRC, 'boardwalk-brawl/raw/scene');

/** @param {Img} img @param {number} [quality] */
const webp = (img, quality = 88) =>
  sharp(img.data, {raw: {width: img.width, height: img.height, channels: 4}})
    .webp({quality, alphaQuality: 95, exact: true})
    .toBuffer();

/**
 * A photograph, scaled and cut to a size; `share` leaves the right of it out.
 * @param {string} name @param {number} width @param {number} height @param {number} [share]
 */
async function photo(name, width, height, share = 1) {
  const file = path.join(RAW, `${name}.webp`);
  const {width: w = 0, height: h = 0} = await sharp(file).metadata();
  const {data} = await sharp(file)
    .extract({left: 0, top: 0, width: Math.round(w * share), height: h})
    .resize(width, height, {fit: 'cover', kernel: 'lanczos3'})
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});
  return new Img(width, height, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/** A piece, scaled to a height. @param {string} name @param {number} height */
async function piece(name, height) {
  const {width: w, height: h} = await decodeImage(path.join(RAW, `${name}.webp`));
  return photo(name, Math.round((w * height) / h), height);
}

/**
 * The colour of the nearest painted pixel, carried a few pixels into the clear ones around it: a
 * filter that blends then finds no black at the edge of a cut-out.
 * @param {Img} img
 */
export function bleed(img) {
  for (let round = 0; round < 3; round++) {
    const before = img.data.slice();
    const {width, height, data} = img;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (before[i + 3] > 0 || before[i] + before[i + 1] + before[i + 2] > 0) continue;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = (ny * width + nx) * 4;
          if (before[j] + before[j + 1] + before[j + 2] === 0) continue;
          data[i] = before[j];
          data[i + 1] = before[j + 1];
          data[i + 2] = before[j + 2];
          break;
        }
      }
    }
  }
  return img;
}

/** The picture and its mirror image, side by side. @param {Img} img */
function withMirror(img) {
  const both = new Img(img.width * 2, img.height);
  both.paint((x, y) => img.get(x < img.width ? x : both.width - 1 - x, y));
  return both;
}

/** @param {number} t */
const smoothstep = (t) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** The colour of the canvas above the sky: the page clears with it. */
const ZENITH = [42, 35, 80];

async function sky() {
  const img = await photo('sky', 1536, 864);
  img.paint((_x, y, [r, g, b]) => {
    // the top runs into the colour of the canvas, however tall the window is
    const t = 1 - smoothstep(y / 200);
    return [r + (ZENITH[0] - r) * t, g + (ZENITH[1] - g) * t, b + (ZENITH[2] - b) * t, 255];
  });
  return img;
}

/** The line of the horizon in the photograph of the coast, as a share of its height. */
const HORIZON = 0.37;

async function coast() {
  const img = await photo('coast', 1536, 640, 0.9);
  const horizon = img.height * HORIZON;
  img.paint((_x, y, [r, g, b]) => {
    // the sky over the hills belongs to the strip behind; what is left of it is the haze on the water
    const alpha = smoothstep((y - horizon * 0.3) / (horizon * 0.5));
    return [r, g, b, Math.round(255 * alpha)];
  });
  return img;
}

/** The water close to the pier: the lower part of the same sea, with a crest of its own. */
async function waves() {
  const sea = await photo('coast', 1536, 640, 0.9);
  const img = new Img(1024, 384);
  img.paint((x, y) => {
    const crest = 26 + 15 * fbm(x / 64, 3, 9, 3, 16) + 7 * Math.sin((x / 1024) * Math.PI * 8);
    if (y < crest) return undefined;
    const [r, g, b] = sea.get(256 + x, 330 + (y * 300) / 384);
    const foam = Math.max(0, 1 - (y - crest) / 9) * (0.3 + 0.7 * fbm(x / 11, y / 5, 4, 2));
    const light = 0.95 - 0.45 * (y / 384);
    return [
      Math.min(255, r * light + 150 * foam),
      Math.min(255, g * light + 140 * foam),
      Math.min(255, b * light + 150 * foam),
      255,
    ];
  });
  return img;
}

/** A soft disc of light or shade. @param {number} w @param {number} h @param {[number, number, number]} rgb @param {number} power */
function soft(w, h, rgb, power) {
  const img = new Img(w, h);
  img.paint((x, y) => {
    const r = Math.hypot(((x + 0.5) / w) * 2 - 1, ((y + 0.5) / h) * 2 - 1);
    return [...rgb, Math.round(255 * Math.max(0, 1 - r) ** power)];
  });
  return img;
}

/** A line of pennants, hung at both ends. */
function bunting() {
  const img = new Img(760, 130);
  const sag = (/** @type {number} */ x) => 10 + 46 * (1 - ((x / 760) * 2 - 1) ** 2);
  img.paint((x, y) => {
    const rope = sag(x);
    if (Math.abs(y - rope) < 2.2) return [255, 255, 255, 255];
    const along = (x % 54) / 54;
    const depth = (y - rope) / 58;
    if (depth < 0 || depth > 1 || along > 0.9) return undefined;
    return Math.abs(along - 0.45) < 0.45 * (1 - depth) ? [255, 255, 255, 255] : undefined;
  });
  return img;
}

function balloon() {
  const img = new Img(110, 260);
  img.paint((x, y) => {
    const u = (x - 55) / 50;
    const v = (y - 62) / 60;
    const r = Math.hypot(u, v * (v > 0 ? 0.88 : 1));
    if (r < 1) {
      const shine = Math.max(0, 1 - Math.hypot(u + 0.38, v + 0.42) / 0.36);
      const light = 0.62 + 0.38 * Math.sqrt(1 - r * r) + 0.3 * shine;
      const c = Math.min(255, 255 * light);
      return [c, c, c, Math.round(255 * Math.min(1, (1 - r) * 22))];
    }
    const string = 55 + 5 * Math.sin((y - 130) / 22);
    return y > 128 && Math.abs(x - string) < 1.1 ? [200, 200, 200, 200] : undefined;
  });
  return img;
}

/** A lamp against the light: the iron nearly black, the globes lit. */
async function lamp() {
  const img = await piece('lamp', 620);
  img.paint((_x, y, [r, g, b, a]) => (y < 120 && r > 175 && g > 165 ? [r, g, b, a] : [r * 0.2, g * 0.14, b * 0.22, a]));
  return img;
}

/** The monitor, on a pole cut short. */
async function monitor() {
  const whole = await piece('tv', 640);
  const img = new Img(whole.width, 394);
  img.paint((x, y) => whole.get(x, y));
  return img;
}

/** @param {Output} out @param {string} name @param {import('../lib/pack.mjs').PackInput[]} inputs */
async function atlas(out, name, inputs) {
  const {sheet, frames} = pack(inputs, {width: 2048, padding: 4, powerOfTwo: false});
  out.bytes(`${name}.webp`, await webp(bleed(sheet)));
  out.json(`${name}.json`, texturePackerHash(frames, {image: `${name}.webp`, width: sheet.width, height: sheet.height}));
}

/** @param {Output} out */
export async function buildBackdrop(out) {
  out.bytes('sky.webp', await webp(withMirror(await sky()), 82));
  out.bytes('coast.webp', await webp(withMirror(await coast()), 84));
  out.bytes('waves.webp', await webp(withMirror(await waves()), 84));
  out.bytes('coaster.webp', await webp(withMirror(bleed(await photo('coaster', 1024, 350))), 84));

  await atlas(out, 'fair', [
    {name: 'gate', img: await piece('gate', 720)},
    {name: 'carousel', img: await piece('carousel', 640)},
    {name: 'rim', img: await piece('rim', 900)},
    {name: 'gondola', img: await piece('gondola', 130)},
    {name: 'legs', img: await piece('legs', 620)},
    ...(await Promise.all(
      ['booth-a', 'booth-b', 'booth-c', 'booth-d'].map(async (name) => ({name, img: await piece(name, 500)})),
    )),
    {name: 'lamp', img: await lamp()},
    {name: 'bollard', img: await piece('bollard', 560)},
    {name: 'gull-0', img: await piece('gull', 110)},
    {name: 'gull-1', img: await piece('gull2', 110)},
    {name: 'balloon', img: balloon()},
    {name: 'bunting', img: bunting()},
    {name: 'glow', img: soft(192, 192, [255, 255, 255], 2)},
  ]);
  await atlas(out, 'props', [
    {name: 'machine', img: await piece('machine', 560)},
    {name: 'tv', img: await monitor()},
    {name: 'crate', img: await piece('crate', 170)},
    {name: 'barrel', img: await piece('barrel', 200)},
    {name: 'corndog', img: await piece('corndog', 110)},
    {name: 'shadow', img: soft(200, 200, [18, 6, 28], 0.8)},
  ]);

  for (const who of ['boxer', 'officer']) {
    out.bytes(
      `portrait-${who}.webp`,
      await sharp(path.join(ASSETS_SRC, 'boardwalk-brawl/raw', `portrait-${who}.webp`))
        .resize(112, 112)
        .webp({quality: 86})
        .toBuffer(),
    );
  }
}
