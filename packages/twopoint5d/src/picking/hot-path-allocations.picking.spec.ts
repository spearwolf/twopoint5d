import {BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, Object3D, OrthographicCamera, PerspectiveCamera} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {PickRegistry} from './PickRegistry.js';

// see hot-path-allocations.spec.ts of the sprites: a call that allocates anything costs 16 B at least
const BYTES_PER_CALL_LIMIT = 1;

const CALLS = 1000;

const view = {width: 800, height: 600};

function scene(camera: OrthographicCamera | PerspectiveCamera) {
  const stage = {camera};
  const picks = new PickRegistry();
  const scenery = new Group();
  scenery.add(new Mesh(new BoxGeometry(100, 600, 1), new MeshBasicNodeMaterial()));
  picks.registerOccluders(stage, [scenery]);
  for (let i = 0; i < 12; i++) {
    const anchor = new Object3D();
    anchor.position.set(-300 + i * 50, (i % 3) * 40 - 40, -5);
    picks.register({id: `t${i}`, stage, anchor, order: i % 4, enabled: () => i !== 5});
  }
  return {stage, picks};
}

describe('pick targets on the hot path', () => {
  test('project() of an unchanged scene under an orthographic camera allocates nothing', async () => {
    const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 1000);
    camera.position.set(0, 0, 100);
    const {stage, picks} = scene(camera);
    expect(picks.project(stage, view).length).toBeGreaterThan(0);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) picks.project(stage, view);
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('project() of an unchanged scene under a perspective camera allocates nothing', async () => {
    const camera = new PerspectiveCamera(60, 4 / 3, 0.1, 2000);
    camera.position.set(0, 0, 600);
    const {stage, picks} = scene(camera);
    expect(picks.project(stage, view).length).toBeGreaterThan(0);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) picks.project(stage, view);
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });
});
