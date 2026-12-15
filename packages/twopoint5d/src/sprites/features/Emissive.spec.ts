import {uniform} from 'three/tsl';
import {type Node, Vector4} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {defineSprite, type SpriteOf} from '../defineSprite.js';
import {QuadBase} from '../SpriteBase.js';
import {EmissionOrder, type SpriteEmissionContext} from '../SpriteFeature.js';
import {Emissive, EmissiveMap} from './Emissive.js';
import {FlatPlacement} from './FlatPlacement.js';
import {InstancePosition} from './InstancePosition.js';
import {TextureColor} from './TextureColor.js';
import {Tint} from './Tint.js';

const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, Tint, Emissive]});
const makePool = () => new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);

// a context whose `emission` attribute is a uniform of the value given, and whose color is a fixed vec4
const emissionContext = (emission: [number, number, number, number]): SpriteEmissionContext => ({
  ...stubShaderContext(),
  attribute: <T extends string>(name: string) => {
    expect(name).toBe('emission');
    return uniform(new Vector4(...emission)) as unknown as Node<T>;
  },
  color: uniform(new Vector4(0.2, 0.4, 0.6, 0.8)) as unknown as Node<'vec4'>,
});

const closeTo = (actual: unknown, expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  (actual as number[]).forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 6));
};

describe('Emissive', () => {
  test('declares a dynamic emission attribute of four values with the setter setEmission', () => {
    expect(Emissive.name).toBe('emissive');
    expect(Emissive.attributes).toEqual({
      emission: {
        components: ['emissionR', 'emissionG', 'emissionB', 'emissionIntensity'],
        setter: 'setEmission',
        usage: 'dynamic',
      },
    });
  });

  test('a new sprite starts at (1, 1, 1, 1), whatever its slot held before', () => {
    const pool = makePool();
    const sprite = pool.createVO()!;
    sprite.setEmission(0.5, 0.25, 0, 3);
    pool.freeVO(sprite);

    const again = pool.createVO()!;

    expect([again.emissionR, again.emissionG, again.emissionB, again.emissionIntensity]).toEqual([1, 1, 1, 1]);
    pool.dispose();
  });

  test('setEmission() writes all four values; a tuple of three keeps the intensity', () => {
    const pool = makePool();
    const sprite = pool.createVO()!;

    sprite.setEmission(0.5, 0.25, 0.125, 4);
    expect([sprite.emissionR, sprite.emissionG, sprite.emissionB, sprite.emissionIntensity]).toEqual([0.5, 0.25, 0.125, 4]);
    sprite.setEmission([1, 0, 0]);
    expect([sprite.emissionR, sprite.emissionG, sprite.emissionB, sprite.emissionIntensity]).toEqual([1, 0, 0, 4]);
    pool.dispose();
  });

  test('brings an emissionSource: color.rgb x emission.rgb x emission.a', () => {
    closeTo(evaluateNode(Emissive.emissionSource!(stubShaderContext().frame, emissionContext([1, 0.5, 2, 3]))), [0.6, 0.6, 3.6]);
    closeTo(evaluateNode(Emissive.emissionSource!(stubShaderContext().frame, emissionContext([1, 1, 1, 0]))), [0, 0, 0]);
  });
});

describe('EmissiveMap', () => {
  test('declares the texture emissiveMap, requires emissive and brings an emission stage at EmissionOrder.Base', () => {
    expect(EmissiveMap.name).toBe('emissiveMap');
    expect(EmissiveMap.textures).toEqual({emissiveMap: {}});
    expect(EmissiveMap.requires).toEqual(['emissive']);
    expect(EmissiveMap.emission!.order).toBe(EmissionOrder.Base);
  });

  test('its stage ignores the emission before it and samples the emissiveMap', () => {
    const ctx = emissionContext([1, 1, 1, 1]);
    const stub = stubShaderContext();
    const sampling = {...ctx, sample: stub.sample, uv: stub.uv};
    const input = uniform(new Vector4(9, 9, 9, 1)).xyz as unknown as Node<'vec3'>;

    EmissiveMap.emission!.transform(input, sampling);

    expect(stub.sampled).toEqual([{name: 'emissiveMap'}]);
  });

  test('defineSprite refuses EmissiveMap without Emissive', () => {
    expect(() => defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, TextureColor, EmissiveMap]})).toThrow(
      'defineSprite: feature "emissiveMap" requires feature "emissive", which this sprite kind does not hold',
    );
  });

  test('a kind holds Emissive and EmissiveMap together', () => {
    const both = defineSprite({
      base: QuadBase,
      features: [InstancePosition, FlatPlacement, TextureColor, Emissive, EmissiveMap],
    });

    expect(both.pipeline.emissionSource).toBeDefined();
    expect(both.pipeline.emission.map(({name}) => name)).toEqual(['emissiveMap']);
  });
});
