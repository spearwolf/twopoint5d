// terrace-glider: the paint of the three lands, the sky, and the models that stand on them. The pictures of `raw/`
// are closed into tiles here; README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {texturePackerHash} from '../lib/formats.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {{width: number, height: number, data: Uint8Array}} Rgb */

const HERE = path.join(ASSETS_SRC, 'terrace-glider');
const RAW = path.join(HERE, 'raw');
const CACHE = path.join(HERE, '.render-cache');

/** The tiles of the ground, `size` pixels a side; `seam` is the share of a side its two ends are faded into each other over. */
const TILES = {rock: 1024, crop: 1024, wall: 1024, facade: 1024, roof: 512};
const SEAM = 0.04;

/**
 * Fades the end of every row into its beginning, so that the picture goes on where it ends.
 * @param {Rgb} picture
 * @param {number} share
 * @returns {Rgb}
 */
function closeRows({width, height, data}, share) {
  const seam = Math.round(width * share);
  const kept = width - seam;
  const out = new Uint8Array(kept * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < kept; x++) {
      const t = Math.min(1, x / seam);
      for (let c = 0; c < 3; c++) {
        const from = (y * width + x) * 3 + c;
        out[(y * kept + x) * 3 + c] = t < 1 ? data[from] * t + data[from + kept * 3] * (1 - t) : data[from];
      }
    }
  }
  return {width: kept, height, data: out};
}

/** @param {Rgb} picture @returns {Rgb} */
function turned({width, height, data}) {
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) out[(x * height + y) * 3 + c] = data[(y * width + x) * 3 + c];
    }
  }
  return {width: height, height: width, data: out};
}

/** @param {string} name @returns {Promise<Rgb>} */
async function painting(name) {
  const {data, info} = await sharp(path.join(RAW, `${name}.webp`))
    .removeAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});
  return {width: info.width, height: info.height, data: new Uint8Array(data)};
}

/** @param {Rgb} picture @param {number} width @param {number} height @param {number} quality */
const webp = ({width: w, height: h, data}, width, height, quality) =>
  sharp(data, {raw: {width: w, height: h, channels: 3}})
    .resize(width, height, {fit: 'fill'})
    .webp({quality})
    .toBuffer();

/** What each `.glb` has to hold: its nodes with a mesh, its clips, and the most it may weigh. */
const MODELS = {
  'glider.glb': {meshes: ['cloth', 'frame'], clips: [], bytes: 200_000},
  'pilot.glb': {meshes: ['Mesh_0'], clips: ['fall', 'fly', 'idle', 'land', 'run'], bytes: 1_300_000},
  'things.glb': {
    meshes: ['cabin', 'cypress', 'farm', 'husk', 'mirror', 'pine', 'pylon', 'rotor', 'tower', 'turbine'],
    clips: [],
    bytes: 1_600_000,
  },
};

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generate(out, {skipRender = false} = {}) {
  for (const [name, size] of Object.entries(TILES)) {
    const closed = turned(closeRows(turned(closeRows(await painting(name), SEAM)), SEAM));
    out.bytes(`${name}.webp`, await webp(closed, size, size, 86));
  }
  // the sky closes round the horizon alone
  out.bytes('sky.webp', await webp(closeRows(await painting('sky'), 0.08), 3072, 1280, 88));

  // four puffs of dust, a quarter of the sheet each
  const puff = 256;
  out.bytes(
    'dust.webp',
    await sharp(path.join(RAW, 'dust.webp'))
      .resize(2 * puff, 2 * puff)
      .webp({quality: 88, alphaQuality: 90})
      .toBuffer(),
  );
  const frames = [0, 1, 2, 3].map((k) => ({
    name: `dust-${k + 1}`,
    x: (k % 2) * puff,
    y: (k >> 1) * puff,
    w: puff,
    h: puff,
    trimmed: false,
    spriteSourceSize: {x: 0, y: 0, w: puff, h: puff},
    sourceSize: {w: puff, h: puff},
  }));
  out.json('dust.json', texturePackerHash(frames, {image: 'dust.webp', width: 2 * puff, height: 2 * puff}));

  if (!skipRender) {
    fs.rmSync(CACHE, {recursive: true, force: true});
    fs.mkdirSync(CACHE, {recursive: true});
    for (const script of ['blender_things.py', 'blender_pilot.py']) runBlender(path.join(HERE, script), CACHE, RAW);
  }
  for (const [file, {meshes, clips, bytes}] of Object.entries(MODELS)) {
    const glb = fs.readFileSync(path.join(CACHE, file));
    /** @type {{nodes: {name: string, mesh?: number}[], animations?: {name: string}[]}} */
    const gltf = gltfJson(glb, file);
    const names = gltf.nodes.filter(({mesh}) => mesh !== undefined).map(({name}) => name);
    check(names.sort().join() === meshes.join(), `${file} holds ${meshes.join(', ')}, not ${names.join(', ')}`);
    const moves = (gltf.animations ?? []).map(({name}) => name).sort();
    check(moves.join() === clips.join(), `${file} has the clips ${clips.join(', ')}, not ${moves.join(', ')}`);
    check(glb.length <= bytes, `${file} weighs ${glb.length} bytes, more than ${bytes}`);
    out.bytes(file, glb);
  }
}
