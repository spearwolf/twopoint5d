import {Box3, PerspectiveCamera, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {Water} from './Water.js';

const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

describe('Water on the hot path', () => {
  test('stir() and update() over wet ground allocate nothing', async () => {
    const water = new Water({level: 0, stirrers: 2});
    water.wet = new Set([
      new Box3(new Vector3(-5, -2, -40), new Vector3(5, 3, -30)),
      new Box3(new Vector3(-5, -2, 30), new Vector3(5, 3, 40)),
    ]);
    const camera = new PerspectiveCamera(50, 2, 0.1, 1000);
    camera.position.set(0, 10, 0);
    camera.lookAt(0, 0, -20);

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        water.stir(1, 2, 1);
        water.stir(3, 4, 1);
        water.stir(5, 6, 1);
        water.update(camera, i);
      }
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(water.inSight).toBe(true);
    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    water.dispose();
  });

  test.each([
    ['once disposed', true],
    ['without an update()', false],
  ])('stir() allocates nothing %s', async (_label, disposed) => {
    const water = new Water({level: 0, stirrers: 2});
    if (disposed) water.dispose();

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) water.stir(i, 2, 1);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    water.dispose();
  });
});
