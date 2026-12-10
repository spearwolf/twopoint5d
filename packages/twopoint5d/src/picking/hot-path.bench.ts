import {BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, Object3D, OrthographicCamera} from 'three/webgpu';
import {test} from 'vitest';

import {PickRegistry} from './PickRegistry.js';

const options = {time: 500, warmupTime: 200};

test('project() of 50 targets in front of a scene of 1000 meshes that occludes', async ({bench}) => {
  // one unit is one CSS px of the view
  const view = {width: 800, height: 600};
  const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 1000);
  camera.position.set(0, 0, 100);
  camera.updateMatrixWorld();
  const stage = {camera};

  // a raster of 40 × 25 boxes behind the anchors: every one is cast against, none hides a target
  const scene = new Group();
  const geometry = new BoxGeometry(4, 4, 1);
  const material = new MeshBasicNodeMaterial();
  for (let row = 0; row < 25; row++) {
    for (let column = 0; column < 40; column++) {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(-390 + column * 20, -288 + row * 24, -20);
      scene.add(mesh);
    }
  }

  const picks = new PickRegistry();
  picks.registerOccluders(stage, [scene]);
  for (let i = 0; i < 50; i++) {
    const anchor = new Object3D();
    anchor.position.set(-360 + (i % 10) * 80, -200 + Math.floor(i / 10) * 100, 0);
    picks.register({id: `target-${i}`, stage, anchor});
  }

  let toggle = 0;
  await bench('project() under a camera that moves every call', () => {
    // a camera that moved misses the cache, so every call computes
    toggle ^= 1;
    camera.position.x = toggle;
    camera.updateMatrixWorld();
    picks.project(stage, view);
  }).run(options);
});
