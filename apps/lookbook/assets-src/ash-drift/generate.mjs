// ash-drift: the painted ring of the sky, the three grounds, the reeds and the dust, cut, joined and packed out of the pictures
// under raw/, and the models Blender makes of the raw ones: the bike with its rider, the hunters and the barge. The pictures and
// raw models were made once with Higgsfield (raw/source.json); no generator calls it. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {boxOf} from '../gale-wood/paint-world.mjs';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {check, Output} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';

/** @typedef {import('../lib/pack.mjs').PackInput} PackInput */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = path.join(HERE, 'raw');
const CACHE = path.join(HERE, '.render-cache');

/** the ring of the sky: all the way round, and how much of it the city takes, in degrees */
const SKY = {width: 6144, city: 150, seam: 14, rise: 64};
const GROUND = 1024;
/** the frames as they lie in their raw sheet, row by row */
const REEDS = [
  ['reed-wide', 'reed-tall', 'reed-broken'],
  ['reed-cattail', 'reed-plume', 'reed-stalks'],
];
/** where the columns of the reeds end: the wide clump takes more than its third */
const REED_CUTS = [
  [0, 0.43, 0.62, 1],
  [0, 0.335, 0.665, 1],
];
const FX = [
  ['dust-0', 'dust-1', 'dust-2', 'dust-3'],
  ['dust-4', 'dust-5', 'dust-6', 'dust-7'],
  ['clod', 'shard', 'drop', 'spark'],
];
const MODELS = {
  'bike.glb': ['body', 'wheel_front', 'wheel_rear', 'head_lamp', 'tail_lamp'],
  'rider.glb': ['rider', 'Hips', 'Head'],
  'world.glb': [
    'barge',
    'drone',
    'hip_front_left',
    'hip_front_right',
    'hip_rear_left',
    'hip_rear_right',
    'leg_upper',
    'leg_lower',
  ],
};
const POSES = ['air', 'left', 'ride', 'right', 'tuck'];
const BYTES = 2.5 * 1024 * 1024;

/** @param {number} a @param {number} b @param {number} x */
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** @param {import('sharp').Sharp} picture */
async function imageOf(picture) {
  const {data, info} = await picture.ensureAlpha().raw().toBuffer({resolveWithObject: true});
  return new Img(info.width, info.height, new Uint8Array(data.buffer, data.byteOffset, data.length));
}

/**
 * The ring of the horizon, −1° at its lower edge to 63° at its upper one: the city in the middle, the waste around the rest of the
 * way, one faded into the other at both seams, so that the ring closes behind the viewer inside one picture.
 */
async function sky() {
  const {width, city, seam, rise} = SKY;
  const height = Math.round((width * rise) / 360);
  const perDegree = width / 360;
  const cityWidth = Math.round(city * perDegree);
  const wasteWidth = Math.round((360 - city + 2 * seam) * perDegree);
  const read = async (/** @type {string} */ name, /** @type {number} */ wide) => {
    const scaled = await sharp(path.join(RAW, name))
      .resize({width: wide, kernel: 'lanczos3'})
      .toBuffer({resolveWithObject: true});
    const top = scaled.info.height - height;
    // the picture of the city is as high as the ring or a little lower: its plain dark top is drawn out
    const cut = sharp(scaled.data);
    if (top >= 0) return imageOf(cut.extract({left: 0, top, width: wide, height}));
    return imageOf(sharp(await cut.extend({top: -top, extendWith: 'copy'}).toBuffer()));
  };
  const [town, waste] = await Promise.all([read('sky-city.webp', cityWidth), read('sky-waste.webp', wasteWidth)]);
  const ring = new Img(width, height);
  const left = (width - cityWidth) / 2;
  const fade = seam * perDegree;
  for (let x = 0; x < width; x++) {
    const inTown = x - left;
    // how far into the picture of the waste, which starts a seam before the city ends
    const inWaste = (((x - left - cityWidth + fade) % width) + width) % width;
    const share = Math.min(smoothstep(0, fade, inTown), smoothstep(0, fade, cityWidth - inTown));
    for (let y = 0; y < height; y++) {
      const to = (y * width + x) * 4;
      const a = (y * cityWidth + Math.min(cityWidth - 1, Math.max(0, Math.round(inTown)))) * 4;
      const b = (y * wasteWidth + Math.min(wasteWidth - 1, Math.round(inWaste))) * 4;
      for (let c = 0; c < 3; c++) ring.data[to + c] = Math.round(town.data[a + c] * share + waste.data[b + c] * (1 - share));
      ring.data[to + 3] = 255;
    }
  }
  return sharp(ring.data, {raw: {width, height, channels: 4}})
    .removeAlpha()
    .webp({quality: 84})
    .toBuffer();
}

