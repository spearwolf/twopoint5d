import {OrthographicCamera, PerspectiveCamera, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {OrthographicProjection} from './OrthographicProjection.js';
import {ParallaxProjection} from './ParallaxProjection.js';
import {ProjectionPlane} from './ProjectionPlane.js';

// a call that allocates anything costs 16 B at least; the allocation-free paths below measure a
// small fraction of a byte per call, the noise of a round spread over its calls
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

const bytesPerCall = async (round: () => void) => (await measureSettledBytes(round)) / CALLS;

// The cases run in the order they are written, and a case measures under the V8 feedback of the
// cases before it: a failure is reproduced with the whole file (`pnpm test:allocations`), never
// with `-t` or a case on its own.
describe('the planar projections on the hot path', () => {
  test.each([false, true])('updateCamera() of an OrthographicProjection allocates nothing (pixelSnap: %s)', async (pixelSnap) => {
    const projection = new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 480, pixelSnap});
    projection.updateViewRect(800, 600);
    const camera = projection.createCamera();
    // placed once before the measurement: setViewOffset() builds its view object on the first call
    projection.updateCamera(camera);

    const bytes = await bytesPerCall(() => {
      for (let i = 0; i < CALLS; i++) projection.updateCamera(camera);
    });

    expect(camera).toBeInstanceOf(OrthographicCamera);
    expect(bytes, `${bytes.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test.each([false, true])('updateCamera() of a ParallaxProjection allocates nothing (pixelSnap: %s)', async (pixelSnap) => {
    const projection = new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 640, height: 480, pixelSnap});
    projection.updateViewRect(800, 600);
    const camera = projection.createCamera();
    // placed once before the measurement: setViewOffset() builds its view object on the first call
    projection.updateCamera(camera);

    const bytes = await bytesPerCall(() => {
      for (let i = 0; i < CALLS; i++) projection.updateCamera(camera);
    });

    expect(camera).toBeInstanceOf(PerspectiveCamera);
    expect(bytes, `${bytes.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('getPoint() and getPointByDistance() with a target allocate nothing', async () => {
    const plane = new ProjectionPlane('xz|top-left');
    const target = new Vector3();

    const bytes = await bytesPerCall(() => {
      for (let i = 0; i < CALLS; i++) {
        plane.getPoint(3, 2, target);
        plane.getPointByDistance(5, target);
      }
    });

    expect(target.toArray()).toEqual([0, 5, 0]);
    expect(bytes, `${bytes.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });
});
