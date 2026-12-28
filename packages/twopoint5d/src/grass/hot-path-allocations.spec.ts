import {float} from 'three/tsl';
import {PerspectiveCamera} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {GrassField, type GrassGround} from './GrassField.js';

// a call that allocates anything costs 16 B at least
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 200;

const hills: GrassGround = {height: (x) => (x > 0 ? 3 : 2), heightNode: () => float(0)};

describe('GrassField on the hot path', () => {
  test.each([
    ['level ground', 0],
    ['hills', hills],
  ])('update() of a moving camera over %s allocates nothing once the patches stand', async (_, ground) => {
    const grass = new GrassField({density: 1, ground});
    const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    camera.position.set(0, 4, 0);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        camera.position.x = i & 63;
        camera.updateMatrix();
        grass.update(camera);
      }
    });
    expect(grass.bladeCount).toBeGreaterThan(0);
    expect(bytes / CALLS, `${(bytes / CALLS).toFixed(2)} bytes per update()`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    grass.dispose();
  });
});
