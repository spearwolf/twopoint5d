import {Color, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import {readTowardsSun} from './readTowardsSun.js';

describe('readTowardsSun', () => {
  test('writes the direction with a length of 1 and leaves what it was handed alone', () => {
    const [sun, target] = [new Vector3(0, 0, 4), new Vector3()];
    readTowardsSun(sun, 'Subject', target);
    expect(target.toArray()).toEqual([0, 0, 1]);
    expect(sun.toArray()).toEqual([0, 0, 4]);
  });

  test('refuses what has no direction, and the target stays', () => {
    const target = new Vector3(0, 1, 0);
    expect(() => readTowardsSun(new Color(), 'Subject', target)).toThrow(TypeError);
    expect(() => readTowardsSun([0, 1, 0], 'Subject', target)).toThrow(
      new TypeError('Subject: towardsSun must be a three.js Vector3, got [0, 1, 0]'),
    );
    for (const sun of [new Vector3(), new Vector3(Number.NaN, 1, 0), new Vector3(0, Number.POSITIVE_INFINITY, 0)]) {
      expect(() => readTowardsSun(sun, 'Subject', target)).toThrow(
        'Subject: towardsSun must hold finite numbers and have a length above 0, got [',
      );
    }
    expect(target.toArray()).toEqual([0, 1, 0]);
  });
});
