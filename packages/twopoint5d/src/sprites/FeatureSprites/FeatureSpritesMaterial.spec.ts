import {getEffectsCount, getSignalsCount} from '@spearwolf/signalize';
import {add, float, modelViewMatrix, mrt, mul, output, vec3, vec4} from 'three/tsl';
import type {MeshBasicMaterial, MRTNode, Node, NodeBuilder, VaryingNode} from 'three/webgpu';
import {AdditiveBlending, DoubleSide, NearestFilter, NodeMaterial, NoColorSpace, SRGBColorSpace, Texture} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';

import {attributeNamesOf, evaluateNode, nodesOf, operatorOf, samplesTexture, textureNodesOf} from '../../testing/spriteGraph.js';
import {defineSprite} from '../defineSprite.js';
import {AtlasFrame} from '../features/AtlasFrame.js';
import {AxisBillboardPlacement, axisBillboardPlacement} from '../features/AxisBillboardPlacement.js';
import {BillboardPlacement} from '../features/BillboardPlacement.js';
import {Emissive, EmissiveMap} from '../features/Emissive.js';
import {FlatPlacement, flatPlacement, GroundPlacement} from '../features/FlatPlacement.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {Orientation} from '../features/Orientation.js';
import {QuadSize} from '../features/QuadSize.js';
import {Rotation} from '../features/Rotation.js';
import {TextureColor} from '../features/TextureColor.js';
import {Tint} from '../features/Tint.js';
import {Yaw} from '../features/Yaw.js';
import {QuadBase} from '../SpriteBase.js';
import {definePass} from '../passes/definePass.js';
import {LightFacingPlacement} from '../passes/LightFacingPlacement.js';
import {ShadowPass} from '../passes/passPresets.js';
import {FeatureSprites} from './FeatureSprites.js';
import {ColorOrder, defineFeature, EmissionOrder, type SpriteFeature} from '../SpriteFeature.js';
import {SpriteResources} from './SpriteResources.js';
import {FeatureSpritesMaterial} from './FeatureSpritesMaterial.js';

const TexturedKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Rotation, AtlasFrame, TextureColor, Tint],
});
const PlainKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize]});

const calls: string[] = [];
const recorder = (name: string, slot: 'local' | 'mesh' | 'color', order: number): SpriteFeature =>
  defineFeature({
    name,
    [slot]: {
      order,
      transform: (input: Node) => {
        calls.push(name);
        return input;
      },
    },
  } as unknown as SpriteFeature);
// a recorder that declares a texture of its own and so waits for it
const waiting = (name: string, slot: 'local' | 'mesh' | 'color', order: number): SpriteFeature =>
  defineFeature({...recorder(name, slot, order), textures: {[`${name}Map`]: {}}});
const recordingPlacement = defineFeature({
  name: 'recordingPlacement',
  requires: ['instancePosition'],
  placement: (local, {attribute}) => {
    calls.push('placement');
    return add(local, attribute<'vec3'>('instancePosition'));
  },
});

// a frame feature that waits for the image of a lookup texture, as AnimatedFrames does
const lookupFrame = defineFeature({
  name: 'lookupFrame',
  textures: {lookup: {needsImage: true}},
  frame: ({sample, attribute}) => {
    const texel = sample('lookup', attribute<'vec2'>('uv'));
    return {texCoords: texel, trim: texel};
  },
});
const LookupKind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, lookupFrame, TextureColor]});

const withImage = (width = 4, height = 4) => {
  const texture = new Texture();
  texture.image = {width, height} as unknown as HTMLImageElement;
  return texture;
};

