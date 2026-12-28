// drowned-district: the art of the flooded street in three ages. Everything was painted or modelled by Higgsfield
// and lies in `raw/` (`source.json` has the prompts and jobs); this script scales it, closes the ground into tiles,
// cuts the plants off their white paper and shrinks the pictures inside the models. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const RAW = path.join(ASSETS_SRC, 'drowned-district/raw');
const MAX_TOTAL = 12 * 1024 * 1024;
const AGES = ['neon', 'dead', 'solar'];

/** The side of the picture inside each model, and the quality it is stored with. */
const MODELS = {skiff: [2048, 84], pilot: [1024, 84], car: [1024, 80], airship: [1024, 80]};

/** The painted water at the foot of a sky is cut away: the demo has its own. */
const SKYLINE = 0.893;

/** @param {string} name */
const raw = (name) => sharp(path.join(RAW, `${name}.webp`));

/**
 * Closes a picture into a tile: its far edge is blended over its near one, along x and then along y.
 * @param {string} name
 * @param {number} size
 */
async function tile(name, size) {
  const seam = Math.round(size * 0.12);
  const full = size + seam;
  let data = new Uint8Array(await raw(name).removeAlpha().resize(full, full).raw().toBuffer());
  for (let turn = 0; turn < 2; turn++) {
    // cut one side by the seam, and turn the picture, so that the second round closes the other side
    const height = turn === 0 ? full : size;
    const next = new Uint8Array(size * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < size; x++) {
        const share = Math.min(1, x / seam);
        for (let c = 0; c < 3; c++) {
          const here = data[(y * full + x) * 3 + c];
          const beyond = x < seam ? data[(y * full + size + x) * 3 + c] : here;
          next[(x * height + y) * 3 + c] = Math.round(beyond + (here - beyond) * share);
        }
      }
    }
    data = next;
  }
  return sharp(data, {raw: {width: size, height: size, channels: 3}});
}

/**
 * The eight plants without their white paper and the lines between their cells. The paper is what is bright and
 * without a colour of its own; what is left of it in the rim of a leaf is taken out of the colour again.
 */
async function plants() {
  const [width, height] = [2048, 1365];
  const {data} = await raw('plants').removeAlpha().resize(width, height).raw().toBuffer({resolveWithObject: true});
  const out = new Uint8Array(width * height * 4);
  const [cellX, cellY] = [width / 4, height / 2];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3;
      const [r, g, b] = [data[from], data[from + 1], data[from + 2]];
      const least = Math.min(r, g, b);
      let alpha = Math.min(1, Math.max(0, (238 - least) / 90));
      // the printed grid
      const onLine = Math.min(x % cellX, cellX - (x % cellX), y % cellY, cellY - (y % cellY)) < 5;
      if (onLine) alpha = 0;
      const to = (y * width + x) * 4;
      const clean = (/** @type {number} */ v) => Math.max(0, Math.min(255, (v - 255 * (1 - alpha)) / alpha));
      // the thin rim is ink, and so is what lies hidden: the smaller pictures of the GPU mix it into the leaves
      if (alpha < 0.6) out.set([26, 44, 24, alpha * 255], to);
      else out.set([clean(r), clean(g), clean(b), alpha * 255], to);
    }
  }
  return sharp(out, {raw: {width, height, channels: 4}});
}

/**
 * The two sheets of splashes: how many lie in a row, how long a picture is from its foot to its tips in pixels, and the
 * names, each with how far it leans from the upright, in degrees. Black wider than twice `ink` pixels is ground one sees
 * through, what is narrower a line of ink; no tone is darker than `least`.
 */
const SPLASHES = [
  {
    file: 'splash',
    columns: 4,
    long: 320,
    // thin water is light all through: no ink in it, and its greys are lifted
    ink: 0,
    least: 196,
    names: {'sheet-1': 0, 'sheet-2': 0, 'sheet-3': 0, 'sheet-4': 0, 'jet-1': 0, 'jet-2': 0, drops: 27, crown: 0},
  },
  {
    file: 'slime',
    columns: 2,
    long: 190,
    ink: 6,
    least: 0,
    names: {'slime-1': 0, 'slime-2': 0, 'slime-3': 0, 'slime-4': 0},
  },
];
/** Darker than this is ground, or ink. */
const DARK = 38;
/**
 * Finds the ground in a grey picture: the black that is left where a square of `ink` pixels to each side fits into it.
 * @param {Uint8Array} light
 * @param {number} width
 * @param {number} ink
 */
function groundOf(light, width, ink) {
  const height = light.length / width;
  const ground = new Uint8Array(light.length);
  /** @param {(at: number) => boolean} holds @param {number} x @param {number} y */
  const square = (holds, x, y) => {
    for (let dy = -ink; dy <= ink; dy++) {
      for (let dx = -ink; dx <= ink; dx++) {
        const [px, py] = [x + dx, y + dy];
        if (px >= 0 && py >= 0 && px < width && py < height && !holds(py * width + px)) return false;
      }
    }
    return true;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!square((at) => light[at] < DARK, x, y)) continue;
      for (let dy = -ink; dy <= ink; dy++) {
        for (let dx = -ink; dx <= ink; dx++) {
          const [px, py] = [x + dx, y + dy];
          if (px >= 0 && py >= 0 && px < width && py < height) ground[py * width + px] = 1;
        }
      }
    }
  }
  return ground;
}

/**
 * The splashes cut off their black ground and laid on their side: the foot at the left, the tips at the right, as a
 * segment sprite wants its picture. The ink between the lobes stays.
 */
