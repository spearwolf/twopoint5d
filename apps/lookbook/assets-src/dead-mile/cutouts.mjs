// The painted cut-outs of dead-mile: scrub, clouds, rocks on the horizon, dust, and the field display. Every picture under
// raw/ holds several things on a clear ground, in rows; this file finds them, names them and packs them.
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {raw} from './paint.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {{x: number, y: number, w: number, h: number}} Box */

/** @param {import('sharp').Sharp} picture */
async function toImg(picture) {
  const {data, info} = await picture.ensureAlpha().raw().toBuffer({resolveWithObject: true});
  return new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/**
 * The runs of `flags` that are set, two of them joined where the gap between is shorter than `gap`.
 * @param {boolean[]} flags
 * @param {number} gap
 */
function runs(flags, gap) {
  /** @type {[number, number][]} */
  const found = [];
  flags.forEach((set, i) => {
    if (!set) return;
    const last = found.at(-1);
    if (last && i - last[1] <= gap) last[1] = i + 1;
    else found.push([i, i + 1]);
  });
  return found.filter(([a, b]) => b - a > 12);
}

/**
 * The things of a picture, row by row and from left to right.
 * @param {Img} img
 * @param {number} gap the clear pixels between two of a row
 */
function thingsIn(img, gap) {
  /** @param {number} x @param {number} y */
  const solid = (x, y) => (img.data[(y * img.width + x) * 4 + 3] ?? 0) > 40;
  const rows = runs(
    Array.from({length: img.height}, (_, y) => {
      let count = 0;
      for (let x = 0; x < img.width; x++) if (solid(x, y)) count++;
      return count > 3;
    }),
    4,
  );
  /** @type {Box[]} */
  const boxes = [];
  for (const [top, bottom] of rows) {
    const columns = runs(
      Array.from({length: img.width}, (_, x) => {
        for (let y = top; y < bottom; y++) if (solid(x, y)) return true;
        return false;
      }),
      gap,
    );
    for (const [left, right] of columns) boxes.push({x: left, y: top, w: right - left, h: bottom - top});
  }
  return boxes;
}

/**
 * Carries the colours of the paint into the clear ground around it, so that no dark rim shows where a texture is filtered.
 * @param {Img} img
 */
function spread({data, width, height}) {
  let open = Array.from({length: width * height}, (_, i) => i).filter((i) => (data[i * 4 + 3] ?? 0) < 8);
  const filled = new Uint8Array(width * height).fill(1);
  for (const i of open) filled[i] = 0;
  for (let pass = 0; pass < 12 && open.length > 0; pass++) {
    /** @type {[number, number, number, number][]} */
    const found = [];
    open = open.filter((i) => {
      const x = i % width;
      const near = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width].filter((j) => filled[j] === 1);
      if (near.length === 0) return true;
      const mean = [0, 1, 2].map((c) => near.reduce((sum, j) => sum + (data[j * 4 + c] ?? 0), 0) / near.length);
      found.push([i, mean[0] ?? 0, mean[1] ?? 0, mean[2] ?? 0]);
      return false;
    });
    for (const [i, r, g, b] of found) {
      data.set([r, g, b, 0], i * 4);
      filled[i] = 1;
    }
  }
}

/**
 * @param {string} name
 * @param {string[]} names of the things, row by row
 * @param {{gap: number, scale?: number}} opts
 */
async function cutOut(name, names, {gap, scale = 1}) {
  const img = await toImg(sharp(raw(name)));
  const boxes = thingsIn(img, gap);
  check(boxes.length === names.length, `${name} holds ${names.length} things, not ${boxes.length}`);
  return Promise.all(
    boxes.map(async (box, i) => {
      const cut = await toImg(
        sharp(raw(name))
          .extract({left: box.x, top: box.y, width: box.w, height: box.h})
          .resize({width: Math.round(box.w * scale)}),
      );
      const bounds = cut.opaqueBounds() ?? {x: 0, y: 0, w: cut.width, h: cut.height};
      const tight = new Img(bounds.w, bounds.h);
      tight.blit(cut, 0, 0, {mode: 'copy', sx: bounds.x, sy: bounds.y, w: bounds.w, h: bounds.h});
      spread(tight);
      return {name: names[i] ?? '', img: tight};
    }),
  );
}

/**
 * @param {Output} out
 * @param {string} name
 * @param {{name: string, img: Img}[]} things
 * @param {number} width
 */
async function write(out, name, things, width) {
  const {sheet, frames} = pack(things, {padding: 6, width, powerOfTwo: false});
  const image = `${name}.webp`;
  const bytes = await sharp(Buffer.from(sheet.data.buffer), {raw: {width: sheet.width, height: sheet.height, channels: 4}})
    .webp({quality: 84, alphaQuality: 92, exact: true})
    .toBuffer();
  out.bytes(image, bytes);
  out.json(`${name}.json`, texturePackerHash(frames, {image, width: sheet.width, height: sheet.height}));
}

/** @param {Output} out */
export async function generateCutouts(out) {
  const scrub = [
    'bush-1',
    'bush-2',
    'bush-3',
    'bush-4',
    'tuft-1',
    'tuft-2',
    'tumbleweed',
    'tree',
    'cactus',
    'rocks-1',
    'rocks-2',
    'post',
  ];
  await write(out, 'scrub', await cutOut('scrub', scrub, {gap: 14, scale: 0.8}), 2048);
  const clouds = ['dark-1', 'pale-1', 'dark-2', 'dark-3', 'pale-2', 'dark-4', 'dark-5', 'pale-3'];
  const mesas = ['mesa', 'buttes', 'needle', 'table', 'steps', 'arch'];
  await write(
    out,
    'horizon',
    [...(await cutOut('clouds', clouds, {gap: 40})), ...(await cutOut('mesas', mesas, {gap: 20}))],
    2048,
  );
  const dust = Array.from({length: 8}, (_, i) => `dust-${i + 1}`);
  await write(out, 'dust', await cutOut('dust', dust, {gap: 26, scale: 0.55}), 1024);
  await generateDevice(out);
}

/** The field display: its screen, painted in magenta, becomes a hole. @param {Output} out */
async function generateDevice(out) {
  const img = await toImg(sharp(raw('device')).trim({threshold: 4}).resize({width: 900}));
  const {data, width, height} = img;
  const hole = {left: width, top: height, right: 0, bottom: 0};
  for (let i = 0; i < width * height; i++) {
    const [r = 0, g = 0, b = 0] = data.subarray(i * 4, i * 4 + 3);
    if (Math.min(r, b) - g < 90) continue;
    data[i * 4 + 3] = 0;
    const [x, y] = [i % width, Math.floor(i / width)];
    hole.left = Math.min(hole.left, x);
    hole.right = Math.max(hole.right, x);
    hole.top = Math.min(hole.top, y);
    hole.bottom = Math.max(hole.bottom, y);
  }
  const bytes = await sharp(Buffer.from(data.buffer, data.byteOffset, data.length), {raw: {width, height, channels: 4}})
    .webp({quality: 84, alphaQuality: 95})
    .toBuffer();
  out.bytes('device.webp', bytes);
  console.log(`device: ${width} × ${height}, screen ${JSON.stringify(hole)}`);
}
