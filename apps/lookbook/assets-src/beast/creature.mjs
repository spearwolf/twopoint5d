// What the generators of the creatures of the site share (beast, gulper): the dye, the run of Blender with its
// checks, and how the pictures are stored.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC, check} from '../lib/output.mjs';
import {gltfJson, runBlender} from '../palm-grove/generate.mjs';
import {INK_TO_VIOLET, isGreen, measure, sample, sticker} from '../poster/generate.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */
/** @typedef {import('../poster/generate.mjs').Raw} Raw */
/** @typedef {import('../poster/generate.mjs').Ramp} Ramp */

const TRIANGLES = 10000;
const CLIPS = ['boo', 'idle'];
// the paper edge around the ink, in pixels of the painting, and the height the ink is stored at
const EDGE = 15;
const INK_HEIGHT = 1536;

/** The painted green to `flesh`, the rest to violet, as poster/generate.mjs dyes its beasts. @param {Ramp} flesh */
export const dyeTo = (flesh) => (/** @type {Buffer} */ rgb) => {
  const out = Buffer.alloc(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    const color = measure(rgb[i], rgb[i + 1], rgb[i + 2]);
    out.set(isGreen(color) ? sample(flesh, color.value) : sample(INK_TO_VIOLET, color.light), i);
  }
  return out;
};

/**
 * Runs `<name>/blender_<name>.py`, or takes its last output, checks `<name>.glb` and writes it.
 * @param {Output} out @param {string} name @param {{skipRender?: boolean}} opts
 */
export function modelOf(out, name, opts) {
  const file = `${name}.glb`;
  const cache = path.join(ASSETS_SRC, name, '.render-cache');
  if (!opts.skipRender || !fs.existsSync(path.join(cache, file))) {
    fs.rmSync(cache, {recursive: true, force: true});
    fs.mkdirSync(cache, {recursive: true});
    runBlender(path.join(ASSETS_SRC, name, `blender_${name}.py`), cache);
  }
  const glb = fs.readFileSync(path.join(cache, file));
  const {nodes, meshes, accessors, animations, skins} = gltfJson(glb, file);
  const triangles = meshes.flatMap((m) => m.primitives).reduce((sum, p) => sum + accessors[p.indices].count / 3, 0);
  check(triangles <= TRIANGLES, `${file} has at most ${TRIANGLES} triangles, not ${triangles}`);
  check(skins?.length === 1, `${file} has one skeleton`);
  const clips = (animations ?? []).map((clip) => clip.name).sort();
  check(clips.join() === CLIPS.join(), `the clips of ${file} are ${CLIPS.join(', ')}, not ${clips.join(', ')}`);
  for (const bone of ['body', 'face'])
    check(
      nodes.some((n) => n.name === bone),
      `${file} has a bone named ${bone}`,
    );
  out.bytes(file, glb);
}

/** Writes the body as a sticker, `ink.webp`. @param {Output} out @param {Raw} ink */
export async function inkOf(out, ink) {
  await sharp(await sticker(ink, EDGE))
    .resize({height: INK_HEIGHT})
    .webp({quality: 90, alphaQuality: 95, exact: true})
    .toFile(out.path('ink.webp'));
}

/**
 * Writes the cells of the face, `face.webp` and `face.json`.
 * @param {Output} out @param {import('sharp').Sharp} sheet @param {{cells: string[], columns: number, size: number}} layout
 */
export async function faceOf(out, sheet, {cells, columns, size}) {
  await sheet.webp({quality: 92, alphaQuality: 95, exact: true}).toFile(out.path('face.webp'));
  out.json('face.json', {
    frames: Object.fromEntries(
      cells.map((name, i) => [
        name,
        {frame: {x: (i % columns) * size, y: Math.floor(i / columns) * size, w: size, h: size}, rotated: false, trimmed: false},
      ]),
    ),
    meta: {image: 'face.webp', size: {w: columns * size, h: Math.ceil(cells.length / columns) * size}, scale: '1'},
  });
}
