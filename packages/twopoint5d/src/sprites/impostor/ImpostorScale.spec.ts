import {vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {defineSprite, type SpriteOf} from '../defineSprite.js';
import {FlatPlacement} from '../features/FlatPlacement.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {QuadBase} from '../SpriteBase.js';
import {LocalOrder} from '../SpriteFeature.js';
import {ImpostorScale} from './ImpostorScale.js';

const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, ImpostorScale]});

describe('ImpostorScale', () => {
  test('a new sprite has scale 1, whatever its slot held before', () => {
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    const sprite = pool.createVO()!;
    expect(sprite.scale).toBe(1);

    sprite.scale = 2.5;
    expect(sprite.scale).toBe(2.5);
    pool.freeVO(sprite);

    expect(pool.createVO()!.scale).toBe(1);
    pool.dispose();
  });

  test('stretches the unit quad to the square around the bounding sphere', () => {
    const ctx = stubShaderContext(undefined, {scale: 3, impostorSheet: [12, 128, 0.5, 0]});
    const corner = vec3(-0.5, 0.5, 0) as unknown as Node<'vec3'>;

    expect(ImpostorScale.name).toBe('impostorScale');
    expect(ImpostorScale.local!.order).toBe(LocalOrder.Scale);
    expect(evaluateNode(ImpostorScale.local!.transform(corner, ctx))).toEqual([-1.5, 1.5, 0]);
  });
});
