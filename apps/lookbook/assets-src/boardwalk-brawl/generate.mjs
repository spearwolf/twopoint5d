// boardwalk-brawl: a closed fairground on a pier at dusk — the pier as tiles, two figures as Aseprite
// sheets, the strips and the pieces of the backdrop, and the frames of the particles. README.md
// documents every file; raw/source.json says where the photographs come from.
import path from 'node:path';
import sharp from 'sharp';
import {Img} from '../lib/image.mjs';
import {ASSETS_SRC} from '../lib/output.mjs';
import {decodeImage} from '../lib/png.mjs';
import {buildBackdrop} from './backdrop.mjs';
import {buildFigures} from './figures.mjs';
import {buildParticles} from './particles.mjs';
import {paintPier} from './pier.mjs';

/** @typedef {import('../lib/output.mjs').Output} Output */

/** @param {Output} out */
export async function generate(out) {
  const planks = await decodeImage(path.join(ASSETS_SRC, 'boardwalk-brawl/raw/scene/planks.webp'));
  const {sheet, level} = paintPier(new Img(planks.width, planks.height, planks.data));
  out.json('pier.json', level);
  out.bytes(
    'pier.webp',
    await sharp(sheet.data, {raw: {width: sheet.width, height: sheet.height, channels: 4}})
      .webp({quality: 90, alphaQuality: 100})
      .toBuffer(),
  );
  await buildBackdrop(out);
  await buildParticles(out);
  await buildFigures(out);
}
