import type {Node} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {collectSpriteDeclarations} from '../spriteDeclarations.js';
import type {SpriteFrameContext, SpriteShaderContext} from '../SpriteFeature.js';
import {defineFeature} from '../SpriteFeature.js';
import {definePass} from './definePass.js';
import {originOf, resolvedUniformName, stageFeaturesOf} from './passUniformNames.js';

const node = (label: string) => label as unknown as Node<'vec4'>;

// answers the name of every uniform it is asked for, so that a stage shows what it read
const context = (): SpriteShaderContext =>
  ({
    uniform: (name: string) => name,
    sample: (name: string) => name,
    textureSize: (name: string) => name,
    frame: {texCoords: node('texCoords')},
  }) as unknown as SpriteShaderContext;

const read = (ctx: SpriteFrameContext, ...names: string[]) => names.map((name) => ctx.uniform(name));

const probe = defineFeature({
  name: 'probe',
  uniforms: {a: 1, b: [0, 1]},
  textures: {map: {}},
  frame: (ctx) => ({texCoords: read(ctx, 'a', 'b', 'c') as unknown as Node<'vec4'>}),
  frameStage: {order: 5, transform: (_frame, ctx) => ({texCoords: read(ctx, 'b', 'a') as unknown as Node<'vec4'>})},
  local: {order: 1, transform: (input, ctx) => read(ctx, 'a', 'c') as unknown as typeof input},
  mesh: {order: 2, transform: (input, ctx) => read(ctx, 'b') as unknown as typeof input},
  uv: {order: 4, transform: (input, ctx) => read(ctx, 'c', 'a') as unknown as typeof input},
  colorSource: (_frame, ctx) => read(ctx, 'a') as unknown as Node<'vec4'>,
  color: {order: 3, transform: (input, ctx) => read(ctx, 'a', 'b') as unknown as typeof input},
});

describe('stageFeaturesOf()', () => {
  test('lets a placement read through the renaming, also a uniform the feature reads but does not declare', () => {
    const facing = defineFeature({name: 'facing', placement: (_local, ctx) => read(ctx, 'a', 'z') as never});
    const pass = definePass({name: 'p', features: [probe, facing], uniformNames: {a: 'x'}});
    const [, copy] = stageFeaturesOf(pass);

    expect(copy!.placement!(undefined as never, context())).toEqual(['x', 'z']);
    expect(originOf(copy!)).toBe(facing);
  });

  test('answers the features of a pass without a renaming, or with an empty one, as they are', () => {
    const plain = definePass({name: 'plain', features: [probe]});
    const empty = definePass({name: 'empty', features: [probe], uniformNames: {}});

    expect(stageFeaturesOf(plain)).toBe(plain.features);
    expect(stageFeaturesOf(empty)).toBe(empty.features);
  });

  test('answers the same renamed copies for one pass on every call, and other copies for another pass', () => {
    const one = definePass({name: 'one', features: [probe], uniformNames: {a: 'x'}});
    const two = definePass({name: 'two', features: [probe], uniformNames: {a: 'x'}});

    expect(stageFeaturesOf(one)).toBe(stageFeaturesOf(one));
    expect(stageFeaturesOf(one)[0]).not.toBe(stageFeaturesOf(two)[0]);
    expect(Object.isFrozen(stageFeaturesOf(one))).toBe(true);
    expect(originOf(stageFeaturesOf(one)[0]!)).toBe(probe);
    expect(originOf(probe)).toBe(probe);
  });

  test('declares the uniforms under the new names and lets every stage read through the renaming', () => {
    const pass = definePass({name: 'p', features: [probe], uniformNames: {a: 'x', b: 'y'}});
    const [copy] = stageFeaturesOf(pass);
    const ctx = context();

    expect(copy!.uniforms).toEqual({x: 1, y: [0, 1]});
    expect(copy!.textures).toBe(probe.textures);
    expect(copy!.frame!(ctx).texCoords).toEqual(['x', 'y', 'c']);
    expect(copy!.local!.transform('in' as never, ctx)).toEqual(['x', 'c']);
    expect(copy!.mesh!.transform('in' as never, ctx)).toEqual(['y']);
    expect(copy!.colorSource!(ctx.frame, ctx)).toEqual(['x']);
    expect(copy!.color!.transform('in' as never, ctx)).toEqual(['x', 'y']);
    expect(copy!.local!.order).toBe(1);
    expect(copy!.frameStage!.transform(ctx.frame, ctx).texCoords).toEqual(['y', 'x']);
    expect(copy!.frameStage!.order).toBe(5);
    expect(copy!.uv!.transform('in' as never, ctx)).toEqual(['c', 'x']);
    expect(copy!.uv!.order).toBe(4);
  });

  test('lets the emission source and the emission stages read through the renaming, with the color of the context', () => {
    const glow = defineFeature({
      name: 'glow',
      uniforms: {a: 1},
      emissionSource: (_frame, ctx) => [...read(ctx, 'a'), ctx.color] as never,
      emission: {order: 7, transform: (_input, ctx) => [...read(ctx, 'a', 'c'), ctx.color] as never},
    });
    const [copy] = stageFeaturesOf(definePass({name: 'p', features: [glow], uniformNames: {a: 'x'}}));
    const ctx = {...context(), color: node('color')} as never;

    expect(copy!.emissionSource!((ctx as SpriteShaderContext).frame, ctx)).toEqual(['x', 'color']);
    expect(copy!.emission!.transform('in' as never, ctx)).toEqual(['x', 'c', 'color']);
    expect(copy!.emission!.order).toBe(7);
  });

  test('hands the uv of the context on unread: a stage of a renamed copy that does not read it builds no uv', () => {
    let reads = 0;
    const lazy = Object.defineProperty({...context()}, 'uv', {
      enumerable: true,
      get: () => {
        reads++;
        return node('uv');
      },
    }) as SpriteShaderContext;
    const pass = definePass({name: 'p', features: [probe], uniformNames: {a: 'x'}});
    const [copy] = stageFeaturesOf(pass);
    const reader = defineFeature({name: 'reader', color: {order: 1, transform: (_input, ctx) => ctx.uv as never}});
    const [readerCopy] = stageFeaturesOf(definePass({name: 'q', features: [reader, probe], uniformNames: {a: 'x'}}));

    copy!.color!.transform('in' as never, lazy);
    expect(reads).toBe(0);
    expect(readerCopy!.color!.transform('in' as never, lazy)).toBe('uv');
    expect(reads).toBe(1);
  });

  test('leaves a feature without stages and uniforms alone but for the copy', () => {
    const bare = defineFeature({name: 'bare', uniforms: {a: 1}});
    const plain = defineFeature({name: 'plain'});
    const [copy, plainCopy] = stageFeaturesOf(definePass({name: 'p', features: [bare, plain], uniformNames: {a: 'x'}}));

    expect(copy!.uniforms).toEqual({x: 1});
    expect(copy!.frame).toBeUndefined();
    expect(copy!.frameStage).toBeUndefined();
    expect(copy!.uv).toBeUndefined();
    expect(copy!.color).toBeUndefined();
    expect(plainCopy!.uniforms).toBeUndefined();
    expect(originOf(plainCopy!)).toBe(plain);
  });
});