/**
 * A ground without seams: its edges are faded into the opposite ones.
 * @param {string} name
 */
async function ground(name) {
  const overlap = 192;
  const size = GROUND + overlap;
  const img = await imageOf(sharp(path.join(RAW, `${name}.webp`)).resize(size, size, {kernel: 'lanczos3'}));
  const out = new Img(GROUND, GROUND);
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c) => img.data[(y * size + x) * 4 + c];
  for (let y = 0; y < GROUND; y++) {
    const v = smoothstep(0, overlap, y);
    for (let x = 0; x < GROUND; x++) {
      const u = smoothstep(0, overlap, x);
      const to = (y * GROUND + x) * 4;
      for (let c = 0; c < 3; c++) {
        const row = (/** @type {number} */ yy) =>
          x < overlap ? at(x, yy, c) * u + at(x + GROUND, yy, c) * (1 - u) : at(x, yy, c);
        out.data[to + c] = Math.round(y < overlap ? row(y) * v + row(y + GROUND) * (1 - v) : row(y));
      }
      out.data[to + 3] = 255;
    }
  }
  return sharp(out.data, {raw: {width: GROUND, height: GROUND, channels: 4}})
    .removeAlpha()
    .webp({quality: 86})
    .toBuffer();
}

/**
 * The frames of a raw sheet with a clear ground, cut at the cells of its grid and trimmed.
 * @param {string} file
 * @param {string[][]} names
 * @param {number} scale
 * @param {boolean} standing the foot goes into the middle of the lower edge
 * @param {number[][]} [cuts] where the columns of each row begin and end, as shares of the width; even ones by default
 * @returns {Promise<PackInput[]>}
 */
async function frames(file, names, scale, standing, cuts) {
  const source = path.join(RAW, file);
  const {width = 0, height = 0} = await sharp(source).metadata();
  const rows = names.length;
  /** @type {PackInput[]} */
  const out = [];
  for (const [row, line] of names.entries()) {
    for (const [column, name] of line.entries()) {
      const edge = (/** @type {number} */ i) => Math.round((cuts?.[row]?.[i] ?? i / line.length) * width);
      const [left, top] = [edge(column), Math.round((row * height) / rows)];
      const cell = await sharp(source)
        .extract({
          left,
          top,
          width: edge(column + 1) - left,
          height: Math.round(((row + 1) * height) / rows) - top,
        })
        .toBuffer();
      const alone = await imageOf(sharp(cell));
      if (standing) keepLargest(alone);
      const own = sharp(alone.data, {raw: {width: alone.width, height: alone.height, channels: 4}});
      const trimmed = await sharp(await own.png().toBuffer())
        .trim({threshold: 12})
        .toBuffer({resolveWithObject: true});
      const img = await imageOf(sharp(trimmed.data).resize({width: Math.round(trimmed.info.width * scale), kernel: 'lanczos3'}));
      check(img.width > 12 && img.height > 12, `${file}: the frame ${name} is empty`);
      soak(img);
      out.push({name, img: standing ? onFoot(img) : img});
    }
  }
  return out;
}

/**
 * Keeps the largest patch of paint and clears the rest: leaves of the clump beside it that reach into the cell, and specks.
 * @param {Img} img
 */
function keepLargest({width, height, data}) {
  const patch = new Int32Array(width * height);
  /** @type {number[]} */
  const sizes = [0];
  for (let start = 0; start < patch.length; start++) {
    if (patch[start] || data[start * 4 + 3] < 32) continue;
    const id = sizes.push(0) - 1;
    const queue = [start];
    patch[start] = id;
    for (let p = queue.pop(); p !== undefined; p = queue.pop()) {
      sizes[id]++;
      const x = p % width;
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (q < 0 || q >= patch.length || patch[q] || data[q * 4 + 3] < 32) continue;
        patch[q] = id;
        queue.push(q);
      }
    }
  }
  const largest = sizes.indexOf(Math.max(...sizes));
  for (let p = 0; p < patch.length; p++) if (patch[p] !== largest) data.fill(0, p * 4, p * 4 + 4);
}

