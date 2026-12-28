import {Color} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {readColor} from './readColor.js';

describe('readColor()', () => {
  it('answers a color of its own for a hex number, a CSS color and a Color brighter than white', () => {
    const bright = new Color(1.4, 1, 0.5);
    expect(readColor(0xff0000, 'new Field()', 'shade').toArray()).toEqual([1, 0, 0]);
    expect(readColor('#ff0000', 'new Field()', 'shade').toArray()).toEqual([1, 0, 0]);
    expect(readColor(bright, 'new Field()', 'shade').toArray()).toEqual([1.4, 1, 0.5]);
    expect(readColor(bright, 'new Field()', 'shade')).not.toBe(bright);
  });

  it.each([undefined, null, {}, 'swampish', Number.NaN, new Color(-1, 0, 0)])('refuses %o', (value) => {
    expect(() => readColor(value, 'new Field()', 'shade')).toThrow(TypeError);
    expect(() => readColor(value, 'new Field()', 'shade')).toThrow('new Field(): shade must be a color');
  });
});
