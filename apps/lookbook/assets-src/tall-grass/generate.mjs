// tall-grass: the painted ring of the storm, the morning after it, the broken street, the burnt ground and the case of the field
// device, cut and joined out of the pictures under raw/, and the models Blender makes of the raw ones and of two drawings: the
// suburb, the scavenger and the comber. The pictures and raw models were made once with Higgsfield (raw/source.json); no generator
// calls it. README.md documents the files.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {check, Output} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = path.join(HERE, 'raw');
const CACHE = path.join(HERE, '.render-cache');

/** the ring of the sky: all the way round, how much of it the sun takes, the fade into the storm, and its rise, in degrees */
const SKY = {width: 6144, sun: 170, seam: 24, rise: 64};
const GROUND = 1024;
const DEVICE = 1100;
const MODELS = {
  'suburb.glb': [
    'cottage',
    'cottage-far',
    'burnt-house',
    'burnt-house-far',
    'wagon',
    'wagon-far',
    'mower',
    'tree',
    'pole',
    'fence',
    'swing',
    'hoop',
    'letterbox',
  ],
  'scavenger.glb': ['scavenger', 'Hips', 'Head', 'RightHand'],
  'comber.glb': ['comber'],
};
const CLIPS = ['creep@1.05', 'crouch@0', 'down@0', 'idle@0', 'push@1.2', 'run@2.7', 'throw@0', 'walk@1.5'];

const smoothstep = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The pixels of a picture without alpha. @param {import('sharp').Sharp} picture */
const pixelsOf = async (picture) => {
  const {data, info} = await picture.removeAlpha().raw().toBuffer({resolveWithObject: true});
  return {data, width: info.width, height: info.height};
};

/**
 * A ring of the horizon that closes: pictures laid side by side, each faded into the next over `seam` pixels.
 * @param {{name: string, wide: number}[]} parts
 * @param {number} height
 * @param {number} seam
 */
async function ring(parts, height, seam) {
  const width = parts.reduce((sum, part) => sum + part.wide, 0);
  const sum = new Float32Array(width * height * 3);
  let left = 0;
  for (const {name, wide} of parts) {
    const full = wide + seam;
    // the horizon lies on the lower edge: what is too high is cut from the top
    const scaled = await sharp(path.join(RAW, `${name}.webp`))
      .resize({width: full, kernel: 'lanczos3'})
      .toBuffer({resolveWithObject: true});
    const spare = scaled.info.height - height;
    const cut =
      spare >= 0
        ? sharp(scaled.data).extract({left: 0, top: spare, width: full, height})
        : sharp(await sharp(scaled.data).extend({top: -spare, extendWith: 'copy'}).toBuffer());
    const {data} = await pixelsOf(cut);
    for (let x = 0; x < full; x++) {
      const share = smoothstep(0, seam, x) * (1 - smoothstep(wide, full, x));
      const to = (left - seam / 2 + x + width) % width;
      for (let y = 0; y < height; y++) {
        for (let c = 0; c < 3; c++) sum[(y * width + to) * 3 + c] += data[(y * full + x) * 3 + c] * share;
      }
    }
    left += wide;
  }
  return sharp(Uint8Array.from(sum, Math.round), {raw: {width, height, channels: 3}});
}

/**
 * A ground without seams: its edges are faded into the opposite ones.
 * @param {string} name
 */
async function ground(name) {
  const overlap = 160;
  const size = GROUND + overlap;
  const {data} = await pixelsOf(sharp(path.join(RAW, `${name}.webp`)).resize(size, size, {kernel: 'lanczos3'}));
  const out = new Uint8Array(GROUND * GROUND * 3);
  const share = (/** @type {number} */ v) =>
    v < overlap ? smoothstep(0, overlap, v) : v < GROUND ? 1 : 1 - smoothstep(GROUND, size, v);
  const sum = new Float32Array(out.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weight = share(x) * share(y);
      const to = ((y % GROUND) * GROUND + (x % GROUND)) * 3;
      for (let c = 0; c < 3; c++) sum[to + c] += data[(y * size + x) * 3 + c] * weight;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.round(sum[i]);
  return sharp(out, {raw: {width: GROUND, height: GROUND, channels: 3}});
}

/** @param {Output} out @param {{skipRender?: boolean}} [opts] */
export async function generate(out, opts = {}) {
  const degree = SKY.width / 360;
  const height = Math.round(SKY.rise * degree);
  const seam = Math.round(SKY.seam * degree);
  const sun = Math.round(SKY.sun * degree);
  const storm = await ring(
    [
      {name: 'sky-sun', wide: sun},
      {name: 'sky-storm', wide: SKY.width - sun},
    ],
    height,
    seam,
  );
  out.bytes('sky-storm.webp', await storm.webp({quality: 84}).toBuffer());
  const morning = await ring(
    [
      {name: 'sky-morning', wide: SKY.width / 4},
      {name: 'sky-morning', wide: SKY.width / 4},
    ],
    height / 2,
    2 * Math.round(seam / 4),
  );
  out.bytes('sky-morning.webp', await morning.webp({quality: 84}).toBuffer());
  for (const name of ['asphalt', 'burnt']) out.bytes(`${name}.webp`, await (await ground(name)).webp({quality: 84}).toBuffer());
  const device = sharp(path.join(RAW, 'device.webp')).trim({threshold: 8}).resize({width: DEVICE, kernel: 'lanczos3'});
  out.bytes('device.webp', await device.webp({quality: 86, alphaQuality: 95}).toBuffer());

  if (!opts.skipRender || !fs.existsSync(path.join(CACHE, 'comber.glb'))) {
    fs.rmSync(CACHE, {recursive: true, force: true});
    fs.mkdirSync(CACHE, {recursive: true});
    for (const script of ['blender_suburb.py', 'blender_scavenger.py', 'blender_comber.py'])
      runBlender(path.join(HERE, script), CACHE);
  }
  for (const [name, nodes] of Object.entries(MODELS)) {
    const glb = fs.readFileSync(path.join(CACHE, name));
    check(glb.length <= 7 << 20, `${name} has at most 7 MB, not ${glb.length} bytes`);
    const gltf = gltfJson(glb, name);
    for (const node of nodes)
      check(
        gltf.nodes.some((n) => n.name === node),
        `${name} has a node named ${node}`,
      );
    if (name === 'scavenger.glb') {
      const clips = (gltf.animations ?? []).map((clip) => clip.name).sort();
      check(clips.join() === CLIPS.join(), `the clips of the scavenger are ${CLIPS.join(', ')}, not ${clips.join(', ')}`);
    }
    out.bytes(name, glb);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await generate(new Output('tall-grass'), {skipRender: process.argv.includes('--skip-render')});
