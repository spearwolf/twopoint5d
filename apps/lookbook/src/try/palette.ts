import {Color, SRGBColorSpace} from 'three/webgpu';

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

/**
 * An RGBA image of `colors.length` × `rows + 1` pixels: row 0 the colours as they are, which a palette
 * swap matches exactly; row k the same colours with their hue turned by k · 360 / (rows + 1) degrees,
 * saturation and lightness kept, in the HSL of sRGB as three's `Color` reads it. The code panel writes
 * the same loop (`PALETTE_LINES` in tryCode.ts), so the scene and the code agree byte for byte.
 */
export function paletteRows(colors: readonly number[], rows: number): {width: number; height: number; data: Uint8ClampedArray} {
  const width = colors.length;
  const height = rows + 1;
  const data = new Uint8ClampedArray(width * height * 4);
  const color = new Color();
  const hsl = {h: 0, s: 0, l: 0};
  for (let row = 0; row < height; row++) {
    colors.forEach((hex, x) => {
      color.setHex(hex).getHSL(hsl, SRGBColorSpace);
      color.setHSL((hsl.h + row / height) % 1, hsl.s, hsl.l, SRGBColorSpace);
      const rgb = row === 0 ? hex : color.getHex();
      data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], (row * width + x) * 4);
    });
  }
  return {width, height, data};
}
