import {describe, expect, it} from 'vitest';
import {extractPalette, paletteRows} from './palette.js';

describe('extractPalette', () => {
  it('lists the colours in first-seen order and skips transparent pixels', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 9, 9, 9, 0, 0, 0, 255, 255]);
    expect(extractPalette(rgba)).toEqual([0xff0000, 0x0000ff]);
  });

  it('gives up above the maximum', () => {
    const rgba = new Uint8ClampedArray(65 * 4);
    for (let i = 0; i < 65; i++) rgba.set([i, 0, 0, 255], i * 4);
    expect(extractPalette(rgba)).toBeUndefined();
    expect(extractPalette(rgba, 65)).toHaveLength(65);
  });

  it('finds an empty palette in an empty image', () => {
    expect(extractPalette(new Uint8ClampedArray(0))).toEqual([]);
  });
});

describe('paletteRows', () => {
  it('turns the hue by an equal step per row', () => {
    const {width, height, data} = paletteRows([0xff0000], 3);
    expect([width, height]).toEqual([1, 4]);
    expect(Array.from(data.slice(0, 4))).toEqual([255, 0, 0, 255]);
    expect(Array.from(data.slice(8, 12))).toEqual([0, 255, 255, 255]);
  });

  it('copies the colours into row 0 as they are', () => {
    const colors = [0x140c14, 0x010203, 0xfefdfc];
    const {data} = paletteRows(colors, 2);
    expect(Array.from(data.slice(0, 12))).toEqual([0x14, 0x0c, 0x14, 255, 1, 2, 3, 255, 0xfe, 0xfd, 0xfc, 255]);
  });

  it('keeps grey and the order of the colours', () => {
    const {width, data} = paletteRows([0x808080, 0x00ff00], 1);
    expect(width).toBe(2);
    expect(Array.from(data.slice(4, 8))).toEqual([0, 255, 0, 255]);
    expect(Array.from(data.slice(8, 12))).toEqual([128, 128, 128, 255]);
    expect(Array.from(data.slice(12, 16))).toEqual([255, 0, 255, 255]);
  });
});
