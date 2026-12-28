import {describe, expect, test, vi} from 'vitest';
import {borrowWaterTextures, returnWaterTextures} from './waterTextures.js';

const channel = (data: ArrayLike<number>, at: number): number[] =>
  Array.from({length: data.length / 4}, (_, i) => data[i * 4 + at]!);

describe('the textures of the water', () => {
  test('are made once, shared, and released by the last who gives them back', () => {
    const first = borrowWaterTextures();
    const second = borrowWaterTextures();
    expect(second).toBe(first);
    const noise = vi.spyOn(first.noise, 'dispose');
    const ripples = vi.spyOn(first.ripples, 'dispose');

    returnWaterTextures();
    expect(noise).not.toHaveBeenCalled();
    returnWaterTextures();
    expect(noise).toHaveBeenCalledOnce();
    expect(ripples).toHaveBeenCalledOnce();

    const anew = borrowWaterTextures();
    expect(anew).not.toBe(first);
    returnWaterTextures();
  });

  test('tile without a seam, lean to no side and hold the same bytes every time', () => {
    const {ripples, noise} = borrowWaterTextures();
    const data = ripples.image.data as Uint8Array;
    const side = ripples.image.width;
    for (const at of [0, 1]) {
      const slopes = channel(data, at);
      const mean = slopes.reduce((sum, slope) => sum + slope, 0) / slopes.length;
      expect(Math.abs(mean - 127.5)).toBeLessThan(1);
    }
    for (const {data: texels, width} of [ripples.image, noise.image] as {data: Uint8Array; width: number}[]) {
      let inside = 0;
      let seam = 0;
      for (let j = 0; j < width; j++) {
        const step = (from: number, to: number): number =>
          Math.abs(texels[(j * width + from) * 4]! - texels[(j * width + to) * 4]!);
        seam = Math.max(seam, step(width - 1, 0));
        for (let i = 0; i < width - 1; i++) inside = Math.max(inside, step(i, i + 1));
      }
      expect(seam).toBeLessThanOrEqual(inside);
    }
    const before = data.slice(0, side * 4);
    returnWaterTextures();
    const again = borrowWaterTextures().ripples.image.data as Uint8Array;
    expect(again).not.toBe(data);
    expect(again.slice(0, side * 4)).toEqual(before);
    returnWaterTextures();
  });
});
