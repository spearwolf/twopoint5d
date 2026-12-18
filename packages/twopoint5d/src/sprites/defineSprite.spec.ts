import {add} from 'three/tsl';
import {describe, expect, expectTypeOf, test} from 'vitest';

import {voInitialize} from '../vertex-objects/constants.js';
import {getDescriptorOf} from '../vertex-objects/getDescriptorOf.js';
import type {VO} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {checkSpriteKind, defineSprite, type SpriteKindApiOf, type SpriteOf} from './defineSprite.js';
import {TexturedSpriteKind} from './presets.js';
import {QuadBase, type SpriteBase} from './SpriteBase.js';
import {ColorOrder, defineFeature, EmissionOrder, LocalOrder, type SpriteFeature} from './SpriteFeature.js';

const position = defineFeature<{x: number; y: number; z: number; setInstancePosition(x: number, y: number, z: number): void}>({
  name: 'instancePosition',
  attributes: {instancePosition: {components: ['x', 'y', 'z'], usage: 'dynamic'}},
  usageAliases: {position: ['instancePosition']},
  initialize() {
    this.setInstancePosition(0, 0, 0);
  },
});

const flat = defineFeature({
  name: 'flat',
  requires: ['instancePosition'],
  placement: (local, {attribute}) => add(local, attribute<'vec3'>('instancePosition')),
});

const tint = defineFeature<{
  r: number;
  g: number;
  b: number;
  a: number;
  setColorValues(r: number, g: number, b: number, a: number): void;
}>({
  name: 'tint',
  attributes: {color: {components: ['r', 'g', 'b', 'a'], setter: 'setColorValues', getter: false}},
  initialize() {
    this.setColorValues(1, 1, 1, 1);
  },
});

const localStage = (name: string, order: number) => defineFeature({name, local: {order, transform: (input) => input}});

const colorStage = (name: string, order: number) => defineFeature({name, color: {order, transform: (input) => input}});