/**
 * Gives the clear pixels the colour of their nearest neighbour with paint, so that no dark rim is filtered into an edge; the
 * alpha stays as it is.
 * @param {Img} img
 */
function soak({width, height, data}) {
  /** @type {number[]} */
  let rim = [];
  const known = new Uint8Array(width * height);
  for (let p = 0; p < width * height; p++) {
    if (data[p * 4 + 3] < 128) continue;
    known[p] = 1;
    rim.push(p);
  }
  while (rim.length > 0) {
    /** @type {number[]} */
    const next = [];
    for (const p of rim) {
      const x = p % width;
      for (const q of [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width]) {
        if (q < 0 || q >= width * height || known[q]) continue;
        known[q] = 1;
        data.copyWithin(q * 4, p * 4, p * 4 + 3);
        next.push(q);
      }
    }
    rim = next;
  }
}

/** @param {Img} img */
function onFoot(img) {
  let [sum, weight] = [0, 0];
  for (let y = Math.floor(img.height * 0.94); y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      sum += (x + 0.5) * img.alpha(x, y);
      weight += img.alpha(x, y);
    }
  }
  const foot = Math.round(sum / Math.max(1, weight));
  const half = Math.max(foot, img.width - foot) + 2;
  const frame = new Img(2 * half, img.height);
  frame.blit(img, half - foot, 0, {mode: 'copy', sx: 0, sy: 0, w: img.width, h: img.height});
  soak(frame);
  return frame;
}

/** @param {Output} out @param {string} name @param {PackInput[]} inputs @param {number} width */
async function atlas(out, name, inputs, width) {
  const {sheet, frames: packed} = pack(
    inputs.map((input) => ({...input, box: boxOf(input.img)})),
    {padding: 6, width, powerOfTwo: false},
  );
  const bytes = await sharp(sheet.data, {raw: {width: sheet.width, height: sheet.height, channels: 4}})
    .webp({quality: 88, alphaQuality: 95, exact: true})
    .toBuffer();
  out.bytes(`${name}.webp`, bytes);
  out.json(`${name}.json`, texturePackerHash(packed, {image: `${name}.webp`, width: sheet.width, height: sheet.height}));
}

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generate(out, opts = {}) {
  out.bytes('sky.webp', await sky());
  for (const name of ['ash', 'mud', 'snow']) out.bytes(`${name}.webp`, await ground(name));
  await atlas(out, 'reeds', await frames('reeds.webp', REEDS, 1, true, REED_CUTS), 2048);
  await atlas(out, 'fx', await frames('fx.webp', FX, 0.8, false), 2048);

  if (!opts.skipRender || !fs.existsSync(path.join(CACHE, 'world.glb'))) {
    fs.rmSync(CACHE, {recursive: true, force: true});
    fs.mkdirSync(CACHE, {recursive: true});
    for (const script of ['blender_bike.py', 'blender_rider.py', 'blender_world.py']) runBlender(path.join(HERE, script), CACHE);
  }
  for (const [name, nodes] of Object.entries(MODELS)) {
    const glb = fs.readFileSync(path.join(CACHE, name));
    check(glb.length <= BYTES, `${name} has at most ${BYTES} bytes, not ${glb.length}`);
    const gltf = gltfJson(glb, name);
    for (const node of nodes)
      check(
        gltf.nodes.some((n) => n.name === node),
        `${name} has a node named ${node}`,
      );
    if (name === 'rider.glb') {
      const poses = (gltf.animations ?? []).map((clip) => clip.name).sort();
      check(poses.join() === POSES.join(), `the poses of the rider are ${POSES.join(', ')}, not ${poses.join(', ')}`);
    }
    out.bytes(name, glb);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await generate(new Output('ash-drift'), {skipRender: process.argv.includes('--skip-render')});
