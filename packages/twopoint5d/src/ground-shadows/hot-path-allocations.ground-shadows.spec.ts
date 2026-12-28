import {BoxGeometry, Mesh, PerspectiveCamera} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {recordingRenderer} from '../testing/recordingRenderer.js';
import {GroundShadowMap} from './GroundShadowMap.js';

// a call that allocates anything costs 16 B at least
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

describe('GroundShadowMap on the hot path', () => {
  // the clock answers a fraction, a heap number of its own in every call: a still one leaves the map's bytes
  beforeEach(() => {
    performance.now = () => 1000;
  });
  afterEach(() => {
    Reflect.deleteProperty(performance, 'now');
  });

  // places and heights at fractions, as a scene has them: V8 keeps a whole number without a heap number.
  // One height function for both hilly cases, as a page has one: a second would keep V8 from inlining either,
  // and it would box the numbers that go into the call and come out of it
  const hills = (x: number, z: number) => 9 * Math.sin(x / 60) + 6 * Math.sin(z / 45 + 1);

  test.each([
    ['flat', undefined, false],
    ['hilly', hills, false],
    ['hilly, endless', hills, true],
  ])('update() of a still frame on a %s ground allocates nothing', async (_ground, heightAt, endless) => {
    const map = new GroundShadowMap({mapSize: 256, nearHalf: 16, middleHalf: 64, farHalf: 512, endless, heightAt});
    map.addMesh(new Mesh(new BoxGeometry()));
    const camera = new PerspectiveCamera();
    camera.position.set(8.3, 24.7, -5.9);
    const renderer = recordingRenderer();
    map.update(camera, renderer);
    renderer.reset();

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) map.update(camera, renderer);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(renderer.draws).toHaveLength(0);
    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    map.dispose();
  });
});
