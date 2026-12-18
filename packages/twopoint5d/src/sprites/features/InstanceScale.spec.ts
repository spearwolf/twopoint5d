import {describe, expect, test} from 'vitest';

import {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {defineSprite, type SpriteOf} from '../defineSprite.js';
import {ImpostorScale} from '../impostor/ImpostorScale.js';
import {QuadBase} from '../SpriteBase.js';
import {FlatPlacement} from './FlatPlacement.js';
import {InstancePosition} from './InstancePosition.js';
import {InstanceScale} from './InstanceScale.js';

describe('InstanceScale', () => {
  test('starts a new instance at scale 1', () => {
    const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, InstanceScale]});
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    const sprite = pool.createVO()!;
    expect(sprite.scale).toBe(1);

    sprite.scale = 2.5;
    expect(sprite.scale).toBe(2.5);
    pool.freeVO(sprite);

    expect(pool.createVO()!.scale).toBe(1);
    pool.dispose();
  });

  test('shares the attribute name scale with ImpostorScale', () => {
    expect(InstanceScale.name).toBe('instanceScale');
    expect(InstanceScale.attributes).toEqual({scale: {size: 1}});
    expect(ImpostorScale.attributes).toEqual(InstanceScale.attributes);
    // data alone: the built-in placement of a mesh kind reads it
    expect(InstanceScale.local).toBeUndefined();
    expect(InstanceScale.mesh).toBeUndefined();
  });
});
