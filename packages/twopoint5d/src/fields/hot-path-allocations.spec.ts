import {describe, expect, test} from 'vitest';

import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import type {VertexObjectDescription} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {createHandleClass, type HandleHost} from './fieldHandle.js';

// a call that allocates anything costs 16 B at least; the allocation-free paths of the sprites
// measured below 0.4 B per call when this limit was set
const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

// four vertices with four values each: the generated setPosition() takes 16 values
const wideDescription: VertexObjectDescription = {vertexCount: 4, attributes: {position: {components: ['x', 'y', 'z', 'w']}}};

describe('field handles on the hot path', () => {
  test('forwarding a setter of 16 values allocates nothing per call', async () => {
    const pool = new VertexObjectPool<{setPosition(...values: number[]): void}>(wideDescription, 1);
    const sprite = pool.createVO()!;
    const host = {spriteOf: () => sprite, spriteToWrite: () => sprite, written: () => {}};
    const Handle = createHandleClass(Object.getPrototypeOf(sprite) as object, host as unknown as HandleHost<object>);
    const handle = new Handle() as unknown as {setPosition(...values: number[]): void};

    // the generated setter declares sixteen parameters, so the 16-parameter forwarder is the one measured
    expect(sprite.setPosition.length).toBe(16);

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) handle.setPosition(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    pool.dispose();
  });
});
