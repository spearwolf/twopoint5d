// The painted billboards of the demo shieldmaiden-ride: the clouds around the horizon, cut out of the blue they were
// painted on, and the wildflowers of the prairie, each with its foot in the middle of its frame. Both are painted with
// ComfyUI (raw/billboards.source.json); this file only cuts, scales and packs.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {bleed, boxOf} from '../gale-wood/paint-world.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {import('../lib/pack.mjs').PackInput} PackInput */

const RAW = path.join(ASSETS_SRC, 'shieldmaiden-ride', 'raw');
/** the widest a cloud gets in the atlas */
const CLOUD_WIDTH = 1000;
/** the height of a flower in the atlas */
const FLOWER_HEIGHT = 500;
export const FLOWERS = ['lupine', 'fireweed', 'cotton', 'harebell', 'daisy', 'poppy', 'rye'];

/** @param {number} a @param {number} b @param {number} x */
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** @param {string} file @param {{width?: number, height?: number}} size */
async function read(file, size) {
  const {data, info} = await sharp(file)
    .ensureAlpha()
    .resize({...size, kernel: 'lanczos3'})
    .raw()
    .toBuffer({resolveWithObject: true});
  return new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/**
 * A cloud without its sky. The sky is a deep, even blue and the cloud is white to lavender: the saturation tells them
 * apart, and the blue left in the soft edge is taken out by the colour of the nearest solid part.
 * @param {string} name
 * @returns {Promise<PackInput>}
 */
async function cloud(name) {
  const img = await read(path.join(RAW, 'clouds', `${name}.webp`), {width: CLOUD_WIDTH});
  const {data, width, height} = img;
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
    const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, r, g, b);
    data[i * 4 + 3] = Math.round(255 * smoothstep(0.52, 0.4, saturation));
  }
  // the lower and the side edges of the picture may cut a cloud off: it fades out there
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const side = Math.min(x, width - 1 - x) + 60 * Math.sin(y / 23) * Math.sin(y / 9);
      const rim = Math.min(smoothstep(10, 190, side), smoothstep(0, 24, height - 1 - y));
      const k = (y * width + x) * 4 + 3;
      data[k] = Math.round(data[k] * rim);
    }
  }
  bleed(img);
  return {name, img, box: boxOf(img)};
}

/** @param {string} name @returns {Promise<PackInput>} */
async function flower(name) {
  const raw = await sharp(path.join(RAW, 'flowers', `${name}.webp`))
    .trim({threshold: 6})
    .toBuffer();
  const image = sharp(raw);
  const {data, info} = await image
    .ensureAlpha()
    .resize({height: FLOWER_HEIGHT, kernel: 'lanczos3'})
    .raw()
    .toBuffer({resolveWithObject: true});
  const img = new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
  bleed(img);
  // the foot: the middle of the paint in the lowest tenth
  let sum = 0;
  let weight = 0;
  for (let y = Math.floor(img.height * 0.9); y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      sum += (x + 0.5) * img.alpha(x, y);
      weight += img.alpha(x, y);
    }
  }
  const foot = Math.round(sum / Math.max(1, weight));
  const half = Math.max(foot, img.width - foot) + 2;
  const frame = new Img(2 * half, img.height);
  frame.blit(img, half - foot, 0, {mode: 'copy', sx: 0, sy: 0, w: img.width, h: img.height});
  return {name, img: frame};
}

/** @param {Output} out @param {string} name @param {PackInput[]} inputs @param {number} [width] */
async function write(out, name, inputs, width) {
  const {sheet, frames} = pack(inputs, {padding: 4, width});
  for (const frame of frames) check(frame.w > 8 && frame.h > 8, `${name}: the frame ${frame.name} is empty`);
  const bytes = await sharp(sheet.data, {raw: {width: sheet.width, height: sheet.height, channels: 4}})
    .webp({quality: 90, alphaQuality: 100, exact: true})
    .toBuffer();
  out.bytes(`${name}.webp`, bytes);
  out.json(`${name}.json`, texturePackerHash(frames, {image: `${name}.webp`, width: sheet.width, height: sheet.height}));
}

/** @param {Output} out */
export async function generateBillboards(out) {
  const clouds = await Promise.all(['cloud-1', 'cloud-2', 'cloud-3', 'cloud-4', 'bank-1', 'bank-2', 'bank-3'].map(cloud));
  await write(out, 'clouds', clouds, 2048);
  const names = FLOWERS.flatMap((name) => [1, 2].map((i) => `${name}-${i}`));
  for (const name of names)
    check(fs.existsSync(path.join(RAW, 'flowers', `${name}.webp`)), `raw/flowers/${name}.webp is missing`);
  await write(out, 'flowers', await Promise.all(names.map(flower)));
}
