import {vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';

import {evaluateNode, stubShaderContext} from '../testing/spriteGraph.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {Glitch} from '../sprites/features/Glitch.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {InstanceScale} from '../sprites/features/InstanceScale.js';
import {Tint} from '../sprites/features/Tint.js';
import {Visible} from '../sprites/features/Visible.js';
import {wave} from '../sprites/features/Wave.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {ImpostorScale} from '../sprites/impostor/ImpostorScale.js';
import {impostorLight} from '../sprites/impostor/ImpostorLight.js';
import {ImpostorShadowPass} from '../sprites/impostor/ImpostorShadowPass.js';
import {passFeatures} from '../sprites/passes/passFeatures.js';
import {defineFeature, MeshOrder} from '../sprites/SpriteFeature.js';
import {buildSpritePipeline} from '../sprites/spritePipeline.js';
import {FieldNear} from './FieldNear.js';
import {copyPlan, impostorFieldKinds} from './impostorFieldKinds.js';

const IMPOSTOR_FEATURES = [
  'instancePosition',
  'yaw',
  'impostorScale',
  'impostorView',
  'impostorHull',
  'impostorSurface',
  'impostorPlacement',
  'impostorColor',
];

// the mesh stages of the sprite kind, run in order on one vertex, with the attributes given as constants;
// + 0 turns the -0 of a negative coordinate times 0 into 0
const meshStagesOn = (values: {visible: number; fieldNear: number}) => {
  const {spriteKind} = impostorFieldKinds([], undefined);
  const ctx = stubShaderContext(undefined, values);
  const position = spriteKind.pipeline.mesh.reduce(
    (node, feature) => feature.mesh!.transform(node, ctx),
    vec3(1, -2, 3) as unknown as Node<'vec3'>,
  );
  return (evaluateNode(position) as number[]).map((value) => value + 0);
};

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

// ImpostorScale and InstanceScale both hold scale at size 1; a field whose ImpostorScale held it otherwise
// stands in for a future feature that holds an attribute otherwise per form. The module cache is reset
// first, so the import below loads impostorFieldKinds anew, on the mock, whichever test ran before; a
// module the cache kept would be the one imported above, built on the real ImpostorScale
const kindsWithImpostorScaleOf = async (attributes: object) => {
  vi.resetModules();
  vi.doMock('../sprites/impostor/ImpostorScale.js', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../sprites/impostor/ImpostorScale.js')>();
    return {...actual, ImpostorScale: {...actual.ImpostorScale, attributes}};
  });
  const {impostorFieldKinds: kindsOf} = await import('./impostorFieldKinds.js');
  expect(kindsOf).not.toBe(impostorFieldKinds);
  return kindsOf;
};

afterEach(() => {
  vi.doUnmock('../sprites/impostor/ImpostorScale.js');
  vi.resetModules();
});

describe('FieldNear', () => {
  test('declares a static fieldNear attribute, 0 for a new sprite, and a mesh stage in the hide band', () => {
    expect(FieldNear.name).toBe('fieldNear');
    expect(FieldNear.attributes).toEqual({fieldNear: {size: 1}});
    expect(FieldNear.mesh!.order).toBe(MeshOrder.Hide);
    const sprite = {fieldNear: 1};
    FieldNear.initialize!.call(sprite);
    expect(sprite.fieldNear).toBe(0);
  });

  test('FieldNear collapses the sprite and Visible still hides it', () => {
    expect(meshStagesOn({visible: 1, fieldNear: 0})).toEqual([1, -2, 3]);
    expect(meshStagesOn({visible: 1, fieldNear: 0.49})).toEqual([1, -2, 3]);
    expect(meshStagesOn({visible: 1, fieldNear: 0.5})).toEqual([0, 0, 0]);
    expect(meshStagesOn({visible: 1, fieldNear: 1})).toEqual([0, 0, 0]);
    expect(meshStagesOn({visible: 0, fieldNear: 0})).toEqual([0, 0, 0]);
    expect(meshStagesOn({visible: 0, fieldNear: 1})).toEqual([0, 0, 0]);
  });
});

