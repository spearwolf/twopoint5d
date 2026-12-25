// From a painting to a sprite: the colours it was painted in become those of the site, the picture is
// drawn small, every pixel takes one colour of a fixed palette and is opaque or clear, and a paper
// edge goes round it, as round a die-cut sticker — in front of a night city it keeps the outline of a
// figure readable that wears dark clothes.
import sharp from 'sharp';
import {hex, Img} from '../lib/image.mjs';

/** @typedef {import('../lib/image.mjs').RGBA} RGBA */
/** @typedef {[at: number, color: RGBA][]} Ramp stops from 0 to 1, ascending */
/** @typedef {{hue: number, saturation: number, value: number}} Measured hue in degrees, the others 0 … 1 */

/** @param {[number, string][]} stops @returns {Ramp} */
export const ramp = (stops) => stops.map(([at, color]) => [at, hex(color)]);

/** @param {Ramp} stops @param {number} t @returns {[number, number, number]} */
export function sample(stops, t) {
  let i = 1;
  while (i < stops.length - 1 && t > stops[i][0]) i++;
  const [from, a] = stops[i - 1];
  const [to, b] = stops[i];
  const f = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** @param {number} r @param {number} g @param {number} b @returns {Measured} */
export function measure(r, g, b) {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = ((g - b) / d + 6) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
  }
  return {hue: hue * 60, saturation: max === 0 ? 0 : d / max, value: max / 255};
}

/**
 * The painting `file`, dyed, `scale` times its size, its alpha kept soft.
 *
 * @param {string} file an image with alpha
 * @param {(color: Measured) => Ramp} rampOf the ramp of a pixel, by what it was painted in
 * @param {number} scale
 * @param {(x: number, y: number) => [number, number]} [warp] where the pixel at `x`, `y` of the painting is read from
 * @returns {Promise<Img>}
 */
export async function dyed(file, rampOf, scale, warp) {
  const {data, info} = await sharp(file).ensureAlpha().raw().toBuffer({resolveWithObject: true});
  const {width, height} = info;
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [sx, sy] = warp ? warp(x, y) : [x, y];
      sx = Math.round(sx);
      sy = Math.round(sy);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
      const i = (sy * width + sx) * 4;
      if (data[i + 3] === 0) continue;
      const color = measure(data[i], data[i + 1], data[i + 2]);
      const [r, g, b] = sample(rampOf(color), color.value);
      out.set([r, g, b, data[i + 3]], (y * width + x) * 4);
    }
  }
  const small = await sharp(out, {raw: {width, height, channels: 4}})
    .resize({width: Math.round(width * scale), height: Math.round(height * scale), fit: 'fill', kernel: 'lanczos3'})
    .raw()
    .toBuffer({resolveWithObject: true});
  const img = new Img(small.info.width, small.info.height);
  img.data.set(small.data);
  return img;
}

/**
 * Every pixel opaque in the nearest colour of `palette`, or clear.
 *
 * @param {Img} img changed in place
 * @param {RGBA[]} palette
 */
export function quantize(img, palette) {
  img.paint((_x, _y, [r, g, b, a]) => {
    if (a < 128) return [0, 0, 0, 0];
    let best = palette[0];
    let least = Number.POSITIVE_INFINITY;
    for (const c of palette) {
      // green weighs most in what the eye calls near
      const d = 3 * (r - c[0]) ** 2 + 5 * (g - c[1]) ** 2 + 2 * (b - c[2]) ** 2;
      if (d < least) [best, least] = [c, d];
    }
    return best;
  });
  return img;
}

/**
 * A round edge of `color`, `width` pixels wide, around what is opaque.
 *
 * @param {Img} img
 * @param {RGBA} color
 * @param {number} width
 * @returns {Img} of the same size
 */
export function edged(img, color, width) {
  const out = new Img(img.width, img.height);
  const reach = Math.ceil(width);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] === 0) continue;
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const [px, py] = [x + dx, y + dy];
          if (dx * dx + dy * dy <= width * width + 0.5 && px >= 0 && py >= 0 && px < img.width && py < img.height)
            out.set(px, py, color);
        }
      }
    }
  }
  out.blit(img, 0, 0);
  return out;
}
