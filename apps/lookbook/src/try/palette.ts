/**
 * The colours of an RGBA image as 0xRRGGBB, in the order they first appear, fully transparent pixels
 * skipped. `undefined` when there are more than `maxColors`: such art has no palette to swap.
 */
export function extractPalette(rgba: Uint8ClampedArray, maxColors = 64): number[] | undefined {
  const colors = new Set<number>();
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue;
    colors.add(((rgba[i] as number) << 16) | ((rgba[i + 1] as number) << 8) | (rgba[i + 2] as number));
    if (colors.size > maxColors) return undefined;
  }
  return [...colors];
}

/** One channel of the colour with hue `hue` (degrees), at the saturation and lightness given. */
const channel = (n: number, hue: number, saturation: number, lightness: number): number => {
  const k = (n + hue / 30) % 12;
  const a = saturation * Math.min(lightness, 1 - lightness);
  return lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
};

const turnHue = (color: number, degrees: number): [number, number, number] => {
  const r = ((color >> 16) & 255) / 255;
  const g = ((color >> 8) & 255) / 255;
  const b = (color & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta + 6) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  const turned = (((hue + degrees) % 360) + 360) % 360;
  return [0, 8, 4].map((n) => Math.round(255 * channel(n, turned, saturation, lightness))) as [number, number, number];
};

/**
 * An RGBA image of `colors.length` × `rows + 1` pixels: row 0 holds the colours, row k the same
 * colours with their hue turned by k · 360 / (rows + 1) degrees, saturation and lightness kept.
 */
export function paletteRows(colors: readonly number[], rows: number): {width: number; height: number; data: Uint8ClampedArray} {
  const width = colors.length;
  const height = rows + 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const degrees = (row * 360) / height;
    colors.forEach((color, x) => {
      const [r, g, b] = turnHue(color, degrees);
      data.set([r, g, b, 255], (row * width + x) * 4);
    });
  }
  return {width, height, data};
}
