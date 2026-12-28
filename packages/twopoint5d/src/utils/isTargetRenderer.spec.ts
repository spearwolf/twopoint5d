import {describe, expect, test} from 'vitest';
import {isTargetRenderer} from './isTargetRenderer.js';

const call = () => {};
const renderer = {
  getRenderTarget: call,
  setRenderTarget: call,
  getClearColor: call,
  getClearAlpha: call,
  setClearColor: call,
  clear: call,
  render: call,
};

describe('isTargetRenderer', () => {
  test('a renderer with all of the calls is one', () => {
    expect(isTargetRenderer(renderer)).toBe(true);
  });

  test.each([undefined, null, 1, {}, {...renderer, clear: undefined}])('what lacks a call is none', (value) => {
    expect(isTargetRenderer(value)).toBe(false);
  });
});
