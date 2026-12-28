import {modelWorldMatrix, mul, vec2, vec4} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {defineMeshKind} from '../meshes/defineMeshKind.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {FlatPlacement} from '../sprites/features/FlatPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {ColorOrder} from '../sprites/SpriteFeature.js';
import {attributeNamesOf, graphSignature, stubShaderContext, textureNodesOf} from '../testing/spriteGraph.js';
import {GroundShadowMap} from './GroundShadowMap.js';
import {groundShade} from './groundShade.js';

const make = () => new GroundShadowMap({mapSize: 256, nearHalf: 16, middleHalf: 64, farHalf: 512});

describe('groundShade', () => {
  it('answers one feature per map', () => {
    const map = make();
    const other = make();
    const feature = groundShade(map);

    expect(groundShade(map)).toBe(feature);
    expect(groundShade(other)).not.toBe(feature);
    expect(feature.name).toBe('groundShade');
    expect(feature.requires).toEqual(['instancePosition']);
    expect(feature.uniforms).toEqual({groundShadeDarkness: 0.4});
    map.dispose();
    other.dispose();
  });

  it('a sprite kind and a mesh kind take it', () => {
    const map = make();
    const feature = groundShade(map);
    const sprite = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, feature]});
    const mesh = defineMeshKind({features: [InstancePosition, feature]});

    for (const kind of [sprite, mesh]) {
      const stages = kind.pipeline.color.filter(({name}) => name === 'groundShade');
      expect(stages).toHaveLength(1);
      expect(stages[0]!.color!.order).toBe(ColorOrder.Light + 10);
    }
    map.dispose();
  });

  it('the stage reads the map at the foot', () => {
    const map = make();
    const ctx = stubShaderContext();
    const out = groundShade(map).color!.transform(vec4(0.2, 0.4, 0.6, 0.8) as never, ctx);

    expect(attributeNamesOf(out)).toContain('instancePosition');
    const sampled = new Set(textureNodesOf(out).map((node) => node.value));
    const expected = new Set(textureNodesOf(map.shadeAt(vec2(0, 0))).map((node) => node.value));
    expect(expected.size).toBeGreaterThan(0);
    expect(sampled).toEqual(expected);
    map.dispose();
  });

  it('reads by the height of the foot on a map with heightAt, and by x and z without', () => {
    const color = () => vec4(0.2, 0.4, 0.6, 0.8) as never;
    const signatureOf = (map: GroundShadowMap, read: (foot: Node<'vec4'>) => Node<'float'>) => {
      const ctx = stubShaderContext();
      const foot = mul(modelWorldMatrix, vec4(ctx.attribute<'vec3'>('instancePosition'), 1)) as unknown as Node<'vec4'>;
      const keep = read(foot).mul(ctx.uniform<'float'>('groundShadeDarkness')).oneMinus();
      const from = color() as Node<'vec4'>;
      return {
        built: graphSignature(groundShade(map).color!.transform(color(), ctx)),
        expected: graphSignature(vec4(mul(from.rgb, keep), from.a)),
      };
    };
    const flat = make();
    const hilly = new GroundShadowMap({mapSize: 256, nearHalf: 16, middleHalf: 64, farHalf: 512, heightAt: () => 20});

    const onFlat = signatureOf(flat, (foot) => flat.shadeAt(foot.xz));
    expect(onFlat.built).toBe(onFlat.expected);
    const onHills = signatureOf(hilly, (foot) => hilly.shadeAtPoint(foot.xyz));
    expect(onHills.built).toBe(onHills.expected);
    expect(onHills.built).not.toBe(onFlat.built);
    flat.dispose();
    hilly.dispose();
  });

  it('refuses what is no map', () => {
    expect(() => groundShade({} as GroundShadowMap)).toThrow(
      new TypeError('groundShade: the map must be a GroundShadowMap, got {}'),
    );
    const map = make();
    map.dispose();
    expect(() => groundShade(map)).toThrow(new Error('groundShade: the map is disposed'));
  });

  it('refuses a map disposed after its feature was built', () => {
    const map = make();
    groundShade(map);
    map.dispose();
    expect(() => groundShade(map)).toThrow(new Error('groundShade: the map is disposed'));
  });
});
