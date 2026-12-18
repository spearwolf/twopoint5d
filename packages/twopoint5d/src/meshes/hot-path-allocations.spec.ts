import {BoxGeometry, ConeGeometry, Mesh, MeshStandardMaterial, Object3D} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {InstanceScale} from '../sprites/features/InstanceScale.js';
import {Tint} from '../sprites/features/Tint.js';
import {Visible} from '../sprites/features/Visible.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {defineMeshKind} from './defineMeshKind.js';
import {FeatureMeshes} from './FeatureMeshes.js';

// a call that allocates anything costs 16 B at least; the allocation-free paths of the sprites
// measured below 0.4 B per call when this limit was set
const BYTES_PER_CALL_LIMIT = 1;

describe('meshes on the hot path', () => {
  test('FeatureMeshes#update() allocates nothing', async () => {
    const Tree = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Visible, Tint]});
    const root = new Object3D();
    root.add(
      new Mesh(new BoxGeometry(0.2, 1, 0.2), new MeshStandardMaterial()),
      new Mesh(new ConeGeometry(0.6, 1.5), new MeshStandardMaterial()),
      new Mesh(new BoxGeometry(0.3, 0.3, 0.3), new MeshStandardMaterial()),
    );
    const trees = new FeatureMeshes(Tree, {parts: root, capacity: 100, attributeUsage: {dynamic: ['yaw']}});
    const all = Array.from({length: 100}, () => trees.createInstance()!);

    // whole numbers from the counter alone: a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < all.length; i++) {
        const tree = all[i]!;
        tree.setPosition(i, 0, i);
        tree.yaw = i;
      }
      for (let i = 0; i < 1000; i++) trees.update();
    });

    expect(bytesPerRound / 1000).toBeLessThan(BYTES_PER_CALL_LIMIT);
    trees.dispose();
  });
});
