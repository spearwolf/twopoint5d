// The 2D half of the gulper: its head as it is painted, with its legs of ink, cut out of the painting without
// the two tentacles, which are modelled, and without the iris, which moves; closed where those covered it.
//
// Every place is in pixels of raw/painting.webp, 1792 × 2352.
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC} from '../lib/output.mjs';
import {INK, rgb} from '../poster/generate.mjs';

export const RAW = path.join(ASSETS_SRC, 'gulper/raw');
const SIZE = {width: 1792, height: 2352};

/** The iris as it is painted: its middle and its radius. */
export const IRIS = {x: 1055, y: 801, radius: 67};

// where the tentacles and what drips from them were. A stroke follows each, wider than it
const GONE = `
  <g fill="#fff">
    <path d="M40 1110 L330 1108 L470 1190 L560 1240 L640 1400 L600 1480 L592 1660 L560 1750 L566 2130 L40 2130 Z"/>
    <path d="M975 1420 L1010 1320 L1140 1400 L1240 1352 L1330 1336 L1500 1318 L1760 1370 L1760 2130 L1330 2130 L1330 1680 L1262 1680 L1262 1780 L1018 1700 L1000 1570 Z"/>
    <g fill="none" stroke="#fff" stroke-linejoin="round" stroke-linecap="round">
      <path stroke-width="196" d="M760 1290 L670 1305 L570 1295 L460 1250 L340 1205 L240 1210"/>
      <path stroke-width="176" d="M1030 1370 L1080 1455 L1170 1490 L1270 1450 L1370 1400"/>
    </g>
  </g>`;

const CLOSED = `
  <g fill="#fff">
    <path d="M470 1100 C560 1125 640 1160 760 1208 C860 1244 1010 1250 1110 1212 C1180 1186 1250 1150 1330 1130 C1240 1200 1130 1240 1066 1310 C1000 1390 1010 1460 990 1560 L840 1620 L770 1690 L600 1680 L640 1590 L696 1500 C680 1440 700 1390 672 1330 C620 1230 540 1180 470 1100 Z"/>
    <ellipse cx="792" cy="1214" rx="84" ry="26"/>
    <path d="M1296 1300 L1310 1300 L1312 1700 L1296 1700 Z"/>
    <circle cx="${IRIS.x}" cy="${IRIS.y}" r="${IRIS.radius + 5}"/>
  </g>`;

/** @param {string} shapes */
const mask = (shapes) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE.width}" height="${SIZE.height}">${shapes}</svg>`))
    .extractChannel(3)
    .raw()
    .toBuffer();

/** @returns {Promise<Buffer>} the painting, RGB */
export const painting = () => sharp(path.join(RAW, 'painting.webp')).removeAlpha().raw().toBuffer();

/**
 * The body on the whole canvas of the painting.
 * @param {(rgb: Buffer) => Buffer} dye
 * @returns {Promise<import('../poster/generate.mjs').Raw>}
 */
export async function paintInk(dye) {
  const {width, height} = SIZE;
  const [raw, gone, closed, matte] = await Promise.all([
    painting(),
    mask(GONE),
    mask(CLOSED),
    sharp(path.join(ASSETS_SRC, 'poster/raw/eye-matte.webp'))
      .resize(width, height, {fit: 'fill'})
      .extractChannel(0)
      .raw()
      .toBuffer(),
  ]);
  const colors = dye(raw);
  const ink = rgb(INK);
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const light = (0.3 * raw[i * 3] + 0.59 * raw[i * 3 + 1] + 0.11 * raw[i * 3 + 2]) / 255;
    // the network knows the body; what flies free of it is opaque by its darkness, as on white paper
    const body = Math.min(1, Math.max(0, (matte[i] / 255 - 0.45) / 0.3));
    const free = Math.min(1, Math.max(0, (0.72 - light) / 0.4));
    const kept = (1 - gone[i] / 255) * Math.max(body, free);
    const patch = closed[i] / 255;
    for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.round(colors[i * 3 + k] * (1 - patch) + ink[k] * patch);
    data[i * 4 + 3] = Math.round(255 * Math.max(kept, patch));
  }
  return {data, width, height};
}
