// rooftop-duel: two fighters on a roof in a storm — their sheets, the roofs and what stands on them, the cloth,
// the weeds and masts that bend, the shapes of the blows and the sky. README.md documents every file;
// raw/source.json says where the paintings come from.
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {pack} from '../lib/pack.mjs';
import {readRaw, splitDrawings} from './cutouts.mjs';
import {buildFigures, toWebp} from './figures.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/** The drawings of a painted sheet, in reading order; `undefined` leaves one out. */
const PROPS = ['tank', 'hut', 'vent', 'chimneys', 'fan', 'billboard', 'dish', 'pipes'];
const CLOTH = ['banner-red', 'sheet', 'top', 'trousers', 'hoodie', 'banner-petrol', 'towel', undefined, 'shirt', 'tarp'];
const PLANTS = ['weed-0', 'weed-1', 'weed-2', 'weed-3', 'weed-4', 'mast-0', 'mast-1', 'mast-2', undefined, 'mast-3'];
const FX = ['star', 'spark', 'swoosh', 'streak', 'puff', 'splash', 'blot', 'paper-0', 'paper-1', 'paper-2', 'steam-0', 'steam-1'];
const BOLTS = ['bolt-0', 'bolt-1', 'bolt-2', 'bolt-3'];

/** @param {Output} out */
export async function generate(out) {
  await buildFigures(out);
  await atlas(out, 'props', [{sheet: 'props', names: PROPS, columns: 4, scale: 1}], 2048);
  await atlas(
    out,
    'soft',
    [
      {sheet: 'cloth', names: CLOTH, columns: 5, scale: 0.8},
      {sheet: 'plants', names: PLANTS, columns: 5, scale: 0.8},
    ],
    2048,
  );
  await atlas(out, 'fx', [{sheet: 'fx', names: FX, columns: 4, scale: 0.85}], 2048);
  await atlas(out, 'bolts', [{sheet: 'bolts', names: BOLTS, columns: 4, scale: 0.8}], 2048);

  const banner = splitDrawings(await readRaw('cloth'), {count: CLOTH.length, columns: 5})[0];
  const [scarf, coat, flap] = splitDrawings(await readRaw('wear'), {count: 3, columns: 1}).sort((a, b) => b.width - a.width);
  for (const [name, img, width] of /** @type {[string, Img, number][]} */ ([
    ['scarf', scarf, 1400],
    ['coat', coat, 700],
    ['flap', flap, 420],
    ['banner', banner, 240],
  ])) {
    const box = img.opaqueBounds() ?? {x: 0, y: 0, w: img.width, h: img.height};
    out.bytes(`${name}.webp`, await toWebp(await resize(img.crop(box.x, box.y, box.w, box.h), width), 88));
  }

  out.bytes('gust.webp', await toWebp(await resize(wrapAround(levelCrest(await readRaw('gust'))), 2048), 84));
  out.bytes('sky.webp', await toWebp(await resize(await readRaw('sky'), 2560), 84));
  out.bytes('skyline-far.webp', await toWebp(await resize(await readRaw('skyline-far'), 2560), 84));
  out.bytes('skyline-near.webp', await toWebp(await resize(await readRaw('skyline-near'), 2560), 84));
  out.bytes('floor.webp', await toWebp(await resize(await readRaw('floor'), 1024), 84));
  out.bytes('facade.webp', await toWebp(await resize(await readRaw('facade'), 1024), 84));
  // the painter put the wet floor on top of the slab: the front starts at the lip below it
  const parapet = await readRaw('parapet');
  const lip = Math.round(parapet.height * 0.155);
  out.bytes(
    'parapet.webp',
    await toWebp(await resize(wrapAround(parapet.crop(0, lip, parapet.width, parapet.height - lip)), 2048), 84),
  );
}

/**
 * @param {Output} out
 * @param {string} name
 * @param {{sheet: string, names: (string | undefined)[], columns: number, scale: number}[]} sources
 * @param {number} width
 */
async function atlas(out, name, sources, width) {
  const inputs = [];
  for (const {sheet, names, columns, scale} of sources) {
    const drawings = splitDrawings(await readRaw(sheet), {count: names.length, columns});
    for (const [i, frame] of names.entries()) {
      const drawing = drawings[i];
      if (frame === undefined || drawing === undefined) continue;
      const box = drawing.opaqueBounds() ?? {x: 0, y: 0, w: drawing.width, h: drawing.height};
      inputs.push({name: frame, img: await resize(drawing.crop(box.x, box.y, box.w, box.h), Math.round(box.w * scale))});
    }
  }
  const {sheet, frames} = pack(inputs, {padding: 8, width});
  out.bytes(`${name}.webp`, await toWebp(sheet, 86));
  out.json(`${name}.json`, texturePackerHash(frames, {image: `${name}.webp`, width: sheet.width, height: sheet.height}));
}

/** @param {Img} img @param {number} width */
async function resize(img, width) {
  if (width === img.width) return img;
  const {data, info} = await sharp(img.data, {raw: {width: img.width, height: img.height, channels: 4}})
    .resize({width, kernel: 'lanczos3'})
    .raw()
    .toBuffer({resolveWithObject: true});
  return new Img(info.width, info.height, new Uint8Array(data));
}

/**
 * The storm front falls off from left to right as it was painted. Here every column is moved up or down until
 * the crest runs level, and the strip is cut to what is left.
 * @param {Img} img
 */
function levelCrest(img) {
  const {width, height} = img;
  const tops = Array.from({length: width}, (_, x) => {
    let y = 0;
    while (y < height && img.alpha(x, y) < 150) y++;
    return y;
  });
  // a wide mean keeps the single crests and takes the slope
  const reach = Math.round(width * 0.09);
  const level = tops.map((_, x) => {
    let sum = 0;
    let count = 0;
    for (let i = Math.max(0, x - reach); i <= Math.min(width - 1, x + reach); i += 4) {
      sum += tops[i] ?? 0;
      count++;
    }
    return sum / count;
  });
  const above = Math.round(height * 0.12);
  const out = new Img(width, Math.round(height * 0.42));
  for (let x = 0; x < width; x++) {
    const from = Math.round(level[x] ?? 0) - above;
    for (let y = 0; y < out.height; y++) out.set(x, y, img.get(x, from + y));
  }
  return out;
}

/**
 * Makes a strip run on into itself: its last tenth fades into what lies before its first pixel.
 * @param {Img} img
 */
function wrapAround(img) {
  const lap = Math.round(img.width / 10);
  const width = img.width - lap;
  const out = new Img(width, img.height);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < width; x++) {
      const a = img.get(x, y);
      if (x >= lap) {
        out.set(x, y, a);
        continue;
      }
      const b = img.get(x + width, y);
      const t = x / lap;
      const alpha = a[3] * t + b[3] * (1 - t);
      const mixed = [0, 1, 2].map((k) =>
        alpha > 0 ? Math.round(((a[k] ?? 0) * a[3] * t + (b[k] ?? 0) * b[3] * (1 - t)) / alpha) : 0,
      );
      out.set(x, y, [mixed[0] ?? 0, mixed[1] ?? 0, mixed[2] ?? 0, Math.round(alpha)]);
    }
  }
  return out;
}
