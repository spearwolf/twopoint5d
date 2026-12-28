// The painted sheets of dead-mile, cut out of the pictures under raw/ and packed for the models and the page.
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC} from '../lib/output.mjs';

const RAW = path.join(ASSETS_SRC, 'dead-mile', 'raw');
/** @param {string} name */
export const raw = (name) => path.join(RAW, `${name}.webp`);

/** The side of `walls.webp` and `prints.webp`, which `blender_props.py` lays its faces onto. */
const SHEET = 2048;

/** @param {number} background */
const sheet = (background) =>
  sharp({create: {width: SHEET, height: SHEET, channels: 4, background: {r: 20, g: 14, b: 12, alpha: background}}});

/** Nine swatches of walls, three by three, each without the ink line the picture draws around it. */
export async function paintWalls() {
  const cell = SHEET / 3;
  const cells = await Promise.all(
    Array.from({length: 9}, async (_, i) => {
      const [left, top] = [Math.round((i % 3) * cell), Math.round(Math.floor(i / 3) * cell)];
      const input = await sharp(raw('walls'))
        .extract({left: left + 10, top: top + 10, width: 662, height: 662})
        .resize(682, 682)
        .toBuffer();
      return {input, left, top};
    }),
  );
  return sheet(1).composite(cells).webp({quality: 84}).toBuffer();
}

/** where the signs lie in their picture, and how wide each is drawn on the sheet, in a row 512 pixels high */
const SIGNS = [
  {box: [51, 281, 947, 685], left: 4, width: 670}, // GASP
  {box: [1074, 12, 937, 957], left: 686, width: 494}, // MOTEL
  {box: [80, 1234, 901, 549], left: 1192, width: 470}, // NO VACANCY
  {box: [1172, 1058, 718, 890], left: 1674, width: 370}, // the road sign
];

/** Six posters, two by three, and the row of signs below them, cut out. */
export async function paintPrints() {
  const posters = await Promise.all(
    Array.from({length: 6}, async (_, i) => ({
      input: await sharp(raw('posters'))
        .extract({left: 14 + (i % 2) * 1656, top: 12 + Math.floor(i / 2) * 823, width: 1628, height: 802})
        .resize(1024, 512, {fit: 'fill'})
        .toBuffer(),
      left: (i % 2) * 1024,
      top: Math.floor(i / 2) * 512,
    })),
  );
  const signs = await Promise.all(
    SIGNS.map(async ({box: [x = 0, y = 0, w = 0, h = 0], left, width}) => ({
      input: await sharp(raw('signs')).extract({left: x, top: y, width: w, height: h}).resize(width).toBuffer(),
      left,
      top: 1540,
    })),
  );
  return sheet(0)
    .composite([...posters, ...signs])
    .webp({quality: 86, alphaQuality: 90})
    .toBuffer();
}

/**
 * A picture of the ground made to repeat: its middle is laid over the seams of the picture shifted by half, with a soft,
 * uneven edge.
 * @param {string} name
 * @param {number} size
 */
export async function paintGround(name, size) {
  const {data, info} = await sharp(raw(name)).resize(size, size).removeAlpha().raw().toBuffer({resolveWithObject: true});
  const out = Buffer.alloc(size * size * 3);
  const half = size / 2;
  const rim = size * 0.16;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wobble = Math.sin(x * 0.05) * 9 + Math.sin(y * 0.043 + 2) * 9 + Math.sin((x + y) * 0.11) * 5;
      const inside = Math.min(x, y, size - 1 - x, size - 1 - y) + wobble;
      // at the rim of the tile the shifted picture, whose rims fit each other; inside, the picture as it was painted
      const t = Math.min(1, Math.max(0, (inside - rim * 0.45) / (rim * 0.4)));
      const at = (y * size + x) * info.channels;
      const shifted = (((y + half) % size) * size + ((x + half) % size)) * info.channels;
      for (let c = 0; c < 3; c++) {
        out[(y * size + x) * 3 + c] = Math.round((data[at + c] ?? 0) * t + (data[shifted + c] ?? 0) * (1 - t));
      }
    }
  }
  return sharp(out, {raw: {width: size, height: size, channels: 3}})
    .webp({quality: 82})
    .toBuffer();
}
