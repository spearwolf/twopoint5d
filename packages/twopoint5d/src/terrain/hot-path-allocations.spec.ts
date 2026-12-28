import {MeshStandardNodeMaterial, PerspectiveCamera, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {Terrain} from './Terrain.js';
import {TerrainMesh} from './TerrainMesh.js';

// a call that allocates anything costs 16 B at least
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

const renderer = {copyTextureToTexture: () => {}};

const makeTerrain = (): Terrain => {
  const terrain = new Terrain({
    heightAt: (x, z) => 5 * Math.sin(x / 9) * Math.cos(z / 7),
    levels: [
      {tileSize: 8, view: 40, texels: 8},
      {tileSize: 32, view: 160, texels: 8},
    ],
  });
  // real time passes until the tiles have grown
  terrain.follow(4, 4);
  while (!terrain.settled) {
    terrain.budget.update(0);
    terrain.update(renderer);
  }
  return terrain;
};

const expectNothing = (bytesPerRound: number) => {
  const bytesPerCall = bytesPerRound / CALLS;
  expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
};

describe('Terrain on the hot path', () => {
  test('height() allocates nothing', async () => {
    const terrain = makeTerrain();
    const heights = new Float64Array(8);
    expectNothing(
      await measureSettledBytes(() => {
        // whole numbers from the counter alone: a fraction worked out here would be boxed by the round
        for (let i = 0; i < CALLS; i++) heights[i & 7] = terrain.height((i % 100) - 50, i & 31);
      }),
    );
    terrain.dispose();
  });

  test('normal() allocates nothing', async () => {
    const terrain = makeTerrain();
    const target = new Vector3();
    expectNothing(
      await measureSettledBytes(() => {
        for (let i = 0; i < CALLS; i++) terrain.normal((i % 100) - 50, i & 31, target);
      }),
    );
    terrain.dispose();
  });

  test('a still frame of the terrain and its mesh allocates nothing', async () => {
    const terrain = makeTerrain();
    const ground = new TerrainMesh(terrain, new MeshStandardNodeMaterial());
    const camera = new PerspectiveCamera();
    camera.position.set(4.3, 10.7, 4.1);
    expectNothing(
      await measureSettledBytes(() => {
        for (let i = 0; i < CALLS; i++) {
          terrain.follow(4.3, 4.6);
          terrain.budget.update(0);
          terrain.update(renderer);
          ground.update(camera);
        }
      }),
    );
    ground.dispose();
    terrain.dispose();
  });
});
