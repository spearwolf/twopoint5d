// The constants, the flags and the helpers of `pnpm lookbook:generate-landing-stills` that need no
// browser, apart from the run itself so a spec can import them.
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

export const stillsDir = fileURLToPath(new URL('../../apps/lookbook/public/images/landing/', import.meta.url));
export const landingPage = fileURLToPath(new URL('../../apps/lookbook/src/pages/index.astro', import.meta.url));

/** The stills, by the name of their file and of the `data-scene` box that shows them. */
export const STILLS = /** @type {const} */ (['layer-stack', 'scroller', 'comic']);

// the stills are drawn at twice their CSS size, for a high-density screen
export const STILL_SCALE = 2;
// Chromium writes a WebP of quality 100 lossless: pixel art keeps every pixel, and its few colours
// pack smaller than a lossy one would
export const STILL_QUALITY = 100;
export const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * @param {string[]} argv the arguments after the script name
 * @returns {{only: string[] | undefined, url: string | undefined, headed: boolean, timeoutMs: number}}
 */
export function parseStillsArgs(argv) {
  const {values} = parseArgs({
    args: argv,
    options: {
      only: {type: 'string'},
      url: {type: 'string'},
      headed: {type: 'boolean', default: false},
      timeout: {type: 'string'},
    },
    strict: true,
    allowPositionals: false,
  });

  const timeoutMs = values.timeout === undefined ? DEFAULT_TIMEOUT_MS : Number(values.timeout);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`--timeout: expected a positive whole number of milliseconds, got ${JSON.stringify(values.timeout)}`);
  }
  const only = values.only
    ?.split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  const unknown = only?.filter((name) => !(/** @type {readonly string[]} */ (STILLS).includes(name))) ?? [];
  if (unknown.length > 0) {
    throw new Error(
      `--only: no still ${unknown.map((name) => JSON.stringify(name)).join(', ')}; the stills are ${STILLS.join(', ')}`,
    );
  }

  return {
    only,
    url: values.url?.replace(/\/+$/, ''),
    headed: values.headed ?? false,
    timeoutMs,
  };
}

/**
 * The box of every pixel whose alpha is above 0, in pixels of the image; `right` and `bottom`
 * exclusive. `undefined` for an image without one.
 *
 * @param {Uint8Array} alpha one byte per pixel, row by row
 * @param {number} width
 * @param {number} height
 * @returns {{left: number, top: number, right: number, bottom: number} | undefined}
 */
export function alphaBounds(alpha, width, height) {
  if (alpha.length !== width * height) {
    throw new Error(`alphaBounds: ${alpha.length} alpha values for ${width}×${height} pixels`);
  }
  let left = width;
  let top = height;
  let right = 0;
  let bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] === 0) continue;
      if (x < left) left = x;
      if (x >= right) right = x + 1;
      if (y < top) top = y;
      bottom = y + 1;
    }
  }
  return right === 0 ? undefined : {left, top, right, bottom};
}

/**
 * The smallest box centred on the middle of an image `width` × `height` pixels at `scale` pixels per
 * CSS pixel that holds `bounds`, and `pad` CSS pixels around them: in CSS pixels from the top left of
 * the image, its width and height even, so that its middle stays on a whole CSS pixel.
 *
 * @param {{left: number, top: number, right: number, bottom: number}} bounds in pixels of the image
 * @param {number} width
 * @param {number} height
 * @param {number} scale
 * @param {number} pad
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function centredBox(bounds, width, height, scale, pad) {
  const halfWidth = Math.ceil(Math.max(width / 2 - bounds.left, bounds.right - width / 2) / scale) + pad;
  const halfHeight = Math.ceil(Math.max(height / 2 - bounds.top, bounds.bottom - height / 2) / scale) + pad;
  const middleX = width / scale / 2;
  const middleY = height / scale / 2;
  if (!Number.isInteger(middleX) || !Number.isInteger(middleY)) {
    throw new Error(`centredBox: the middle of ${width}×${height} pixels at ${scale} per CSS pixel is no whole CSS pixel`);
  }
  return {x: middleX - halfWidth, y: middleY - halfHeight, width: 2 * halfWidth, height: 2 * halfHeight};
}

/**
 * The index of the capture that came out most often, byte for byte — the pose a scene holds
 * longest, such as the open eye of a critter that blinks now and then; the first of a tie.
 *
 * @param {Uint8Array[]} captures
 * @returns {number}
 */
export function mostFrequent(captures) {
  if (captures.length === 0) throw new Error('mostFrequent: no capture');
  /** @type {Map<string, {first: number, count: number}>} */
  const seen = new Map();
  captures.forEach((bytes, i) => {
    const key = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    const entry = seen.get(key);
    if (entry) entry.count++;
    else seen.set(key, {first: i, count: 1});
  });
  let best = {first: 0, count: 0};
  for (const entry of seen.values()) {
    if (entry.count > best.count) best = entry;
  }
  return best.first;
}

/**
 * The `<img>` of every still in the source of the landing page, with its CSS size: the
 * `width` and `height` of the tag whose `src` names `images/landing/<name>.webp`.
 *
 * @param {string} source the text of index.astro
 * @returns {Map<string, {width: number, height: number}>}
 */
export function stillTags(source) {
  /** @type {Map<string, {width: number, height: number}>} */
  const tags = new Map();
  for (const [tag] of source.matchAll(/<img\b[^>]*>/g)) {
    const name = /images\/landing\/([\w-]+)\.webp/.exec(tag)?.[1];
    if (name === undefined) continue;
    const width = /\bwidth="(\d+)"/.exec(tag)?.[1];
    const height = /\bheight="(\d+)"/.exec(tag)?.[1];
    if (width === undefined || height === undefined) {
      throw new Error(`stillTags: the <img> of ${JSON.stringify(name)} has no width and height`);
    }
    tags.set(name, {width: Number(width), height: Number(height)});
  }
  return tags;
}
