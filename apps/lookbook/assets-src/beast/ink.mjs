// The 2D half of the beast: its body of ink, cut out of the painting without the arms, the tentacles and
// the face, which move on their own, and closed where those covered it.
//
// Every place is in pixels of raw/painting.webp, 1792 × 2352.
import path from 'node:path';
import sharp from 'sharp';
import {ASSETS_SRC} from '../lib/output.mjs';
import {grow, INK, rgb} from '../poster/generate.mjs';

export const RAW = path.join(ASSETS_SRC, 'beast/raw');
export const PAINTING = {width: 1792, height: 2352};

/** Where the picture of an arm lies on the painting: `left`, `top`, `width`, `height`. */
export const ARMS = {
  left: {left: 90, top: 650, width: 580, height: 740},
  right: {left: 1080, top: 500, width: 600, height: 820},
};

/** What of the body the arms, the tentacles and the face covered. */
const CLOSED = `
  <g fill="#fff" stroke-linejoin="round" stroke-linecap="round">
    <ellipse cx="889" cy="507" rx="182" ry="186"/>
    <path d="M838 930 C835 1020 720 1070 640 1120 C600 1155 600 1220 640 1262 C690 1310 742 1290 770 1330 C785 1360 792 1420 803 1424 C816 1422 806 1340 830 1335 C858 1335 872 1378 890 1450 C899 1486 907 1480 913 1440 C921 1380 922 1336 955 1330 C985 1328 976 1385 991 1386 C1006 1386 1000 1330 1036 1318 C1090 1300 1130 1290 1130 1240 C1125 1180 1070 1140 1046 1090 C1030 1040 1035 1000 1040 930 Z"/>
    <path d="M640 640 C560 700 545 770 562 840 C585 930 690 950 740 900 L800 700 Z"/>
    <path d="M1240 585 C1300 590 1335 630 1325 690 C1312 760 1230 790 1160 780 L1120 620 Z"/>
    <path d="M300 2120 C400 2100 440 2050 520 2075 C600 2100 640 2040 720 2060 C800 2080 860 2095 930 2072 C1010 2045 1080 2100 1160 2080 C1240 2062 1290 2110 1370 2130 L1330 2180 L1200 2190 L1000 2205 L620 2200 L450 2180 Z"/>
    <g fill="none" stroke="#fff">
      <path stroke-width="150" d="M715 1300 C600 1420 530 1560 550 1680 C570 1800 700 1840 755 1950"/>
      <path stroke-width="86" d="M745 1930 C800 2020 780 2070 760 2110"/>
    </g>
  </g>`;

/** What goes for good: drips that hung on the arms, and the ends of tentacles that stand on their own. */
const GONE = `
  <g fill="#fff">
    <path d="M470 935 L600 935 L620 1150 L470 1150 Z"/>
    <path d="M1140 1070 L1560 1070 L1560 1360 L1190 1360 L1190 1300 L1140 1210 Z"/>
    <path d="M500 1920 L700 1990 L860 1960 L930 1700 L1100 1690 L1205 1900 L1262 2085 L1000 2100 L500 2100 Z"/>
    <path d="M560 1140 L605 1140 L605 1190 L560 1190 Z"/>
    <path d="M1138 1240 L1210 1240 L1210 1320 L1150 1320 Z"/>
    <path d="M625 1940 L665 1940 L665 1985 L625 1985 Z"/>
    <path d="M818 1345 L850 1345 L850 1410 L818 1410 Z"/>
    <path d="M1040 1350 L1130 1350 L1130 1400 L1040 1400 Z"/>
  </g>`;

/** @param {string} shapes */
const mask = (shapes) =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PAINTING.width}" height="${PAINTING.height}">${shapes}</svg>`),
  )
    .extractChannel(3)
    .raw()
    .toBuffer();

/** The body as RGBA, on the whole canvas of the painting. @returns {Promise<import('../poster/generate.mjs').Raw>} */
export async function paintInk() {
  const {width, height} = PAINTING;
  const size = width * height;
  const painting = await sharp(path.join(RAW, 'painting.webp')).removeAlpha().raw().toBuffer();

  // what is not ink: the green flesh, and the arms with their claws
  const flesh = Buffer.alloc(size);
  const ink = Buffer.alloc(size);
  for (let i = 0; i < size; i++) {
    const [r, g, b] = [painting[i * 3], painting[i * 3 + 1], painting[i * 3 + 2]];
    const max = Math.max(r, g, b);
    if (max > 56 && g >= max - 6 && max - Math.min(r, g, b) > 0.16 * max) flesh[i] = 255;
    ink[i] = Math.round(255 * Math.min(1, Math.max(0, (0.72 - (0.3 * r + 0.59 * g + 0.11 * b) / 255) / 0.4)));
  }
  for (const [name, at] of Object.entries(ARMS)) {
    const {data, info} = await sharp(path.join(RAW, `arm-${name}.webp`))
      .resize(at.width, at.height, {fit: 'fill'})
      .greyscale()
      .raw()
      .toBuffer({resolveWithObject: true});
    for (let y = 0; y < at.height; y++) {
      for (let x = 0; x < at.width; x++) {
        if (data[(y * info.width + x) * info.channels] < 225) flesh[(y + at.top) * width + x + at.left] = 255;
      }
    }
  }
  const gone = grow(flesh, width, height, 9);
  const [closed, erased] = await Promise.all([mask(CLOSED), mask(GONE)]);
  const data = Buffer.alloc(size * 4);
  const [r, g, b] = rgb(INK);
  for (let i = 0; i < size; i++) data.set([r, g, b, Math.max(gone[i] || erased[i] ? 0 : ink[i], closed[i])], i * 4);
  return {data, width, height};
}