describe('resolvedUniformName()', () => {
  test('answers the name in the pass, or the declared name', () => {
    const pass = definePass({name: 'p', features: [probe], uniformNames: {a: 'x'}});

    expect(resolvedUniformName(pass, 'a')).toBe('x');
    expect(resolvedUniformName(pass, 'b')).toBe('b');
    expect(resolvedUniformName(definePass({name: 'q', features: [probe]}), 'a')).toBe('a');
  });
});

describe('collectSpriteDeclarations() with renamed copies', () => {
  test('declares a texture once for a feature and its copy, and the uniforms of both', () => {
    const [copy] = stageFeaturesOf(definePass({name: 'p', features: [probe], uniformNames: {a: 'x'}}));
    const {uniforms, textures} = collectSpriteDeclarations([probe, copy!], 'test');

    expect([...uniforms.keys()]).toEqual(['a', 'b', 'x']);
    expect([...textures.keys()]).toEqual(['map']);
  });

  test('refuses two copies of one feature that rename two different uniforms to one name', () => {
    const [one] = stageFeaturesOf(definePass({name: 'one', features: [probe], uniformNames: {a: 'x'}}));
    const [two] = stageFeaturesOf(definePass({name: 'two', features: [probe], uniformNames: {b: 'x'}}));

    expect(() => collectSpriteDeclarations([one!, two!], 'test')).toThrow(
      'test: features "probe" and "probe" both declare the uniform "x"',
    );
  });

  test('declares a uniform once for two copies of one feature that rename it alike', () => {
    const [one] = stageFeaturesOf(definePass({name: 'one', features: [probe], uniformNames: {a: 'x'}}));
    const [two] = stageFeaturesOf(definePass({name: 'two', features: [probe], uniformNames: {a: 'x', b: 'y'}}));
    const {uniforms} = collectSpriteDeclarations([probe, one!, two!], 'test');

    expect([...uniforms.keys()]).toEqual(['a', 'b', 'x', 'y']);
  });
});

describe('a renaming and the members of Object.prototype', () => {
  test('resolves no prototype key: a stage and resolvedUniformName() read "constructor" as itself', () => {
    const proto = defineFeature({
      name: 'proto',
      uniforms: {a: 1},
      local: {order: 1, transform: (input, ctx) => read(ctx, 'a', 'constructor') as unknown as typeof input},
    });
    const pass = definePass({name: 'p', features: [proto], uniformNames: {a: 'x'}});
    const [copy] = stageFeaturesOf(pass);

    expect(copy!.local!.transform('in' as never, context())).toEqual(['x', 'constructor']);
    expect(resolvedUniformName(pass, 'toString')).toBe('toString');
  });
});
