import {
  BoxGeometry,
  DataTexture,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Vector3,
  type Vector2,
} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {defineSprite} from '../sprites/defineSprite.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {Fade} from '../sprites/features/Fade.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {FeatureMeshes} from '../meshes/FeatureMeshes.js';
import {ShadowPass} from '../sprites/passes/passPresets.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {wave} from '../sprites/features/Wave.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import type {VertexObjectDescription} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {createHandleClass, type HandleHost} from './fieldHandle.js';
import {FieldSquares} from './FieldSquares.js';
import {ImpostorField} from './ImpostorField.js';
import {ObjectSquares} from './ObjectSquares.js';
import {PlantingBudget} from './PlantingBudget.js';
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

describe('ImpostorField on the hot path', () => {
  // two species of 1 000 objects each; 20 stand near the camera, 10 of each species, the rest a thousand
  // units off, far beyond the reach of 309 that texelZoom 1 works out at 1 080 pixels
  const plantField = () => {
    const field = new ImpostorField({features: [Dissolve, wave({weight: 'height'})], chunkSize: 50, nearLimit: 20});
    const makeSheet = () =>
      new ImpostorSheet({
        target: new RenderTarget(64, 64, {count: 2}),
        hull: new DataTexture(),
        views: 4,
        cellSize: 16,
        center: new Vector3(0, 3, 4),
        radius: 2,
      });
    const near = [];
    const far = [];
    for (const name of ['oak', 'fir']) {
      field.addSpecies(name, {sheet: makeSheet(), parts: new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial())});
      const places = Array.from({length: 1000}, (_, i) => ({x: i < 10 ? i : 1000 + i, y: 0, z: 0}));
      const handles = field.plant(name, places);
      near.push(...handles.slice(0, 10));
      far.push(...handles.slice(10));
    }
    const camera = new PerspectiveCamera();
    camera.position.set(5, 3, 20);
    const renderer = {getDrawingBufferSize: (target: Vector2) => target.set(1920, 1080)};
    field.update(camera, renderer);
    // 20 models stand: the near objects of both species
    const models = field.children.reduce(
      (sum, child) => sum + (child instanceof FeatureMeshes ? child.instancePool!.usedCount : 0),
      0,
    );
    expect(models).toBe(20);
    return {field, near, far, camera, renderer};
  };

  test('ImpostorField#update() with a still camera and no write allocates nothing', async () => {
    const {field, camera, renderer} = plantField();

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) field.update(camera, renderer);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });

  test('writing whole numbers through near and far handles and update() allocates nothing', async () => {
    const {field, near, far, camera, renderer} = plantField();
    const handles = [...near, ...far.slice(0, 480)] as unknown as {dissolve: number}[];
    expect(handles).toHaveLength(500);

    // 4 000 writes to one update(): a frame with a write reports it, which builds the change of the event
    // once; whole numbers from the counter alone, a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let pass = 0; pass < 8; pass++) {
        for (let i = 0; i < handles.length; i++) handles[i]!.dissolve = i & 1;
      }
      field.update(camera, renderer);
    });
    const bytesPerWrite = bytesPerRound / 4000;

    expect(bytesPerWrite, `${bytesPerWrite.toFixed(2)} bytes per write`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });

  test('setUniform() without a reach allocates nothing', async () => {
    const {field} = plantField();

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) field.setUniform('waveAmplitude', i & 1);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });

  test('setUniform() with a reach object allocates nothing', async () => {
    const {field} = plantField();
    // created once: the call is measured, not the literal
    const reach = {form: 'sprite'} as const;

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) field.setUniform('waveAmplitude', i & 1, reach);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    field.dispose();
  });
});

describe('PlantingBudget on the hot path', () => {
  test('update() of a budget whose factories have nothing pending allocates nothing', async () => {
    const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
    const field = new SpriteField(Kind, {chunkSize: 100, extent: 2});
    const budget = new PlantingBudget();
    const squares = [0, 1].map(() => new FieldSquares(field, () => [], {budget}));

    // a whole number of seconds: a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) budget.update(0);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    for (const factory of squares) factory.dispose();
    field.dispose();
  });

  test('FieldSquares#setFocus() and an idle update() of its budget allocate nothing', async () => {
    const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
    const field = new SpriteField(Kind, {chunkSize: 100, extent: 2});
    const squares = new FieldSquares(field, () => []);

    // whole numbers from the counter alone: a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        squares.setFocus(i, i & 7);
        squares.budget.update(0);
      }
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    squares.dispose();
    field.dispose();
  });

  test('update() with a joined work that is settled allocates nothing', async () => {
    const budget = new PlantingBudget();
    budget.join({step: () => {}, settled: true});

    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) budget.update(0);
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('ObjectSquares#setFocus() and an idle update() of its budget allocate nothing', async () => {
    const squares = new ObjectSquares(() => {});

    // whole numbers from the counter alone: a fraction worked out here would be boxed by the round
    const bytesPerRound = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        squares.setFocus(i, i & 7);
        squares.budget.update(0);
      }
    });
    const bytesPerCall = bytesPerRound / CALLS;

    expect(bytesPerCall, `${bytesPerCall.toFixed(2)} bytes per call`).toBeLessThan(BYTES_PER_CALL_LIMIT);
    squares.dispose();
  });
});