describe('FeatureSpritesMaterial', () => {
  afterEach(() => {
    calls.length = 0;
  });

  test('takes a kind and its parameters, no three.js material and no texture (a type-level check)', () => {
    const withMaterial = (material: MeshBasicMaterial) =>
      // @ts-expect-error the parameters of a FeatureSpritesMaterial only
      new FeatureSpritesMaterial(TexturedKind, material);
    const withTexture = (texture: Texture) =>
      // @ts-expect-error the parameters of a FeatureSpritesMaterial only
      new FeatureSpritesMaterial(TexturedKind, texture);
    void withMaterial;
    void withTexture;
  });

  describe('parameters', () => {
    test('applies the three.js material parameters it is given', () => {
      const material = new FeatureSpritesMaterial(TexturedKind, {
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });

      expect([material.transparent, material.depthWrite, material.blending]).toEqual([true, false, AdditiveBlending]);
      material.dispose();
    });

    test('keeps its own options apart from them', () => {
      const warn = vi.spyOn(console, 'warn');
      const colorMap = new Texture();

      const material = new FeatureSpritesMaterial(TexturedKind, {
        name: 'sprites',
        textures: {colorMap},
        uniforms: {},
        transparent: true,
      });

      expect(material.name).toBe('sprites');
      expect(material.getTexture('colorMap')).toBe(colorMap);
      expect(material.transparent).toBe(true);
      expect(warn).not.toHaveBeenCalled();
      expect(material.isFeatureSpritesMaterial).toBe(true);
      expect(material.kind).toBe(TexturedKind);
      material.dispose();
    });

    test('is named twopoint5d.FeatureSpritesMaterial without a name', () => {
      const material = new FeatureSpritesMaterial(PlainKind);

      expect(material.name).toBe('twopoint5d.FeatureSpritesMaterial');
      material.dispose();
    });

    test('drops fully transparent texels by default, and leaves the alpha test to an alphaTest it is given', () => {
      const byDefault = new FeatureSpritesMaterial(TexturedKind);
      const withAlphaTest = new FeatureSpritesMaterial(TexturedKind, {alphaTest: 0.5});

      expect(byDefault.alphaTestNode).not.toBeNull();
      expect(withAlphaTest.alphaTest).toBe(0.5);
      expect(withAlphaTest.alphaTestNode).toBeNull();
      byDefault.dispose();
      withAlphaTest.dispose();
    });

    test('refuses resources together with textures or uniforms', () => {
      const resources = new SpriteResources(TexturedKind.features);
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(TexturedKind, {resources, textures: {colorMap: new Texture()}})).toThrow(
        'FeatureSpritesMaterial: textures and uniforms belong to the resources handed in',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
      resources.dispose();
    });

    test('refuses resources that miss a declaration of the kind', () => {
      const resources = new SpriteResources(PlainKind.features);
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(TexturedKind, {resources})).toThrow(
        'FeatureSpritesMaterial: the resources handed in lack what feature "textureColor" declares',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
      expect(resources.isDisposed).toBe(false);
      resources.dispose();
    });

    test('refuses resources that have been disposed', () => {
      const resources = new SpriteResources(TexturedKind.features);
      resources.dispose();
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(TexturedKind, {resources})).toThrow(
        new TypeError('FeatureSpritesMaterial: the resources handed in have been disposed'),
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });
  });

  describe('refuses', () => {
    test.each([
      ['undefined', undefined, 'undefined'],
      ['a number', 5, '5'],
      ['an empty object', {}, '{}'],
    ])('a kind that is %s and builds nothing', (_label, value, quoted) => {
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(value as never)).toThrow(
        new TypeError(`FeatureSpritesMaterial: the kind must be a sprite kind from defineSprite(), got ${quoted}`),
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('a copy of a kind, which ran none of the checks of defineSprite(), and builds nothing', () => {
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial({...TexturedKind})).toThrow(
        /^FeatureSpritesMaterial: the kind must be a sprite kind from defineSprite\(\), got \{/,
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test.each([
      ['options that are null', null, 'the options must be an object, got null'],
      ['options that are a number', 5, 'the options must be an object, got 5'],
      ['options that are a string', 'x', 'the options must be an object, got "x"'],
      ['options that are an array', [], 'the options must be an object, got []'],
      ['resources that are a number', {resources: 5}, 'resources must be a SpriteResources, got 5'],
      ['resources that are a plain object', {resources: {}}, 'resources must be a SpriteResources, got {}'],
      ['textures that are a number', {textures: 5}, 'textures must be an object of textures by name, got 5'],
      ['uniforms that are a string', {uniforms: 'ab'}, 'uniforms must be an object of values by name, got "ab"'],
    ])('%s and builds nothing', (_label, options, message) => {
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(TexturedKind, options as never)).toThrow(
        new TypeError(`FeatureSpritesMaterial: ${message}`),
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });
  });

  describe('the position graph', () => {
    test('adds the instance position last, flat by default', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      const position = operatorOf(material.positionNode);
      expect(position.op).toBe('+');
      expect(attributeNamesOf(position.bNode as Node)).toEqual(['instancePosition']);
      expect(material.placement).toBe(FlatPlacement);
      material.dispose();
    });

    test('reads the base position and uv, the trim, the size and the rotation', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(new Set(attributeNamesOf(material.positionNode!))).toEqual(
        new Set(['position', 'uv', 'texTrim', 'quadSize', 'rotation', 'instancePosition']),
      );
      material.dispose();
    });

    test('shifts nothing without a frame that has trim margins', () => {
      const material = new FeatureSpritesMaterial(PlainKind);

      expect(attributeNamesOf(material.positionNode!)).not.toContain('uv');
      material.dispose();
    });

    test('runs the local stages by order, then the placement, then the mesh stages by order', () => {
      const kind = defineSprite({
        base: QuadBase,
        features: [
          InstancePosition,
          recordingPlacement,
          recorder('mesh2', 'mesh', 300),
          recorder('local2', 'local', 400),
          recorder('mesh1', 'mesh', 100),
          recorder('local1', 'local', 200),
        ],
      });

      const material = new FeatureSpritesMaterial(kind);

      expect(calls).toEqual(['local1', 'local2', 'placement', 'mesh1', 'mesh2']);
      material.dispose();
    });

    test('leaves out a local, a mesh or a color stage until the texture it declares is set', () => {
      const kind = defineSprite({
        base: QuadBase,
        features: [
          InstancePosition,
          recordingPlacement,
          waiting('wobble', 'local', 300),
          waiting('mirror', 'mesh', 300),
          waiting('mask', 'color', 150),
        ],
      });
      const material = new FeatureSpritesMaterial(kind);

      expect(calls).toEqual(['placement']);
      for (const [textureName, rebuilt] of [
        ['wobbleMap', ['wobble', 'placement']],
        ['mirrorMap', ['wobble', 'placement', 'mirror']],
        ['maskMap', ['mask']],
      ] as const) {
        calls.length = 0;
        material.setTexture(textureName, new Texture());
        expect(calls, textureName).toEqual(rebuilt);
      }
      material.dispose();
    });

    test('throws, naming the feature and the attribute, for a stage that reads an attribute the kind does not hold', () => {
      const typo = defineFeature({
        name: 'typo',
        local: {order: 250, transform: (p, {attribute}) => add(p, attribute<'vec3'>('instancePositon'))},
      });
      const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, typo]});
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(kind)).toThrow(
        'FeatureSpritesMaterial: feature "typo" reads the attribute "instancePositon", which the sprite kind does not hold',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('throws for a frame stage that reads an attribute the kind does not hold, and leaves nothing behind', () => {
      const typo = defineFeature({name: 'typoFrame', frame: ({attribute}) => ({texCoords: attribute<'vec4'>('texCoord')})});
      const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, typo]});
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(kind)).toThrow(
        'FeatureSpritesMaterial: feature "typoFrame" reads the attribute "texCoord", which the sprite kind does not hold',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('throws for a stage that reads a uniform no feature declares, or samples a texture of another feature', () => {
      const uniformReader = defineFeature({
        name: 'uniformReader',
        local: {order: 250, transform: (p, {uniform}) => add(p, uniform<'vec3'>('wind'))},
      });
      const sampler = defineFeature({
        name: 'sampler',
        color: {order: 250, transform: (_color, {sample, attribute}) => sample('colorMap', attribute<'vec2'>('uv'))},
      });
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(
        () =>
          new FeatureSpritesMaterial(defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, uniformReader]})),
      ).toThrow(
        'FeatureSpritesMaterial: feature "uniformReader" reads the uniform "wind", which no feature of these sprites declares',
      );
      expect(
        () =>
          new FeatureSpritesMaterial(
            defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, TextureColor, sampler]}),
          ),
      ).toThrow('FeatureSpritesMaterial: feature "sampler" reads the texture "colorMap", which it does not declare');
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('refuses a read of a texture named like a member of Object.prototype that the feature does not declare', () => {
      // the feature declares a texture of its own, set below, so that it is active and its stage runs
      const sampler = defineFeature({
        name: 'sampler',
        textures: {ownMap: {}},
        color: {order: 250, transform: (_color, {sample, attribute}) => sample('toString', attribute<'vec2'>('uv'))},
      });
      const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, sampler]});
      const ownMap = new Texture();
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(kind, {textures: {ownMap}})).toThrow(
        'FeatureSpritesMaterial: feature "sampler" reads the texture "toString", which it does not declare',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
      ownMap.dispose();
    });
  });

  describe('the placement', () => {
    test('builds a billboard graph once BillboardPlacement is set, and a flat one again after', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);
      const {positionNode, version} = material;

      material.placement = BillboardPlacement;

      expect(material.positionNode).not.toBe(positionNode);
      expect(material.version).toBeGreaterThan(version);
      expect(attributeNamesOf(operatorOf(material.positionNode).aNode as Node)).toEqual(['instancePosition']);
      material.placement = FlatPlacement;
      expect(attributeNamesOf(operatorOf(material.positionNode).bNode as Node)).toEqual(['instancePosition']);
      material.dispose();
    });

    test('swaps an axis billboard for a flat placement and a spherical billboard and back', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);
      const readsTheView = () => [...nodesOf(material.positionNode!)].some((node) => node === modelViewMatrix);

      material.placement = AxisBillboardPlacement;
      expect([material.placement, readsTheView()]).toEqual([AxisBillboardPlacement, true]);
      material.placement = BillboardPlacement;
      expect(material.placement).toBe(BillboardPlacement);
      material.placement = axisBillboardPlacement({axis: 'z'});
      expect(material.placement).toBe(axisBillboardPlacement({axis: 'z'}));
      material.placement = FlatPlacement;
      expect([material.placement, readsTheView()]).toEqual([FlatPlacement, false]);
      material.dispose();
    });

    test('the shadow of axis billboards turns them to the light, whatever their placement', () => {
      const AxisKind = defineSprite({base: QuadBase, features: [InstancePosition, AxisBillboardPlacement, QuadSize]});
      const sprites = new FeatureSprites(AxisKind, {passes: [ShadowPass]});

      expect(sprites.placement).toBe(AxisBillboardPlacement);
      expect(sprites.passes['shadow']!.material.placement).toBe(LightFacingPlacement);
      sprites.placement = FlatPlacement;
      expect(sprites.passes['shadow']!.material.placement).toBe(LightFacingPlacement);
      sprites.dispose();
    });

    test('starts with the placement it is given', () => {
      const material = new FeatureSpritesMaterial(TexturedKind, {placement: BillboardPlacement});

      expect(material.placement).toBe(BillboardPlacement);
      material.dispose();
    });

    test('builds nothing for a write of the placement it holds', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);
      const {positionNode, version} = material;

      material.placement = FlatPlacement;

      expect([material.positionNode, material.version]).toEqual([positionNode, version]);
      material.dispose();
    });

    test('refuses a feature without a placement stage', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(() => {
        material.placement = Tint;
      }).toThrow('FeatureSpritesMaterial: feature "tint" contributes no placement stage and cannot stand in for "flatPlacement"');
      expect(material.placement).toBe(FlatPlacement);
      material.dispose();
    });

    test('refuses a placement that brings more than its stage, naming both features', () => {
      const heavy = defineFeature({name: 'heavy', attributes: {lift: {size: 1}}, placement: (local) => local});
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(() => {
        material.placement = heavy;
      }).toThrow(
        'FeatureSpritesMaterial: feature "heavy" brings attributes besides its placement stage; the sprites were built without them, so it cannot stand in for "flatPlacement"',
      );
      material.dispose();
    });

    test('refuses a malformed feature as defineFeature() would, and keeps its placement', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(() => {
        material.placement = {name: 'odd', placement: 5} as never;
      }).toThrow(new TypeError('FeatureSpritesMaterial: the placement of feature "odd" is no function, got 5'));
      expect(material.placement).toBe(FlatPlacement);
      material.dispose();
    });

    test('refuses a placement whose requires the kind does not meet', () => {
      const anchored = defineFeature({name: 'anchored', requires: ['anchor'], placement: (local) => local});
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(() => {
        material.placement = anchored;
      }).toThrow('FeatureSpritesMaterial: feature "anchored" requires feature "anchor", which the sprite kind does not hold');
      material.dispose();
    });

    test('swaps a turned placement for a plain one and back, and lays the sprites on the ground', () => {
      const YawPlacement = flatPlacement({orientation: 'yaw'});
      const kind = defineSprite({base: QuadBase, features: [InstancePosition, YawPlacement, Yaw]});
      const material = new FeatureSpritesMaterial(kind);
      expect(attributeNamesOf(material.positionNode!)).toEqual(['instancePosition', 'position', 'yaw']);

      material.placement = FlatPlacement;
      expect(attributeNamesOf(material.positionNode!)).toEqual(['instancePosition', 'position']);
      material.placement = GroundPlacement;
      expect(material.placement).toBe(GroundPlacement);
      material.placement = YawPlacement;
      expect(attributeNamesOf(material.positionNode!)).toEqual(['instancePosition', 'position', 'yaw']);
      material.dispose();
    });

    test('swaps the yaw for the quaternion on a kind that holds both', () => {
      const QuaternionPlacement = flatPlacement({plane: 'xz', orientation: 'quaternion'});
      const kind = defineSprite({
        base: QuadBase,
        features: [InstancePosition, flatPlacement({orientation: 'yaw'}), Yaw, Orientation],
      });
      const material = new FeatureSpritesMaterial(kind);

      material.placement = QuaternionPlacement;
      expect(material.placement).toBe(QuaternionPlacement);
      expect(attributeNamesOf(material.positionNode!)).toEqual(['instancePosition', 'orientation', 'position']);
      material.dispose();
    });

    test('refuses a turned placement for a kind without the feature of its turn', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(() => {
        material.placement = flatPlacement({orientation: 'yaw'});
      }).toThrow(
        'FeatureSpritesMaterial: feature "flatPlacement+yaw" requires feature "yaw", which the sprite kind does not hold',
      );
      expect(() => {
        material.placement = flatPlacement({orientation: 'quaternion'});
      }).toThrow(
        'FeatureSpritesMaterial: feature "flatPlacement+quaternion" requires feature "orientation", which the sprite kind does not hold',
      );
      expect(material.placement).toBe(FlatPlacement);
      material.dispose();
    });

    test('takes a placement that requires nothing', () => {
      const lifted = defineFeature({name: 'lifted', placement: (local) => add(local, vec3(0, 0, 1))});
      const material = new FeatureSpritesMaterial(TexturedKind);
      const {positionNode} = material;

      material.placement = lifted;

      expect(material.placement).toBe(lifted);
      expect(material.positionNode).not.toBe(positionNode);
      material.dispose();
    });

    test('takes the placement of the kind back even though it brings more', () => {
      const own = defineFeature({name: 'own', attributes: {lift: {size: 1}}, placement: (local) => local});
      const kind = defineSprite({base: QuadBase, features: [InstancePosition, own]});
      const material = new FeatureSpritesMaterial(kind);

      material.placement = BillboardPlacement;
      expect(() => {
        material.placement = own;
      }).not.toThrow();
      expect(material.placement).toBe(own);
      material.dispose();
    });

    test('refuses a placement option the same way and leaves nothing behind', () => {
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(TexturedKind, {placement: Tint})).toThrow(
        'FeatureSpritesMaterial: feature "tint" contributes no placement stage and cannot stand in for "flatPlacement"',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('keeps its last value for a write after dispose(), and builds nothing', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);
      const {positionNode, version} = material;
      material.dispose();

      expect(() => {
        material.placement = BillboardPlacement;
      }).not.toThrow();

      expect([material.positionNode, material.version]).toEqual([positionNode, version]);
    });
  });

  describe('the color graph', () => {
    test('tints a flat grey by the sprite color while there is no colorMap', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      const color = operatorOf(material.colorNode);
      expect(color.op).toBe('*');
      expect(textureNodesOf(material.colorNode!)).toEqual([]);
      expect(attributeNamesOf(color.bNode as Node)).toEqual(['color']);
      material.dispose();
    });

    test('draws flat grey without a color source and without a tint', () => {
      const material = new FeatureSpritesMaterial(PlainKind);

      expect(textureNodesOf(material.colorNode!)).toEqual([]);
      expect(attributeNamesOf(material.colorNode!)).toEqual([]);
      material.dispose();
    });

    test('samples the colorMap once one is set, through a varying, still tinted', () => {
      const colorMap = new Texture();
      const material = new FeatureSpritesMaterial(TexturedKind);
      const {colorNode, version} = material;

      material.setTexture('colorMap', colorMap);

      expect(material.colorNode).not.toBe(colorNode);
      expect(material.version).toBeGreaterThan(version);
      const [sample] = textureNodesOf(material.colorNode!);
      expect(sample!.value).toBe(colorMap);
      expect((sample!.uvNode as unknown as VaryingNode<unknown>).isVaryingNode).toBe(true);
      expect(attributeNamesOf(material.colorNode!)).toContain('color');
      material.dispose();
    });

    test('runs the color stages by order', () => {
      const kind = defineSprite({
        base: QuadBase,
        features: [InstancePosition, FlatPlacement, recorder('late', 'color', 300), recorder('early', 'color', 100)],
      });

      const material = new FeatureSpritesMaterial(kind);

      expect(calls).toEqual(['early', 'late']);
      material.dispose();
    });
  });

  describe('the emission', () => {
    const constant = (r: number, g: number, b: number, a: number) => vec4(r, g, b, a) as unknown as Node<'vec4'>;
    const flatColor = (value: Node<'vec4'>) => defineFeature({name: 'flatColor', colorSource: () => value});
    // answers the color it is handed, doubled
    const doubling = defineFeature({name: 'doubling', emissionSource: (_frame, {color}) => mul(color.rgb, 2)});
    const kindOf = (...features: SpriteFeature[]) =>
      defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, ...features]});

    // the mrtNode a build of the material sees, under an MRT of the renderer or without one
    const mrtOfBuild = (material: FeatureSpritesMaterial, underMRT: boolean): MRTNode | null => {
      let seen: MRTNode | null = null;
      const setup = vi.spyOn(NodeMaterial.prototype, 'setup').mockImplementation(function (this: NodeMaterial) {
        seen = this.mrtNode;
      });
      try {
        material.setup({renderer: {getMRT: () => (underMRT ? mrt({output}) : null)}} as unknown as NodeBuilder);
      } finally {
        setup.mockRestore();
      }
      return seen;
    };
    const emissiveOf = (material: FeatureSpritesMaterial): number[] => {
      const node = mrtOfBuild(material, true)?.get('emissive');
      if (node == null) throw new Error('the build sees no emissive output');
      return evaluateNode(node, material) as number[];
    };

    test('leaves mrtNode null for a kind without an emission source', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(material.mrtNode).toBeNull();
      expect(mrtOfBuild(material, true)).toBeNull();
      expect(mrtOfBuild(material, false)).toBeNull();
      material.dispose();
    });

    test('sets an mrtNode with an emissive output for a kind with one, under an MRT of the renderer only', () => {
      const material = new FeatureSpritesMaterial(kindOf(flatColor(constant(0.25, 0.5, 0.75, 0.5)), doubling));

      // the emission straight, the coverage beside it: the doubled color and its alpha
      expect(emissiveOf(material)).toEqual([0.5, 1, 1.5, 0.5]);
      expect(mrtOfBuild(material, true)!.has('output')).toBe(false);
      expect(mrtOfBuild(material, false)).toBeNull();
      // the mrtNode reaches the build alone and is taken back after it
      expect(material.mrtNode).toBeNull();
      material.dispose();
    });

    test('leaves an mrtNode of its own to a build of a kind without an emission source', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);
      const own = mrt({output});
      material.mrtNode = own;

      expect(mrtOfBuild(material, true)).toBe(own);
      expect(material.mrtNode).toBe(own);
      material.dispose();
    });

    test('keeps an mrtNode of its own beside the emission under an MRT, and alone without one', () => {
      const material = new FeatureSpritesMaterial(kindOf(flatColor(constant(0.25, 0.5, 0.75, 0.5)), doubling));
      const albedo = vec4(1, 0, 0, 1);
      const own = mrt({albedo, emissive: vec4(9, 9, 9, 9)});
      material.mrtNode = own;

      const underMRT = mrtOfBuild(material, true)!;
      expect(underMRT.get('albedo')).toBe(albedo);
      // the emission wins on the output it names
      expect(evaluateNode(underMRT.get('emissive'), material)).toEqual([0.5, 1, 1.5, 0.5]);
      expect(mrtOfBuild(material, false)).toBe(own);
      expect(material.mrtNode).toBe(own);
      material.dispose();
    });

    test('hands the emission source the color before the band ColorOrder.Pass, with the alpha after every color stage beside it', () => {
      const tinted = constant(0.25, 0.5, 0.75, 1);
      const tint = defineFeature({name: 'tintStage', color: {order: ColorOrder.Tint, transform: () => tinted}});
      const seen: Node<'vec4'>[] = [];
      const recording = defineFeature({
        name: 'recording',
        emissionSource: (_frame, {color}) => {
          seen.push(color);
          return color.rgb;
        },
      });
      // black and half covered
      const shade = defineFeature({
        name: 'shade',
        color: {order: ColorOrder.Pass, transform: (color) => vec4(mul(color.rgb, 0), mul(color.a, 0.5))},
      });
      const kind = kindOf(flatColor(constant(1, 1, 1, 1)), tint, recording);

      const ofKind = new FeatureSpritesMaterial(kind);
      const ofPass = new FeatureSpritesMaterial(kind, {pass: definePass({name: 'p', features: [shade]})});

      expect(seen).toEqual([tinted, tinted]);
      expect(emissiveOf(ofKind)).toEqual([0.25, 0.5, 0.75, 1]);
      // the color of the kind, not the black of the pass; the coverage of the pass beside it
      expect(emissiveOf(ofPass)).toEqual([0.25, 0.5, 0.75, 0.5]);
      ofKind.dispose();
      ofPass.dispose();
    });

    test('runs the emission stages after the source, in order, with the color of the kind', () => {
      const order: string[] = [];
      const colors: Node<'vec4'>[] = [];
      const color = constant(0.5, 0.5, 0.5, 1);
      const stage = (name: string, at: number, factor: number) =>
        defineFeature({
          name,
          emission: {
            order: at,
            transform: (emission, ctx) => {
              order.push(name);
              colors.push(ctx.color);
              return mul(emission, factor);
            },
          },
        });
      const source = defineFeature({
        name: 'source',
        emissionSource: (_frame, ctx) => {
          order.push('source');
          return ctx.color.rgb;
        },
      });

      const material = new FeatureSpritesMaterial(
        kindOf(flatColor(color), stage('late', EmissionOrder.Pass, 3), source, stage('early', EmissionOrder.Base, 2)),
      );

      expect(order).toEqual(['source', 'early', 'late']);
      expect(colors).toEqual([color, color]);
      expect(emissiveOf(material)).toEqual([3, 3, 3, 1]);
      material.dispose();
    });

    test('drops an emission source whose textures are unset, and builds it once they are', () => {
      const glowMap = new Texture();
      const glowing = defineFeature({
        name: 'glowing',
        textures: {glowMap: {}},
        emissionSource: (_frame, {sample, uv}) => sample('glowMap', uv).rgb,
      });
      const material = new FeatureSpritesMaterial(kindOf(glowing));
      const {version} = material;

      expect(mrtOfBuild(material, true)).toBeNull();

      material.setTexture('glowMap', glowMap);

      expect(material.version).toBeGreaterThan(version);
      const emissive = mrtOfBuild(material, true)?.get('emissive');
      expect(emissive).toBeDefined();
      expect(samplesTexture(emissive!, glowMap)).toBe(true);
      material.setTexture('glowMap', undefined);
      expect(mrtOfBuild(material, true)).toBeNull();
      material.dispose();
    });

    test('leaves out an emission stage whose textures are unset, and runs it once they are', () => {
      const glowMap = new Texture();
      const mapped = defineFeature({
        name: 'mapped',
        textures: {glowMap: {}},
        emission: {order: EmissionOrder.Base, transform: (_emission, {sample, uv}) => sample('glowMap', uv).rgb},
      });
      const material = new FeatureSpritesMaterial(kindOf(flatColor(constant(1, 1, 1, 1)), doubling, mapped));

      expect(emissiveOf(material)).toEqual([2, 2, 2, 1]);

      material.setTexture('glowMap', glowMap);

      expect(samplesTexture(mrtOfBuild(material, true)!.get('emissive'), glowMap)).toBe(true);
      material.dispose();
    });

    test('hands the emission a texture of the same kind without a rebuild', () => {
      const a = new Texture();
      const b = new Texture();
      const glowing = defineFeature({
        name: 'glowing',
        textures: {glowMap: {}},
        emissionSource: (_frame, {sample, uv}) => sample('glowMap', uv).rgb,
      });
      const material = new FeatureSpritesMaterial(kindOf(glowing), {textures: {glowMap: a}});
      const before = mrtOfBuild(material, true);
      const {version} = material;
      expect(before).not.toBeNull();

      material.setTexture('glowMap', b);

      expect(material.version).toBe(version);
      expect(samplesTexture(mrtOfBuild(material, true)!.get('emissive'), b)).toBe(true);
      material.dispose();
    });

    test('keys its program by the emission, so a change of the emission alone builds it anew', () => {
      // a color graph that no emissive map touches: only the emission tells the two programs apart
      const uniformColor = defineFeature({
        name: 'uniformColor',
        uniforms: {flatColor: [1, 1, 1, 1]},
        colorSource: (_frame, {uniform}) => uniform<'vec4'>('flatColor'),
      });
      const material = new FeatureSpritesMaterial(kindOf(uniformColor, Emissive, EmissiveMap));
      const withoutMap = material.customProgramCacheKey();

      material.setTexture('emissiveMap', new Texture());

      const withMap = material.customProgramCacheKey();
      expect(withMap).not.toBe(withoutMap);

      material.setTexture('emissiveMap', undefined);

      // three keys a node by its id, so the graph built anew has a key of its own
      expect(material.customProgramCacheKey()).not.toBe(withMap);
      material.dispose();
    });

    test('keys its program apart from a kind whose emission source drops out', () => {
      const uniformColor = defineFeature({
        name: 'uniformColor',
        uniforms: {flatColor: [1, 1, 1, 1]},
        colorSource: (_frame, {uniform}) => uniform<'vec4'>('flatColor'),
      });
      const glowing = defineFeature({
        name: 'glowing',
        textures: {glowMap: {}},
        emissionSource: (_frame, {sample, uv}) => sample('glowMap', uv).rgb,
      });
      const material = new FeatureSpritesMaterial(kindOf(uniformColor, glowing), {textures: {glowMap: new Texture()}});
      const emitting = material.customProgramCacheKey();

      material.setTexture('glowMap', undefined);

      expect(material.customProgramCacheKey()).not.toBe(emitting);
      material.dispose();
    });

    test('weighs the coverage of the emission by the opacity of the material, as three weighs the color', () => {
      const material = new FeatureSpritesMaterial(kindOf(flatColor(constant(0.25, 0.5, 0.75, 0.5)), doubling), {
        transparent: true,
        opacity: 0.5,
      });

      expect(emissiveOf(material)).toEqual([0.5, 1, 1.5, 0.25]);
      material.opacity = 0.25;
      expect(emissiveOf(material)).toEqual([0.5, 1, 1.5, 0.125]);

      // an opacityNode takes the place of the opacity, as it does for the color
      material.opacityNode = float(0.2);
      expect(emissiveOf(material)).toEqual([0.5, 1, 1.5, 0.1]);
      material.dispose();
    });
  });

  describe('textures', () => {
    test('a texture of the same kind keeps both graphs and hands the sample the new texture', () => {
      const a = new Texture();
      const b = new Texture();
      const material = new FeatureSpritesMaterial(TexturedKind, {textures: {colorMap: a}});
      const {colorNode, positionNode, version} = material;

      material.setTexture('colorMap', b);

      expect(material.colorNode).toBe(colorNode);
      expect(material.positionNode).toBe(positionNode);
      expect(material.version).toBe(version);
      expect(samplesTexture(material.colorNode!, b)).toBe(true);
      material.dispose();
    });

    test('a texture of another kind builds a new color graph', () => {
      const nearest = new Texture();
      nearest.minFilter = NearestFilter;
      nearest.magFilter = NearestFilter;
      const material = new FeatureSpritesMaterial(TexturedKind, {textures: {colorMap: new Texture()}});
      const {colorNode} = material;

      material.setTexture('colorMap', nearest);

      expect(material.colorNode).not.toBe(colorNode);
      expect(samplesTexture(material.colorNode!, nearest)).toBe(true);
      material.dispose();
    });

    test('clearing the texture builds the flat grey again', () => {
      const material = new FeatureSpritesMaterial(TexturedKind, {textures: {colorMap: new Texture()}});

      material.setTexture('colorMap', undefined);

      expect(textureNodesOf(material.colorNode!)).toEqual([]);
      material.dispose();
    });

    test('a frame feature waits for the image of its texture, and touchTexture() picks it up', () => {
      const lookup = new Texture();
      const material = new FeatureSpritesMaterial(LookupKind, {textures: {lookup, colorMap: new Texture()}});

      // the default frame: no trim, so the position graph reads no uv
      expect(attributeNamesOf(material.positionNode!)).not.toContain('uv');
      expect(samplesTexture(material.colorNode!, lookup)).toBe(false);

      lookup.image = {width: 4, height: 4} as unknown as HTMLImageElement;
      material.touchTexture('lookup');

      expect(attributeNamesOf(material.positionNode!)).toContain('uv');
      expect(samplesTexture(material.positionNode!, lookup)).toBe(true);
      expect(samplesTexture(material.colorNode!, lookup)).toBe(true);
      material.dispose();
    });

    test('a write to the texture of the frame builds the position and the color graph once each', () => {
      const material = new FeatureSpritesMaterial(LookupKind, {textures: {colorMap: new Texture()}});
      const {version} = material;

      material.setTexture('lookup', withImage());

      // one needsUpdate per graph
      expect(material.version).toBe(version + 2);
      material.dispose();
    });

    test('a frame texture of the same kind and another size builds nothing and updates the size uniform', () => {
      const material = new FeatureSpritesMaterial(LookupKind, {textures: {lookup: withImage(4, 4), colorMap: new Texture()}});
      const {positionNode, colorNode, version} = material;
      const bigger = withImage(8, 2);

      material.setTexture('lookup', bigger);

      expect([material.positionNode, material.colorNode, material.version]).toEqual([positionNode, colorNode, version]);
      expect(samplesTexture(material.positionNode!, bigger)).toBe(true);
      expect(material.resources.textureSize('lookup').value.toArray()).toEqual([8, 2]);
      material.dispose();
    });

    test('the context answers the color space of a texture any feature declares, undefined while it is unset, and builds the graph anew for another color space', () => {
      const seen: (string | undefined)[] = [];
      const spaceReader = defineFeature({
        name: 'spaceReader',
        color: {
          order: 250,
          transform: (color, {colorSpace}) => {
            seen.push(colorSpace('colorMap'));
            return color;
          },
        },
      });
      const material = new FeatureSpritesMaterial(
        defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, TextureColor, spaceReader]}),
      );
      const srgb = new Texture();
      srgb.colorSpace = SRGBColorSpace;
      const none = new Texture();
      none.colorSpace = NoColorSpace;

      expect(seen).toEqual([undefined]);
      material.setTexture('colorMap', srgb);
      expect(seen.at(-1)).toBe('srgb');
      const {colorNode} = material;
      material.setTexture('colorMap', none);
      expect(material.colorNode).not.toBe(colorNode);
      expect(seen.at(-1)).toBe('');
      material.dispose();

      const stray = defineFeature({
        name: 'stray',
        color: {
          order: 250,
          transform: (color, {colorSpace}) => {
            colorSpace('palette');
            return color;
          },
        },
      });
      const baseline = [getSignalsCount(), getEffectsCount()];
      expect(
        () => new FeatureSpritesMaterial(defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, stray]})),
      ).toThrow(
        'FeatureSpritesMaterial: feature "stray" reads the color space of the texture "palette", which no feature of these sprites declares',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });
  });

  describe('uniforms', () => {
    test('exposes the uniforms of its resources and writes them through setUniform()', () => {
      const timed = defineFeature({name: 'timed', uniforms: {time: 0}});
      const material = new FeatureSpritesMaterial(
        defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, timed]}),
        {uniforms: {time: 2}},
      );
      const {version} = material;

      expect(material.uniforms['time']!.value).toBe(2);
      material.setUniform('time', 3);
      expect(material.uniforms['time']!.value).toBe(3);
      expect(material.version).toBe(version);
      material.dispose();
    });

    test('refuses a start value that is no finite number in the words of the material', () => {
      const timed = defineFeature({name: 'timed', uniforms: {time: 0}});
      const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, timed]});

      expect(() => new FeatureSpritesMaterial(kind, {uniforms: {time: Number.NaN}})).toThrow(
        new TypeError(
          'FeatureSpritesMaterial: the uniform "time" is a float and takes a finite number as its start value, got NaN',
        ),
      );
    });
  });

  describe('dispose()', () => {
    test('does NOT dispose a texture handed in, through the constructor or the setter', () => {
      const a = new Texture();
      const b = new Texture();
      const aDispose = vi.spyOn(a, 'dispose');
      const bDispose = vi.spyOn(b, 'dispose');
      const material = new FeatureSpritesMaterial(TexturedKind, {textures: {colorMap: a}});
      material.setTexture('colorMap', b);

      material.dispose();

      expect([aDispose.mock.calls.length, bDispose.mock.calls.length]).toEqual([0, 0]);
    });

    test('releases the resources it built and leaves resources handed in alone', () => {
      const shared = new SpriteResources(TexturedKind.features, {textures: {colorMap: new Texture()}});
      const own = new FeatureSpritesMaterial(TexturedKind, {textures: {colorMap: new Texture()}});
      const borrowing = new FeatureSpritesMaterial(TexturedKind, {resources: shared});

      own.dispose();
      borrowing.dispose();

      expect(own.resources.isDisposed).toBe(true);
      expect(shared.isDisposed).toBe(false);
      expect(shared.getTexture('colorMap')).toBeDefined();
      shared.dispose();
    });

    test('writes through to resources handed in afterwards, which the other materials read', () => {
      const shared = new SpriteResources(TexturedKind.features);
      const borrowing = new FeatureSpritesMaterial(TexturedKind, {resources: shared});
      const other = new FeatureSpritesMaterial(TexturedKind, {resources: shared});
      const touch = vi.spyOn(shared, 'touchTexture');
      const colorMap = new Texture();

      borrowing.dispose();
      borrowing.setTexture('colorMap', colorMap);
      borrowing.touchTexture('colorMap');

      expect([borrowing.getTexture('colorMap'), other.getTexture('colorMap')]).toEqual([colorMap, colorMap]);
      expect(touch).toHaveBeenCalledExactlyOnceWith('colorMap');
      other.dispose();
      shared.dispose();
    });

    test('behaves as documented afterwards', () => {
      const material = new FeatureSpritesMaterial(TexturedKind, {textures: {colorMap: new Texture()}});
      const {positionNode, colorNode} = material;

      material.dispose();

      expect(material.getTexture('colorMap')).toBeUndefined();
      expect(() => material.setTexture('colorMap', new Texture())).not.toThrow();
      expect(material.placement).toBe(FlatPlacement);
      expect([material.positionNode, material.colorNode]).toEqual([positionNode, colorNode]);
    });

    test('is safe to call twice', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(() => {
        material.dispose();
        material.dispose();
      }).not.toThrow();
    });

    test('does not leak signals or effects', () => {
      const signals = getSignalsCount();
      const effects = getEffectsCount();

      const material = new FeatureSpritesMaterial(LookupKind, {textures: {colorMap: new Texture(), lookup: withImage()}});
      expect(getEffectsCount()).toBeGreaterThan(effects);
      material.dispose();

      expect(getSignalsCount()).toBe(signals);
      expect(getEffectsCount()).toBe(effects);
    });

    test('builds no node on the way out', () => {
      const material = new FeatureSpritesMaterial(LookupKind, {textures: {colorMap: new Texture(), lookup: withImage()}});
      const {version} = material;

      material.dispose();

      expect(material.version).toBe(version);
    });
  });

  describe('a pass material', () => {
    const lift = recorder('lift', 'mesh', 100);
    const darken = defineFeature({...recorder('darken', 'color', 200), uniforms: {shade: 0.5}});

    test('runs the stages of the kind and of the pass, leaving out those of the features named in without', () => {
      const kind = defineSprite({
        base: QuadBase,
        features: [InstancePosition, recordingPlacement, recorder('tintStage', 'color', 100)],
      });
      const pass = definePass({name: 'p', features: [lift, darken], without: ['tintStage']});

      const material = new FeatureSpritesMaterial(kind, {pass});

      expect(calls).toEqual(['placement', 'lift', 'darken']);
      expect(material.pass).toBe(pass);
      expect(material.uniforms['shade']!.value).toBe(0.5);
      material.dispose();
    });

    test('is no pass material without a pass', () => {
      const material = new FeatureSpritesMaterial(TexturedKind);

      expect(material.pass).toBeUndefined();
      material.dispose();
    });

    test('takes the material parameters of the pass', () => {
      const material = new FeatureSpritesMaterial(TexturedKind, {
        pass: definePass({name: 'p', features: [], material: {transparent: true, depthWrite: false}}),
      });

      expect([material.transparent, material.depthWrite]).toEqual([true, false]);
      material.dispose();
    });

    test('lets a parameter handed in win over the one of the pass, and an alphaTest of the pass replace the default', () => {
      const material = new FeatureSpritesMaterial(TexturedKind, {
        pass: definePass({name: 'p', features: [], material: {transparent: true, alphaTest: 0.25}}),
        transparent: false,
      });

      expect(material.transparent).toBe(false);
      expect(material.alphaTest).toBe(0.25);
      expect(material.alphaTestNode).toBeNull();
      material.dispose();
    });

    test('a parameter handed in as undefined leaves the one of the pass, and nothing is said on the console', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const material = new FeatureSpritesMaterial(TexturedKind, {pass: ShadowPass, side: undefined});
      const sprites = new FeatureSprites(TexturedKind, {side: undefined});

      expect(material.side).toBe(DoubleSide);
      expect(warn).not.toHaveBeenCalled();
      material.dispose();
      sprites.dispose();
    });

    test('takes a pass feature whose requires the kind or the pass meets', () => {
      const anchor = defineFeature({name: 'anchor', local: {order: 100, transform: (p) => p}});
      const onTint = defineFeature({name: 'onTint', requires: ['tint'], color: {order: 250, transform: (c) => c}});
      const onAnchor = defineFeature({name: 'onAnchor', requires: ['anchor'], mesh: {order: 100, transform: (p) => p}});

      const material = new FeatureSpritesMaterial(TexturedKind, {
        pass: definePass({name: 'p', features: [anchor, onTint, onAnchor]}),
      });

      expect(material.pass!.features).toEqual([anchor, onTint, onAnchor]);
      material.dispose();
    });

    test('refuses a without the kind does not hold, a without of the placement, and an unmet requires, and leaves nothing behind', () => {
      const needsAnchor = defineFeature({name: 'needsAnchor', requires: ['anchor'], color: {order: 1, transform: (c) => c}});
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(
        () => new FeatureSpritesMaterial(TexturedKind, {pass: definePass({name: 'p', features: [], without: ['tnt']})}),
      ).toThrow('FeatureSpritesMaterial: pass "p" leaves out feature "tnt", which the sprite kind does not hold');
      expect(
        () => new FeatureSpritesMaterial(TexturedKind, {pass: definePass({name: 'p', features: [], without: ['flatPlacement']})}),
      ).toThrow(
        'FeatureSpritesMaterial: pass "p" leaves out the placement "flatPlacement"; a pass draws with the placement of the sprites or brings one of its own',
      );
      expect(() => new FeatureSpritesMaterial(TexturedKind, {pass: definePass({name: 'p', features: [needsAnchor]})})).toThrow(
        'FeatureSpritesMaterial: feature "needsAnchor" of pass "p" requires feature "anchor", which neither the sprite kind nor the pass holds',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('refuses a pass built without definePass() whose feature brings data, or that leaves out a feature twice', () => {
      const lifting = defineFeature({name: 'lifting', attributes: {lift: {size: 1}}});

      expect(() => new FeatureSpritesMaterial(TexturedKind, {pass: {name: 'plain', features: [lifting]}})).toThrow(
        'FeatureSpritesMaterial: feature "lifting" of pass "plain" brings attributes; a pass draws the data of the sprites and brings stages, uniforms and textures alone',
      );
      expect(
        () => new FeatureSpritesMaterial(TexturedKind, {pass: {name: 'plain', features: [], without: ['tint', 'tint']}}),
      ).toThrow('FeatureSpritesMaterial: pass "plain" leaves out feature "tint" twice');
    });

    test('refuses a pass that brings a second color source, and leaves nothing behind', () => {
      const flat = defineFeature({name: 'flat', colorSource: () => vec4(0, 0, 0, 1) as unknown as Node<'vec4'>});
      const baseline = [getSignalsCount(), getEffectsCount()];

      expect(() => new FeatureSpritesMaterial(TexturedKind, {pass: definePass({name: 'p', features: [flat]})})).toThrow(
        'FeatureSpritesMaterial: pass "p": features "textureColor" and "flat" each contribute a colorSource stage; a sprite takes at most one',
      );
      expect([getSignalsCount(), getEffectsCount()]).toEqual(baseline);
    });

    test('draws a pass that brings a placement with it in place of the placement of the kind', () => {
      const lifted = vec3(0, 7, 0) as unknown as Node<'vec3'>;
      const facing = defineFeature({name: 'facing', requires: ['instancePosition'], placement: () => lifted});
      const material = new FeatureSpritesMaterial(TexturedKind, {pass: definePass({name: 'p', features: [facing]})});

      expect(material.placement).toBe(facing);
      expect(nodesOf(material.positionNode!).has(lifted)).toBe(true);
      expect(attributeNamesOf(material.positionNode!)).not.toContain('instancePosition');
      material.dispose();
    });

    test('judges a placement by the features of the kind, not by those of the pass', () => {
      const anchor = defineFeature({name: 'anchor', local: {order: 100, transform: (p) => p}});
      const anchored = defineFeature({name: 'anchored', requires: ['anchor'], placement: (local) => local});
      const material = new FeatureSpritesMaterial(TexturedKind, {pass: definePass({name: 'p', features: [anchor]})});

      expect(() => {
        material.placement = anchored;
      }).toThrow('FeatureSpritesMaterial: feature "anchored" requires feature "anchor", which the sprite kind does not hold');
      material.placement = BillboardPlacement;
      expect(material.placement).toBe(BillboardPlacement);
      material.dispose();
    });
  });
});
