import {float, getCurrentStack, setCurrentStack, stack, vec2} from 'three/tsl';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {assertAnswersNode} from './assertAnswersNode.js';

describe('assertAnswersNode()', () => {
  afterEach(() => setCurrentStack(null as never));

  it('passes what is left out and a function that answers a node, called with the arguments', () => {
    const xz = vec2(0);
    const height = vi.fn((..._: unknown[]) => float(1));
    assertAnswersNode(undefined, 'new Field()', 'height');
    assertAnswersNode(height, 'new Field()', 'height', xz, 2);
    expect(height.mock.calls).toEqual([[xz, 2]]);
  });

  it('refuses what is no function and what answers no node', () => {
    expect(() => assertAnswersNode(1, 'new Field()', 'height')).toThrow(
      new TypeError('new Field(): height must be a function, got 1'),
    );
    expect(() => assertAnswersNode(() => 1, 'new Field()', 'height')).toThrow(
      new TypeError('new Field(): height must answer a TSL node, got 1'),
    );
  });

  it('leaves the stack of the shader being built as it was, even where the function throws', () => {
    const building = stack();
    setCurrentStack(building);
    const fails = () => {
      expect(getCurrentStack()).not.toBe(building);
      throw new Error('no such layer');
    };
    expect(() => assertAnswersNode(fails, 'new Field()', 'height')).toThrow('no such layer');
    expect(getCurrentStack()).toBe(building);
  });
});
