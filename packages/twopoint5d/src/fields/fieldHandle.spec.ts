import {describe, expect, test, vi} from 'vitest';

import {defineSprite} from '../sprites/defineSprite.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {FlatPlacement} from '../sprites/features/FlatPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {Tint} from '../sprites/features/Tint.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {createHandleClass, type HandleHost} from './fieldHandle.js';

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, Tint]});

function handleOver<S extends object>(first: S, second: S) {
  const host = {
    sprite: first as unknown,
    spriteOf: vi.fn(() => host.sprite),
    spriteToWrite: vi.fn(() => host.sprite),
    written: vi.fn(),
  };
  const Handle = createHandleClass(Object.getPrototypeOf(first) as object, host as unknown as HandleHost<S>);
  return {first, second, host, handle: new Handle()};
}

function setup() {
  const sprites = new FeatureSprites(Kind, {capacity: 4});
  return {sprites, ...handleOver(sprites.createSprite()!, sprites.createSprite()!)};
}

describe('createHandleClass()', () => {
  test('forwards accessors both ways', () => {
    const {first, host, handle} = setup();

    handle.x = 3;

    expect(first.x).toBe(3);
    expect(handle.x).toBe(3);
    expect(host.written).toHaveBeenCalledTimes(1);
  });

  test('forwards methods with their arguments', () => {
    const {first, host, handle} = setup();

    handle.setPosition(1, 2, 3);
    expect([first.x, first.y, first.z]).toEqual([1, 2, 3]);

    // a missing argument arrives as undefined, which the sprite's own setPosition() answers by keeping z
    handle.setPosition(4, 5);
    expect([first.x, first.y, first.z]).toEqual([4, 5, 3]);
    expect(host.written).toHaveBeenCalledTimes(2);
  });

  test('reads do not count as writes', () => {
    const {host, handle} = setup();

    void handle.x;

    expect(host.written).not.toHaveBeenCalled();
  });

  test('follows the sprite the host answers', () => {
    const {second, host, handle} = setup();
    host.sprite = second;

    handle.x = 7;

    expect(second.x).toBe(7);
    expect(handle.x).toBe(7);
  });

  test('reads through spriteOf() and writes through spriteToWrite(), which may refuse', () => {
    const {first, host, handle} = setup();
    first.x = 2;
    host.spriteToWrite.mockImplementation(() => {
      throw new Error('freed');
    });

    expect(handle.x).toBe(2);
    expect(() => {
      handle.x = 1;
    }).toThrow('freed');
    expect(() => handle.setPosition(1, 2, 3)).toThrow('freed');
    expect(first.x).toBe(2);
    expect(host.written).not.toHaveBeenCalled();
  });

  test('is alive at construction', () => {
    expect(setup().handle.alive).toBe(true);
  });

  test('takes the nearest definition of a name along the chain and keeps a getter read-only', () => {
    const far = {
      who: () => 'far',
      farOnly: () => 'far',
      get fixed() {
        return 1;
      },
      [Symbol('hidden')]: () => 'hidden',
    };
    const near = Object.create(far, {who: {value: () => 'near'}, constructor: {value: () => 'ctor'}});
    const sprite = Object.create(near) as typeof far;
    const {handle} = handleOver(sprite, sprite);

    expect(Object.getOwnPropertyNames(Object.getPrototypeOf(handle)).sort()).toEqual(['constructor', 'farOnly', 'fixed', 'who']);
    expect(Object.getOwnPropertySymbols(Object.getPrototypeOf(handle))).toEqual([]);
    expect(handle.who()).toBe('near');
    expect(handle.fixed).toBe(1);
    expect(() => {
      (handle as {fixed: number}).fixed = 2;
    }).toThrow(TypeError);
  });

  test('forwards a method of any number of parameters, with the sprite as this and the result back', () => {
    const proto: Record<string, (this: unknown, ...args: number[]) => unknown> = {};
    // 0 to 16 declared parameters and one source that declares 17
    for (let n = 0; n <= 17; n++) {
      const names = Array.from({length: n}, (_, i) => `p${i}`);
      // new Function() is the only way to build a function of a given arity
      proto[`m${n}`] = new Function(...names, 'return [this, ...arguments];') as never;
    }
    const sprite = Object.create(proto) as Record<string, (...args: number[]) => unknown>;
    const {handle, host} = handleOver(sprite, sprite);

    for (let n = 0; n <= 17; n++) {
      const args = Array.from({length: n}, (_, i) => i + 1);
      expect((handle as unknown as typeof sprite)[`m${n}`]!(...args)).toEqual([sprite, ...args]);
    }
    expect(host.written).toHaveBeenCalledTimes(18);
  });

  test('forwards every argument of a source with a default or a rest parameter', () => {
    class Source {
      withDefault(a: number, b = 10, c?: number) {
        return [a, b, c];
      }
      withRest(...values: number[]) {
        return values;
      }
      withParenDefault(a = (1 + 2) * 3, b?: number) {
        return [a, b];
      }
    }
    const sprite = new Source();
    const {handle, host} = handleOver(sprite, sprite);

    expect(handle.withDefault(1, 2, 3)).toEqual([1, 2, 3]);
    expect(handle.withDefault(1)).toEqual([1, 10, undefined]);
    expect(handle.withRest(1, 2, 3)).toEqual([1, 2, 3]);
    expect(handle.withParenDefault(undefined, 5)).toEqual([9, 5]);
    expect(host.written).toHaveBeenCalledTimes(4);
  });

  test('a handle class over the prototype of a handle class forwards every argument as well', () => {
    class Source {
      withRest(...values: number[]) {
        return values;
      }
      withDefault(a: number, b = 10) {
        return [a, b];
      }
    }
    const sprite = new Source();
    const inner = handleOver(sprite, sprite);
    const outer = handleOver(inner.handle, inner.handle);

    expect(outer.handle.withRest(1, 2, 3)).toEqual([1, 2, 3]);
    expect(outer.handle.withDefault(1, 2)).toEqual([1, 2]);
    expect(inner.host.written).toHaveBeenCalledTimes(2);
    expect(outer.host.written).toHaveBeenCalledTimes(2);
  });
});