describe('defineSprite()', () => {
  test('merges the attributes and methods of every feature into one instanced description', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat, tint]});

    expect(Object.keys(kind.description.attributes)).toEqual(['instancePosition', 'color']);
    expect(kind.description.vertexCount).toBeUndefined();
    expect(kind.base).toBe(QuadBase);
    expect(kind.features).toEqual([position, flat, tint]);
    expect(Object.isFrozen(kind)).toBe(true);
  });

  test('merges the usage aliases of the features', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat]});

    expect(kind.usageAliases).toEqual({position: ['instancePosition']});
  });

  test('takes a usage word named like a member of Object.prototype, and hands it out as a word of its own', () => {
    const words = defineFeature({
      name: 'words',
      attributes: {spin: {size: 1}},
      // a computed key: a literal __proto__ would set the prototype and test nothing
      usageAliases: {constructor: ['spin'], toString: ['spin'], ['__proto__']: ['spin']},
    });

    const kind = defineSprite({base: QuadBase, features: [position, flat, words]});

    expect(Object.hasOwn(kind.usageAliases, 'constructor')).toBe(true);
    expect(kind.usageAliases.constructor).toEqual(['spin']);
    expect(Object.hasOwn(kind.usageAliases, 'toString')).toBe(true);
    expect(kind.usageAliases.toString).toEqual(['spin']);
    expect(Object.hasOwn(kind.usageAliases, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(kind.usageAliases, '__proto__')?.value).toEqual(['spin']);
    expect(Object.getPrototypeOf(kind.usageAliases)).toBe(Object.prototype);
  });

  test('takes an attribute named like a member of Object.prototype that the base does not hold', () => {
    const named = defineFeature({name: 'named', attributes: {toString: {size: 1}, ['__proto__']: {size: 1}}});

    const kind = defineSprite({base: QuadBase, features: [position, flat, named]});

    expect(Object.hasOwn(kind.description.attributes, 'toString')).toBe(true);
    expect(Object.hasOwn(kind.description.attributes, '__proto__')).toBe(true);
  });

  test('takes a method named __proto__ as a method of its own, which the sprite handle carries', () => {
    const odd = function odd(this: object) {
      return 42;
    };
    // a computed key: a literal __proto__ would set the prototype and test nothing
    const named = defineFeature({name: 'named', methods: {['__proto__']: odd}});

    const kind = defineSprite({base: QuadBase, features: [position, flat, named]});

    const methods = kind.description.methods!;
    expect(Object.hasOwn(methods, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(methods, '__proto__')?.value).toBe(odd);
    expect(Object.getPrototypeOf(methods)).toBe(Object.prototype);
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    expect(Reflect.get(pool.createVO()!, '__proto__')).toBe(odd);
    pool.dispose();
  });

  test('runs the initialize() of every feature, in feature-list order, for every slot createVO() hands out', () => {
    const calls: string[] = [];
    const first = defineFeature({name: 'first', initialize: () => void calls.push('first')});
    const second = defineFeature({name: 'second', initialize: () => void calls.push('second')});
    const kind = defineSprite({base: QuadBase, features: [position, flat, first, second]});
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 2);

    pool.createVO();
    expect(calls).toEqual(['first', 'second']);

    pool.dispose();
  });

  test('gives a reused slot the neutral values of every feature again', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat, tint]});
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    const sprite = pool.createVO()!;
    sprite.setInstancePosition(1, 2, 3);
    sprite.setColorValues(0.5, 0.5, 0.5, 0.5);
    pool.freeVO(sprite);

    const again = pool.createVO()!;

    expect([again.x, again.y, again.z, again.r, again.g, again.b, again.a]).toEqual([0, 0, 0, 1, 1, 1, 1]);
    pool.dispose();
  });

  test('freeVO() moves every attribute of every feature with the last sprite', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat, tint]});
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 2);
    const first = pool.createVO()!;
    const last = pool.createVO()!;
    last.setInstancePosition(7, 8, 9);
    last.setColorValues(0.25, 0.5, 0.75, 1);

    pool.freeVO(first);
    const moved = pool.getVO(0)!;

    expect([moved.x, moved.y, moved.z, moved.r, moved.g, moved.b, moved.a]).toEqual([7, 8, 9, 0.25, 0.5, 0.75, 1]);
    pool.dispose();
  });

  test('builds one descriptor and one prototype for every pool of the kind', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat]});
    const a = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    const b = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);

    expect(b.descriptor).toBe(a.descriptor);
    expect(Object.getPrototypeOf(b.createVO())).toBe(Object.getPrototypeOf(a.createVO()));
    expect(getDescriptorOf(b.getVO(0)!)).toBe(a.descriptor);

    a.dispose();
    b.dispose();
  });

  test('puts nothing but the initialize hook on the base prototype', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat]});
    const prototype = kind.description.basePrototype!;

    expect(Object.getOwnPropertyNames(prototype)).toEqual([]);
    expect(typeof (prototype as Record<symbol, unknown>)[voInitialize]).toBe('function');
  });

  describe('the pipeline', () => {
    test('sorts the local and the color stages by their order', () => {
      const rotate = localStage('rotate', LocalOrder.Rotate);
      const scale = localStage('scale', LocalOrder.Scale);
      const fade = colorStage('fade', ColorOrder.Fade);
      const tintStage = colorStage('tintStage', ColorOrder.Tint);

      const kind = defineSprite({base: QuadBase, features: [position, flat, rotate, scale, fade, tintStage]});

      expect(kind.pipeline.local.map((f) => f.name)).toEqual(['scale', 'rotate']);
      expect(kind.pipeline.color.map((f) => f.name)).toEqual(['tintStage', 'fade']);
      expect(kind.pipeline.placement).toBe(flat);
      expect(kind.pipeline.frame).toBeUndefined();
      expect(kind.pipeline.colorSource).toBeUndefined();
      expect(Object.isFrozen(kind.pipeline.local)).toBe(true);
    });

    test('keeps the feature-list order for two stages of the same order', () => {
      const b = localStage('b', 250);
      const a = localStage('a', 250);

      const kind = defineSprite({base: QuadBase, features: [position, flat, b, a]});

      expect(kind.pipeline.local.map((f) => f.name)).toEqual(['b', 'a']);
    });

    test('sorts emission stages by order, ties in list order', () => {
      const emissionStage = (name: string, order: number) =>
        defineFeature({name, emission: {order, transform: (emission) => emission}});
      const pass = emissionStage('pass', EmissionOrder.Pass);
      const b = emissionStage('b', EmissionOrder.Base);
      const a = emissionStage('a', EmissionOrder.Base);

      const kind = defineSprite({base: QuadBase, features: [position, flat, pass, b, a]});

      expect(kind.pipeline.emission.map((f) => f.name)).toEqual(['b', 'a', 'pass']);
      expect(kind.pipeline.emissionSource).toBeUndefined();
    });
  });

  describe('refuses', () => {
    test('a kind without a placement', () => {
      expect(() => defineSprite({base: QuadBase, features: [position]})).toThrow(
        'defineSprite: no feature contributes a placement stage; a sprite kind holds exactly one — FlatPlacement, GroundPlacement, another flatPlacement(), BillboardPlacement, axisBillboardPlacement() or segmentPlacement()',
      );
    });

    test('two placements, two frames or two color sources, naming both features', () => {
      const other = defineFeature({name: 'other', placement: (local) => local});
      const frameA = defineFeature({
        name: 'frameA',
        frame: ({attribute}) => ({texCoords: attribute<'vec4'>('instancePosition')}),
      });
      const frameB = defineFeature({
        name: 'frameB',
        frame: ({attribute}) => ({texCoords: attribute<'vec4'>('instancePosition')}),
      });
      const sourceA = defineFeature({name: 'sourceA', colorSource: (frame) => frame.texCoords});
      const sourceB = defineFeature({name: 'sourceB', colorSource: (frame) => frame.texCoords});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, other]})).toThrow(
        'defineSprite: features "flat" and "other" each contribute a placement stage; a sprite takes at most one',
      );
      expect(() => defineSprite({base: QuadBase, features: [position, flat, frameA, frameB]})).toThrow(
        'defineSprite: features "frameA" and "frameB" each contribute a frame stage; a sprite takes at most one',
      );
      expect(() => defineSprite({base: QuadBase, features: [position, flat, sourceA, sourceB]})).toThrow(
        'defineSprite: features "sourceA" and "sourceB" each contribute a colorSource stage; a sprite takes at most one',
      );
    });

    test('refuses two features that each bring an emissionSource', () => {
      const glowA = defineFeature({name: 'glowA', emissionSource: (_frame, {color}) => color.rgb});
      const glowB = defineFeature({name: 'glowB', emissionSource: (_frame, {color}) => color.rgb});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, glowA, glowB]})).toThrow(
        'defineSprite: features "glowA" and "glowB" each contribute a emissionSource stage; a sprite takes at most one',
      );
    });

    test('two features of one name', () => {
      expect(() => defineSprite({base: QuadBase, features: [position, flat, position]})).toThrow(
        'defineSprite: two features are named "instancePosition"',
      );
    });

    test('escapes a quote in the name two features share', () => {
      const quiet = () => defineFeature({name: 'qu"iet'});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, quiet(), quiet()]})).toThrow(
        'defineSprite: two features are named "qu\\"iet"',
      );
    });

    test('two features of one name ask the checkKind of the first to say why, before the plain refusal', () => {
      const seen: string[][] = [];
      const form = (name: string, refuse: boolean) =>
        defineFeature({
          name,
          checkKind: ({features}) => {
            seen.push(features.map((feature) => feature.name));
            if (refuse) throw new Error('a kind takes one form of it');
          },
        });

      expect(() => defineSprite({base: QuadBase, features: [position, flat, form('form', true), form('form', false)]})).toThrow(
        'defineSprite: feature "form": a kind takes one form of it',
      );
      expect(() => defineSprite({base: QuadBase, features: [position, flat, form('quiet', false), form('quiet', true)]})).toThrow(
        'defineSprite: two features are named "quiet"',
      );
      expect(seen).toEqual([
        ['instancePosition', 'flat', 'form', 'form'],
        ['instancePosition', 'flat', 'quiet', 'quiet'],
      ]);
    });

    test('a feature whose requires the kind does not meet', () => {
      expect(() => defineSprite({base: QuadBase, features: [flat]})).toThrow(
        'defineSprite: feature "flat" requires feature "instancePosition", which this sprite kind does not hold',
      );
    });

    test('an attribute two features declare, naming both', () => {
      const again = defineFeature({name: 'again', attributes: {color: {size: 1}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, tint, again]})).toThrow(
        'defineSprite: features "tint" and "again" both declare the attribute "color"',
      );
    });

    test('an attribute named like an attribute of the base', () => {
      const uv = defineFeature({name: 'uvFeature', attributes: {uv: {size: 2}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, uv]})).toThrow(
        'defineSprite: feature "uvFeature" declares the attribute "uv", which the base "quad" holds already',
      );
    });

    test('a property of the sprite handle two features give it, naming both', () => {
      const clash = defineFeature({name: 'clash', methods: {setInstancePosition() {}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, clash]})).toThrow(
        'defineSprite: features "instancePosition" and "clash" both give the sprite the property "setInstancePosition"',
      );
    });

    test('a property one feature gives the sprite twice', () => {
      const twice = defineFeature({name: 'twice', attributes: {spin: {components: ['spin', 'speed']}}, methods: {speed() {}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, twice]})).toThrow(
        'defineSprite: feature "twice" gives the sprite the property "speed" twice',
      );
    });

    test('an attribute the vertex objects cannot lay out, naming the feature', () => {
      const wide = defineFeature({name: 'wide', attributes: {wide: {size: 5}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, wide]})).toThrow(
        /^defineSprite: feature "wide": VertexObjectDescriptor: attribute "wide" in buffer "static_float32" has a size of 5/,
      );
    });

    test('two features whose attributes name one buffer and disagree on its usage', () => {
      const a = defineFeature({name: 'a', attributes: {one: {size: 2, bufferName: 'shared'}}});
      const b = defineFeature({name: 'b', attributes: {two: {size: 2, bufferName: 'shared', usage: 'dynamic'}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, a, b]})).toThrow(
        /^defineSprite: the features do not fit into one sprite — attribute "one" of feature "a", attribute "two" of feature "b": VertexObjectDescriptor: buffer "shared"/,
      );
    });

    test('names the attributes of features that do not fit, a quote in their names escaped', () => {
      const a = defineFeature({name: 'a', attributes: {'o"ne': {size: 2, bufferName: 'shared'}}});
      const b = defineFeature({name: 'b', attributes: {'t"wo': {size: 2, bufferName: 'shared', usage: 'dynamic'}}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, a, b]})).toThrow(
        /^defineSprite: the features do not fit into one sprite — attribute "o\\"ne" of feature "a", attribute "t\\"wo" of feature "b": VertexObjectDescriptor: buffer "shared"/,
      );
    });

    test('a uniform, a texture or a usage alias two features declare, naming both', () => {
      const u1 = defineFeature({name: 'u1', uniforms: {time: 0}});
      const u2 = defineFeature({name: 'u2', uniforms: {time: 1}});
      const t1 = defineFeature({name: 't1', textures: {map: {}}});
      const t2 = defineFeature({name: 't2', textures: {map: {needsImage: true}}});
      const a2 = defineFeature({name: 'a2', attributes: {pos2: {size: 3}}, usageAliases: {position: ['pos2']}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, u1, u2]})).toThrow(
        'defineSprite: features "u1" and "u2" both declare the uniform "time"',
      );
      expect(() => defineSprite({base: QuadBase, features: [position, flat, t1, t2]})).toThrow(
        'defineSprite: features "t1" and "t2" both declare the texture "map"',
      );
      expect(() => defineSprite({base: QuadBase, features: [position, flat, a2]})).toThrow(
        'defineSprite: features "instancePosition" and "a2" both declare the usage alias "position"',
      );
    });

    test('a usage alias that names an attribute its feature does not declare', () => {
      const stray = defineFeature({name: 'stray', attributes: {spin: {size: 1}}, usageAliases: {turn: ['spinn']}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, stray]})).toThrow(
        'defineSprite: feature "stray" aliases "turn" to "spinn", which it does not declare',
      );
    });

    test('a usage alias of a feature that declares no attributes', () => {
      const bare = defineFeature({name: 'bare', usageAliases: {turn: ['spin']}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, bare]})).toThrow(
        'defineSprite: feature "bare" aliases "turn" to "spin", which it does not declare',
      );
    });

    test('refuses an alias to a name of Object.prototype the feature declares no attribute for', () => {
      const stray = defineFeature({name: 'stray', attributes: {spin: {size: 1}}, usageAliases: {w: ['toString']}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, stray]})).toThrow(
        'defineSprite: feature "stray" aliases "w" to "toString", which it does not declare',
      );
    });

    test('a usage alias named like an attribute of another feature', () => {
      const shadowing = defineFeature({name: 'shadowing', attributes: {spin: {size: 1}}, usageAliases: {color: ['spin']}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, tint, shadowing]})).toThrow(
        'defineSprite: feature "shadowing" declares the usage alias "color", which is an attribute of feature "tint"',
      );
    });

    test('takes a usage alias named like an attribute of its own feature — the word then names that attribute and the others', () => {
      const frame = defineFeature({
        name: 'frame',
        attributes: {texCoords: {size: 4}, texTrim: {size: 4}},
        usageAliases: {texCoords: ['texTrim']},
      });

      expect(defineSprite({base: QuadBase, features: [position, flat, frame]}).usageAliases).toEqual({
        position: ['instancePosition'],
        texCoords: ['texTrim'],
      });
    });

    test('lets a feature add attributes of its own to the word another feature names after its attribute, in any order', () => {
      const frame = defineFeature({
        name: 'frame',
        attributes: {texCoords: {size: 4}, texTrim: {size: 4}},
        usageAliases: {texCoords: ['texTrim']},
      });
      const border = defineFeature({name: 'border', attributes: {insets: {size: 4}}, usageAliases: {texCoords: ['insets']}});

      expect(defineSprite({base: QuadBase, features: [position, flat, frame, border]}).usageAliases).toEqual({
        position: ['instancePosition'],
        texCoords: ['texTrim', 'insets'],
      });
      expect(defineSprite({base: QuadBase, features: [position, flat, border, frame]}).usageAliases).toEqual({
        position: ['instancePosition'],
        texCoords: ['insets', 'texTrim'],
      });
      // without the feature of the attribute the word is the joining feature's own
      expect(defineSprite({base: QuadBase, features: [position, flat, border]}).usageAliases).toEqual({
        position: ['instancePosition'],
        texCoords: ['insets'],
      });
    });

    test('a uniform start value of the wrong shape', () => {
      const bad = defineFeature({name: 'bad', uniforms: {light: [1, 2, 3, 4, 5] as unknown as number}});

      expect(() => defineSprite({base: QuadBase, features: [position, flat, bad]})).toThrow(
        'defineSprite: feature "bad" starts the uniform "light" with [1, 2, 3, 4, 5]; a uniform takes a finite number, 2 to 4 finite numbers, or {value, shared}',
      );
    });

    test('a placement that declares textures', () => {
      const textured = defineFeature({name: 'textured', textures: {map: {}}, placement: (local) => local});

      expect(() => defineSprite({base: QuadBase, features: [position, textured]})).toThrow(
        'defineSprite: feature "textured" contributes the placement and declares textures; the placement runs always and cannot wait for a texture',
      );
    });

    test.each([
      [
        'a stage of no finite order',
        {name: 'odd', local: {order: Number.NaN, transform: (input: unknown) => input}},
        'defineSprite: the local stage of feature "odd" needs a finite order, got NaN',
      ],
      [
        'a texture declared with null',
        {name: 'odd', textures: {x: null}},
        'defineSprite: the texture "x" of feature "odd" is declared with null; a texture takes {} or {needsImage: true}',
      ],
      [
        'a method that is no function',
        {name: 'odd', methods: {go: 1}},
        'defineSprite: the method "go" of feature "odd" is no function, got 1',
      ],
      [
        'a colorSource that is no function',
        {name: 'odd', colorSource: 5},
        'defineSprite: the colorSource of feature "odd" is no function, got 5',
      ],
      ['null', null, 'defineSprite: a feature is an object with a name, got null'],
    ])(
      'a feature that never passed through defineFeature() as defineFeature() would, in its own name — %s',
      (_, feature, message) => {
        expect(() => defineSprite({base: QuadBase, features: [position, flat, feature as never]})).toThrow(TypeError);
        expect(() => defineSprite({base: QuadBase, features: [position, flat, feature as never]})).toThrow(message);
      },
    );

    test('options that are no object, a base that is none and features that are no list', () => {
      expect(() => defineSprite(undefined as never)).toThrow('defineSprite: takes {base, features}, got undefined');
      expect(() => defineSprite([QuadBase] as never)).toThrow('defineSprite: takes {base, features}, got [');
      expect(() => defineSprite({features: [position, flat]} as never)).toThrow(
        'defineSprite: the base is no sprite base, got undefined — QuadBase, gridBase() or a base of your own',
      );
      expect(() => defineSprite({base: {name: 'bare'}, features: [position, flat]} as never)).toThrow(
        'defineSprite: the base is no sprite base, got {name: "bare"} — QuadBase, gridBase() or a base of your own',
      );
      expect(() => defineSprite({base: QuadBase, features: 5} as never)).toThrow(
        'defineSprite: features is a list of features, got 5',
      );
      expect(() => defineSprite({base: QuadBase} as never)).toThrow(
        'defineSprite: features is a list of features, got undefined',
      );
      expect(() => defineSprite(null as never)).toThrow(TypeError);
    });

    test('keeps the order of the checks when a kind has two faults', () => {
      const flatBase: SpriteBase = {
        name: 'flatBase',
        description: {attributes: {position: {size: 2}, uv: {size: 2}}},
        defaultArgs: [],
      };
      const u1 = defineFeature({name: 'u1', uniforms: {time: 0}});
      const u2 = defineFeature({name: 'u2', uniforms: {time: 1}});

      // a malformed feature before the base contract
      expect(() => defineSprite({base: flatBase, features: [{name: 7} as never]})).toThrow(/^defineSprite: /);
      expect(() => defineSprite({base: flatBase, features: [{name: 7} as never]})).not.toThrow(/needs a position attribute/);
      // the base contract before the names
      expect(() => defineSprite({base: flatBase, features: [position, position]})).toThrow(/needs a position attribute/);
      // a missing placement before a duplicate uniform
      expect(() => defineSprite({base: QuadBase, features: [position, u1, u2]})).toThrow(/no feature contributes a placement/);
    });

    test('a base that breaks the contract', () => {
      const flatBase: SpriteBase = {
        name: 'flatBase',
        description: {attributes: {position: {size: 2}, uv: {size: 2}}},
        defaultArgs: [],
      };
      const noMake: SpriteBase = {
        name: 'noMake',
        description: {attributes: {position: {size: 3}, uv: {size: 2}}},
        defaultArgs: [],
      };
      const noUv: SpriteBase = {name: 'noUv', description: {attributes: {position: {size: 3}}}, defaultArgs: []};

      expect(() => defineSprite({base: flatBase, features: [position, flat]})).toThrow(
        'defineSprite: the base "flatBase" needs a position attribute of 3 values — the vertex in the local quad space',
      );
      expect(() => defineSprite({base: noUv, features: [position, flat]})).toThrow(
        'defineSprite: the base "noUv" needs a uv attribute of 2 values — where the vertex lies on the untrimmed sprite',
      );
      expect(() => defineSprite({base: noMake, features: [position, flat]})).toThrow(
        'defineSprite: the base "noMake" needs a make() on the basePrototype of its description',
      );
    });
  });

  test('types the sprite handle as the intersection of the feature apis (a type-level check)', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat, tint]});

    expectTypeOf<SpriteOf<typeof kind>>().toHaveProperty('setInstancePosition');
    expectTypeOf<SpriteOf<typeof kind>>().toHaveProperty('setColorValues');
    expectTypeOf<SpriteOf<typeof kind>>().toHaveProperty('x');
  });

  test('names the api of a kind, the sprite handle without its VO (a type-level check)', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat, tint]});

    expectTypeOf<SpriteKindApiOf<typeof kind>>().toHaveProperty('setInstancePosition');
    expectTypeOf<SpriteKindApiOf<typeof kind>>().toHaveProperty('setColorValues');
    expectTypeOf<SpriteOf<typeof kind>>().toEqualTypeOf<SpriteKindApiOf<typeof kind> & VO>();
    expectTypeOf<SpriteKindApiOf<string>>().toBeNever();
  });

  test('takes a feature list typed as SpriteFeature[]', () => {
    const features: SpriteFeature[] = [position, flat];

    const kind = defineSprite({base: QuadBase, features});

    expect(kind.features).toHaveLength(2);
  });

  test('freezes its description all the way down', () => {
    const kind = defineSprite({base: QuadBase, features: [position, flat, tint]});
    const color = kind.description.attributes['color'] as {components: string[]};

    expect(Object.isFrozen(kind.description)).toBe(true);
    expect(Object.isFrozen(kind.description.attributes)).toBe(true);
    expect(Object.isFrozen(kind.description.methods)).toBe(true);
    expect(Object.isFrozen(color)).toBe(true);
    expect(Object.isFrozen(color.components)).toBe(true);
    expect(() => {
      color.components.push('x');
    }).toThrow(TypeError);
    expect(() => {
      (kind.description.attributes as Record<string, unknown>)['extra'] = {size: 1};
    }).toThrow(TypeError);
  });

  test('leaves a feature that never passed through defineFeature() as its author wrote it', () => {
    const rawFeature: SpriteFeature = {name: 'raw', attributes: {weight: {size: 1}}};
    const kind = defineSprite({base: QuadBase, features: [position, flat, rawFeature]});

    expect(Object.isFrozen(rawFeature)).toBe(false);
    expect(Object.isFrozen(rawFeature.attributes)).toBe(false);
    expect(Object.isFrozen(rawFeature.attributes!['weight'])).toBe(false);
    expect(kind.description.attributes['weight']).not.toBe(rawFeature.attributes!['weight']);
    expect(kind.description.attributes['weight']).toEqual({size: 1});
  });

  describe('checkKind', () => {
    test('is called once with the base and the features of the kind, after the other checks', () => {
      const seen: {base: SpriteBase | undefined; names: string[]}[] = [];
      const watcher = defineFeature({
        name: 'watcher',
        checkKind: ({base, features}) => {
          seen.push({base, names: features.map(({name}) => name)});
        },
      });

      defineSprite({base: QuadBase, features: [position, flat, watcher]});
      expect(seen).toEqual([{base: QuadBase, names: ['instancePosition', 'flat', 'watcher']}]);

      expect(() => defineSprite({base: QuadBase, features: [watcher]})).toThrow(/no feature contributes a placement stage/);
      expect(seen).toHaveLength(1);
    });

    test('a throw is refused naming the feature, its message kept and the error as the cause', () => {
      const cause = new Error('needs the base gridBase({columns: 3, rows: 3}) — build the kind on it');
      const picky = defineFeature({
        name: 'picky',
        checkKind: () => {
          throw cause;
        },
      });

      let error: Error | undefined;
      try {
        defineSprite({base: QuadBase, features: [position, flat, picky]});
      } catch (thrown) {
        error = thrown as Error;
      }
      expect(error?.message).toBe(
        'defineSprite: feature "picky": needs the base gridBase({columns: 3, rows: 3}) — build the kind on it',
      );
      expect(error?.cause).toBe(cause);
    });

    test('a throw of something that is no Error is refused in its string form', () => {
      const picky = defineFeature({
        name: 'picky',
        checkKind: () => {
          throw 'needs a grid base';
        },
      });

      expect(() => defineSprite({base: QuadBase, features: [position, flat, picky]})).toThrow(
        'defineSprite: feature "picky": needs a grid base',
      );
    });

    test('a throw of a value that is neither an Error nor a string is refused with the value quoted', () => {
      const throwing = (value: unknown) =>
        defineFeature({
          name: 'picky',
          checkKind: () => {
            throw value;
          },
        });

      expect(() => defineSprite({base: QuadBase, features: [position, flat, throwing({code: 1})]})).toThrow(
        'defineSprite: feature "picky": {code: 1}',
      );
      expect(() => defineSprite({base: QuadBase, features: [position, flat, throwing(Object.create(null))]})).toThrow(
        'defineSprite: feature "picky": {}',
      );
    });
  });

  describe('checkSpriteKind()', () => {
    test('takes every kind out of defineSprite()', () => {
      const kind = defineSprite({base: QuadBase, features: [position, flat]});

      expect(() => checkSpriteKind(kind, 'Mine')).not.toThrow();
      expect(() => checkSpriteKind(TexturedSpriteKind, 'Mine')).not.toThrow();
    });

    test.each([
      ['undefined', undefined, 'undefined'],
      ['a number', 5, '5'],
      ['an empty object', {}, '{}'],
    ])('refuses %s in the words of its caller', (_, value, quoted) => {
      expect(() => checkSpriteKind(value, 'Mine')).toThrow(
        new TypeError(`Mine: the kind must be a sprite kind from defineSprite(), got ${quoted}`),
      );
    });

    test('refuses a copy of a kind and an object built on one, which ran none of the checks', () => {
      const kind = defineSprite({base: QuadBase, features: [position, flat]});
      const prefix = 'Mine: the kind must be a sprite kind from defineSprite(), got ';

      for (const copy of [{...kind}, Object.create(kind)]) {
        let thrown: unknown;
        try {
          checkSpriteKind(copy, 'Mine');
        } catch (error) {
          thrown = error;
        }
        expect(thrown).toBeInstanceOf(TypeError);
        expect((thrown as TypeError).message.startsWith(prefix)).toBe(true);
      }
    });
  });
});
