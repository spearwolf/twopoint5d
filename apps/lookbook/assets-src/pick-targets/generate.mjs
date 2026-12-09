// pick-targets: "the specimen room after hours", the art of the demo pick-targets — the back room
// of a natural history collection at night, built in Blender (`blender_room.py`) and rendered as
// two layers, the room and the cabinet in its foreground, and two frames of a moth that flies
// round the lamp. README.md documents the files and the frame names.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {texturePackerHash} from '../lib/formats.mjs';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {pack} from '../lib/pack.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

const HERE = path.join(ASSETS_SRC, 'pick-targets');
const CACHE = path.join(HERE, '.render-cache');
const CANVAS = {width: 1280, height: 800};
const RENDERS = ['points.json', 'room.png', 'cabinet.png', 'moth-0.png', 'moth-1.png'];

function blender() {
  const which = spawnSync('which', ['blender'], {encoding: 'utf8'});
  return which.status === 0 ? which.stdout.trim() : '/usr/bin/blender';
}

function render() {
  fs.rmSync(CACHE, {recursive: true, force: true});
  const run = spawnSync(
    blender(),
    ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(HERE, 'blender_room.py'), '--', CACHE],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  );
  if (run.status !== 0)
    throw new Error(`blender failed (${run.status}):\n${run.stdout.slice(-2000)}\n${run.stderr.slice(-2000)}`);
}

/**
 * A frame of the render, scaled down to `size` × `size` — sharp premultiplies the alpha for the
 * filter —: a moth rendered at 96 pixels and drawn at about 40.
 * @param {string} file
 * @param {number} size
 */
async function frameOf(file, size) {
  const {data, info} = await sharp(path.join(CACHE, file))
    .resize(size, size, {kernel: 'lanczos3'})
    .ensureAlpha()
    .raw()
    .toBuffer({resolveWithObject: true});
  return new Img(info.width, info.height, new Uint8Array(data));
}

/**
 * @param {Output} out
 * @param {{skipRender?: boolean}} [opts]
 */
export async function generate(out, opts = {}) {
  const cached = RENDERS.every((file) => fs.existsSync(path.join(CACHE, file)));
  if (!opts.skipRender || !cached) render();
  const points = JSON.parse(fs.readFileSync(path.join(CACHE, 'points.json'), 'utf8'));
  check(
    points.canvas[0] === CANVAS.width && points.canvas[1] === CANVAS.height,
    `the canvas of the render is ${CANVAS.width} × ${CANVAS.height}`,
  );

  out.bytes('room.webp', await sharp(path.join(CACHE, 'room.png')).webp({quality: 90, effort: 6}).toBuffer());
  out.bytes(
    'cabinet.webp',
    await sharp(path.join(CACHE, 'cabinet.png')).webp({quality: 92, alphaQuality: 100, effort: 6}).toBuffer(),
  );
  out.json('room.json', points);

  const {sheet, frames} = pack(
    [
      {name: 'moth-0', img: await frameOf('moth-0.png', 48)},
      {name: 'moth-1', img: await frameOf('moth-1.png', 48)},
    ],
    {padding: 2},
  );
  out.png('moth.png', sheet);
  out.json('moth.json', texturePackerHash(frames, {image: 'moth.png', width: sheet.width, height: sheet.height}));
}