describe('impostorFieldKinds', () => {
  test('the sprite kind lists the impostor features, the light, the features, Visible and FieldNear in this order', () => {
    const {spriteKind} = impostorFieldKinds([Dissolve, Tint], undefined);

    expect(spriteKind.features.map(({name}) => name)).toEqual([
      ...IMPOSTOR_FEATURES,
      'impostorLight',
      'dissolve',
      'tint',
      'visible',
      'fieldNear',
    ]);
  });

  test('the mesh kind lists InstancePosition, Yaw, InstanceScale, the features and Visible', () => {
    const {meshKind} = impostorFieldKinds([Dissolve], []);

    expect(meshKind.features).toEqual([InstancePosition, Yaw, InstanceScale, Dissolve, Visible]);
  });

  test('spriteFeatures take the place of ImpostorLight', () => {
    const light = impostorLight({shade: (albedo) => albedo});
    const {spriteKind} = impostorFieldKinds([], [light]);

    expect(spriteKind.features.filter(({name}) => name === 'impostorLight')).toEqual([light]);
    expect(impostorFieldKinds(undefined, []).spriteKind.features.map(({name}) => name)).toContain('impostorLight');
  });

  test('the shadow pass leaves out impostorView and fieldNear', () => {
    const {shadowPass} = impostorFieldKinds([], undefined);

    expect(shadowPass.without).toEqual(['impostorView', 'fieldNear']);
    expect(shadowPass.name).toBe(ImpostorShadowPass.name);
    expect(shadowPass.features).toEqual(ImpostorShadowPass.features);
    expect(Object.isFrozen(shadowPass)).toBe(true);
  });

  test("apiNames hold setPosition, x, y, z, yaw, scale, visible and the features' own, not fieldNear", () => {
    const {apiNames} = impostorFieldKinds([Dissolve], undefined);

    for (const name of ['setPosition', 'x', 'y', 'z', 'yaw', 'scale', 'visible', 'dissolve']) {
      expect(apiNames.has(name), name).toBe(true);
    }
    expect(apiNames.has('fieldNear')).toBe(false);
    expect(apiNames.has('constructor')).toBe(false);
  });

  test('the copy plan maps color onto instance_color', () => {
    const kinds = impostorFieldKinds([Tint], undefined);

    expect(copyPlan(kinds, new Set(['position', 'color']))).toEqual([
      {sprite: 'instancePosition', mesh: 'instancePosition', size: 3},
      {sprite: 'yaw', mesh: 'yaw', size: 1},
      {sprite: 'scale', mesh: 'scale', size: 1},
      {sprite: 'color', mesh: 'instance_color', size: 4},
      {sprite: 'visible', mesh: 'visible', size: 1},
    ]);
    expect(copyPlan(kinds, new Set(['position'])).find(({sprite}) => sprite === 'color')).toEqual({
      sprite: 'color',
      mesh: 'color',
      size: 4,
    });
  });

  test('Glitch runs on both forms of an impostor field and in its shadow pass', () => {
    const {spriteKind, meshKind, shadowPass, apiNames} = impostorFieldKinds([Glitch], undefined);
    const shadow = buildSpritePipeline(passFeatures(spriteKind, shadowPass, 'spec'), 'spec');
    const names = (stages: readonly {name: string}[]) => stages.map(({name}) => name);
    const before = (stages: string[], first: string, then: string) => {
      expect(stages).toEqual(expect.arrayContaining([first, then]));
      expect(stages.indexOf(first)).toBeLessThan(stages.indexOf(then));
    };

    for (const kind of [spriteKind, meshKind]) {
      expect(kind.features.map(({name}) => name)).toContain('glitch');
      expect(names(kind.pipeline.mesh)).toContain('glitch');
      expect(names(kind.pipeline.color)).toContain('glitch');
    }
    expect(apiNames.has('glitch')).toBe(true);
    before(names(shadow.mesh), 'glitch', 'planarShadow');
    before(names(shadow.color), 'glitch', 'shadowMask');
  });

  test('uniform names per form', () => {
    const {spriteUniforms, spriteKindUniforms, meshUniforms} = impostorFieldKinds([wave({weight: 'height'})], undefined);

    expect(spriteUniforms.has('waveHeight')).toBe(true);
    expect(meshUniforms.has('waveHeight')).toBe(true);
    expect(spriteUniforms.has('impostorSun')).toBe(true);
    expect(meshUniforms.has('impostorSun')).toBe(false);
    expect(spriteUniforms.has('shadowLight')).toBe(true);
    expect(spriteKindUniforms.has('impostorSun')).toBe(true);
    expect(spriteKindUniforms.has('waveHeight')).toBe(true);
    expect(spriteKindUniforms.has('shadowLight')).toBe(false);
    expect(meshUniforms.has('shadowLight')).toBe(false);
  });

  describe('refusals', () => {
    test('features or spriteFeatures that are no list', () => {
      expect(() => impostorFieldKinds(7 as never, undefined)).toThrow(
        new TypeError('new ImpostorField(): features must be a list of features, got 7'),
      );
      expect(() => impostorFieldKinds([], 'light' as never)).toThrow(
        new TypeError('new ImpostorField(): spriteFeatures must be a list of features, got "light"'),
      );
    });

    test('a feature the field lists itself', () => {
      for (const feature of [InstancePosition, Yaw, InstanceScale, ImpostorScale, Visible, FieldNear]) {
        expect(() => impostorFieldKinds([Dissolve, feature], undefined)).toThrow(
          new TypeError(`new ImpostorField(): feature "${feature.name}" is the field's own — leave it out of features`),
        );
      }
    });

    test('a feature that cannot run on the model', () => {
      const error = errorOf(() => impostorFieldKinds([wave({weight: 'top'})], undefined));

      expect(error.message).toMatch(/^new ImpostorField\(\): the features cannot run on the model — defineMeshKind: /);
      expect(error.cause).toBeInstanceOf(Error);
    });

    test('a feature that cannot run on the impostor', () => {
      const quadOnly = defineFeature({
        name: 'quadOnly',
        checkKind: ({base}) => {
          if (base != null) throw new Error('wants no base');
        },
      });
      const error = errorOf(() => impostorFieldKinds([quadOnly], undefined));

      expect(error.message).toMatch(/^new ImpostorField\(\): the features cannot run on the impostor — .*wants no base/);
      expect(error.cause).toBeInstanceOf(Error);
    });

    test('a sprite feature that brings data', () => {
      expect(() => impostorFieldKinds([], [Dissolve])).toThrow(
        new TypeError(
          'new ImpostorField(): spriteFeatures[0] "dissolve" brings attributes — spriteFeatures light the impostor: a colour stage, its uniforms and textures',
        ),
      );
    });

    test('a sprite feature that fills a slot but color', () => {
      expect(() => impostorFieldKinds([], [impostorLight(), wave({weight: 'height'})])).toThrow(
        new TypeError(
          'new ImpostorField(): spriteFeatures[1] "wave" fills the mesh slot — spriteFeatures light the impostor: a colour stage, its uniforms and textures',
        ),
      );
    });

    test('a mesh attribute the sprite kind holds at another size', async () => {
      const kindsOf = await kindsWithImpostorScaleOf({scale: {size: 2}});

      expect(() => kindsOf([], undefined)).toThrow(
        new Error('new ImpostorField(): the model holds the attribute "scale" at size 1, the impostor at size 2'),
      );
    });

    test('a mesh attribute the sprite kind lacks', async () => {
      const kindsOf = await kindsWithImpostorScaleOf({impostorScale: {size: 1}});

      expect(() => kindsOf([], undefined)).toThrow(
        new Error('new ImpostorField(): the model holds the attribute "scale" at size 1, the impostor lacks it'),
      );
    });
  });
});