async function splashes() {
  const inputs = [];
  for (const {file, columns, long, ink, least, names} of SPLASHES) {
    const {width = 0, height = 0} = await raw(file).metadata();
    const [w, h] = [Math.floor(width / columns), Math.floor(height / 2)];
    for (const [i, [name, lean]] of Object.entries(names).entries()) {
      const cut = await raw(file)
        .extract({left: (i % columns) * w + 4, top: Math.floor(i / columns) * h + 4, width: w - 8, height: h - 8})
        .png()
        .toBuffer();
      const upright = lean === 0 ? cut : await sharp(cut).rotate(-lean, {background: '#000'}).png().toBuffer();
      const lying = await sharp(upright).rotate(90).png().toBuffer();
      const {data, info} = await sharp(lying)
        .trim({background: '#000', threshold: 60})
        .greyscale()
        .raw()
        .toBuffer({resolveWithObject: true});
      const light = Uint8Array.from({length: info.width * info.height}, (_, at) => data[at * info.channels]);
      const ground = groundOf(light, info.width, ink);
      const cutOut = new Uint8Array(light.length * 4);
      // the rim of a shape mixes with the black behind it: it keeps the tone of the shape and gives way in its alpha
      for (let at = 0; at < light.length; at++) {
        const tone = ground[at] ? Math.max(150, least) : Math.max(least, light[at]);
        cutOut.set([tone, tone, tone, ground[at] ? 0 : 255], at * 4);
      }
      const {data: small, info: size} = await sharp(cutOut, {raw: {width: info.width, height: info.height, channels: 4}})
        .resize({width: name === 'crown' ? 200 : long})
        .raw()
        .toBuffer({resolveWithObject: true});
      const img = new Img(size.width, size.height);
      img.data.set(small);
      inputs.push({name, img});
    }
  }
  return pack(inputs, {padding: 4, width: 1024});
}

/**
 * A `.glb` with its one picture scaled down and stored anew.
 * @param {string} name
 * @param {number} side
 * @param {number} quality
 */
async function lighter(name, side, quality) {
  const file = fs.readFileSync(path.join(RAW, `${name}.glb`));
  const jsonLength = file.readUInt32LE(12);
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
  const bin = file.subarray(28 + jsonLength);
  check(gltf.images.length === 1 && gltf.buffers.length === 1, `${name}.glb has one picture and one buffer`);
  /** @type {Buffer[]} */
  const chunks = [];
  let length = 0;
  for (const [index, view] of gltf.bufferViews.entries()) {
    const start = view.byteOffset ?? 0;
    let bytes = bin.subarray(start, start + view.byteLength);
    if (index === gltf.images[0].bufferView)
      bytes = await sharp(bytes).resize(side, side).jpeg({quality, mozjpeg: true}).toBuffer();
    view.byteOffset = length;
    view.byteLength = bytes.length;
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    bytes.copy(padded);
    chunks.push(padded);
    length += padded.length;
  }
  gltf.images[0].mimeType = 'image/jpeg';
  gltf.buffers[0].byteLength = length;
  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.alloc(Math.ceil(text.length / 4) * 4, ' ');
  text.copy(json);
  const head = Buffer.alloc(20);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + json.length + length, 8);
  head.writeUInt32LE(json.length, 12);
  head.write('JSON', 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(length, 0);
  binHead.write('BIN\0', 4);
  return Buffer.concat([head, json, binHead, ...chunks]);
}

/** @param {Output} out */
export async function generate(out) {
  for (const age of AGES) {
    await raw(`walls-${age}`)
      .resize(2048, 2048)
      .webp({quality: 82})
      .toFile(out.path(`walls-${age}.webp`));
    const {width = 0, height = 0} = await raw(`sky-${age}`).metadata();
    await raw(`sky-${age}`)
      .extract({left: 0, top: 0, width, height: Math.round(height * SKYLINE)})
      .resize(3072, 1180, {fit: 'fill'})
      .webp({quality: 78})
      .toFile(out.path(`sky-${age}.webp`));
  }
  await raw('signs').resize(1536, 1020, {fit: 'fill'}).webp({quality: 88}).toFile(out.path('signs.webp'));
  await raw('diver').resize(1024).webp({quality: 80}).toFile(out.path('diver.webp'));
  await raw('oarfish').resize(1024).webp({quality: 80}).toFile(out.path('oarfish.webp'));
  await raw('sail').resize(1024).webp({quality: 80}).toFile(out.path('sail.webp'));
  await raw('barrel').resize(1024, 512, {fit: 'fill'}).webp({quality: 80}).toFile(out.path('barrel.webp'));
  await (await plants()).webp({quality: 82, alphaQuality: 90}).toFile(out.path('plants.webp'));
  const {sheet, frames} = await splashes();
  await sharp(sheet.data, {raw: {width: sheet.width, height: sheet.height, channels: 4}})
    .webp({quality: 84, alphaQuality: 92})
    .toFile(out.path('splash.webp'));
  out.json('splash.json', texturePackerHash(frames, {image: 'splash.webp', width: sheet.width, height: sheet.height}));
  for (const name of ['bed', 'sand']) await (await tile(name, 1024)).webp({quality: 80}).toFile(out.path(`${name}.webp`));
  for (const [name, [side, quality]] of Object.entries(MODELS)) out.bytes(`${name}.glb`, await lighter(name, side, quality));

  const total = out.files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
  check(total < MAX_TOTAL, `the files stay under ${MAX_TOTAL} bytes, got ${total}`);
}
