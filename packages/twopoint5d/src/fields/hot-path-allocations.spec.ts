import {describe, expect, test} from 'vitest';

import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {Fade} from '../sprites/features/Fade.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {ShadowPass} from '../sprites/passes/passPresets.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import type {VertexObjectDescription} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {createHandleClass, type HandleHost} from './fieldHandle.js';
import {SpriteField} from './SpriteField.js';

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

describe('SpriteField on the hot path', () => {
  const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Fade]});

  // 10 chunks of 100 sprites each, a row of squares of the ground; fade dynamic, or static as a field
  // makes every attribute by default
  const plantField = (dynamic: string[] = ['fade']) => {
    const field = new SpriteField(Kind, {chunkSize: 100, extent: 2, attributeUsage: {dynamic}});
    const handles = [];
    for (let i = 0; i < 1000; i++) handles.push(field.createInstance(Math.floor(i / 100) * 100 + (i % 100), 0, 0));
    return {field, handles};
  };

  test('update() of a field without a write allocates nothing', async () => {
    const {field, handles} = plantField();
    expect(handles.length).toBe(1000);

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) field.update();
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });

  test('writing values through 1 000 handles and update() allocates nothing', async () => {
    const {field, handles} = plantField();

    // whole numbers from the counter alone: a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < handles.length; i++) handles[i]!.fade = i & 1;
      field.update();
    });
    const bytesPerWrite = bytesPerRound / handles.length;

    expect(bytesPerWrite, `${bytesPerWrite.toFixed(2)} bytes per write`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });

  test('writing a static attribute through 1 000 handles and update() allocates nothing', async () => {
    const {field, handles} = plantField([]);

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < handles.length; i++) handles[i]!.fade = i & 1;
      field.update();
    });
    const bytesPerWrite = bytesPerRound / handles.length;

    expect(bytesPerWrite, `${bytesPerWrite.toFixed(2)} bytes per write`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });

  test('setUniform() on a field with passes allocates nothing per call', async () => {
    const Textured = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, TextureColor]});
    const field = new SpriteField(Textured, {chunkSize: 100, extent: 2, passes: [ShadowPass]});
    for (let i = 0; i < 10; i++) field.createInstance(i * 100, 0, 0);
    expect(field.chunks).toHaveLength(10);

    // whole numbers from the counter alone: a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) field.setUniform('shadowColor', i & 1, 0, 0, 1);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });
});
