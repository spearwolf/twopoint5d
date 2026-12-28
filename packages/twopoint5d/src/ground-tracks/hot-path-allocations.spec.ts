import {describe, expect, test} from 'vitest';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {recordingRenderer} from '../testing/recordingRenderer.js';
import {GroundTracks} from './GroundTracks.js';

// a call that allocates anything costs 16 B at least
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

const world = () => {
  const tracks = new GroundTracks({size: 64, mapSize: 256, prints: {boot: {life: 1e9}, tyre: {life: 1e9}}});
  const renderer = recordingRenderer();
  tracks.leave('boot', {x: 1, z: 1});
  tracks.leave('tyre', {x: 1, z: 1});
  const leg = tracks.press();
  tracks.update(0, renderer);
  return {tracks, renderer, leg};
};

describe('GroundTracks on the hot path', () => {
  test('a still frame allocates nothing', async () => {
    const {tracks, renderer} = world();
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        tracks.follow(0, 0);
        tracks.update(0, renderer);
      }
    });
    expect(renderer.draws).toHaveLength(1);
    expect(bytes / CALLS, `${(bytes / CALLS).toFixed(2)} bytes per frame`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    tracks.dispose();
  });

  test('writing a press allocates nothing', async () => {
    const {tracks, leg} = world();
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        leg.x = i;
        leg.z = i & 7;
        leg.push = i & 1;
        leg.crush = i & 1;
      }
    });
    expect(bytes / CALLS, `${(bytes / CALLS).toFixed(2)} bytes per press`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    tracks.dispose();
  });
});
