import {Group, Texture, Vector3, type Vector4} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';

import {defineSprite} from '../sprites/defineSprite.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {FeatureSpritesMaterial} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {Fade} from '../sprites/features/Fade.js';
import {Flash} from '../sprites/features/Flash.js';
import {wave} from '../sprites/features/Wave.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {Tint} from '../sprites/features/Tint.js';
import {ReflectionPass, ShadowPass} from '../sprites/passes/passPresets.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {defineFeature} from '../sprites/SpriteFeature.js';
import {VertexObjectBuffer} from '../vertex-objects/VertexObjectBuffer.js';
import {liveSpriteOf, SpriteField, type SpriteFieldOptions, type SpriteFieldPlace} from './SpriteField.js';

// how many more chunks FeatureSprites builds before it refuses, so that a test can make it refuse
// in the middle of a plant()
const refusal = vi.hoisted(() => ({chunksLeft: Number.POSITIVE_INFINITY}));

vi.mock('../sprites/FeatureSprites/FeatureSprites.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../sprites/FeatureSprites/FeatureSprites.js')>();
  class RefusingFeatureSprites<Api extends object> extends actual.FeatureSprites<Api> {
    constructor(...args: ConstructorParameters<typeof actual.FeatureSprites<Api>>) {
      if (refusal.chunksLeft-- <= 0) throw new Error('FeatureSprites: refused for the test');
      super(...args);
    }
  }
  return {...actual, FeatureSprites: RefusingFeatureSprites};
});

afterEach(() => {
  refusal.chunksLeft = Number.POSITIVE_INFINITY;
});

const Kind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize]});
const TexturedKind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, TextureColor]});
const TintedKind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Tint]});
// every built-in placement reads an instancePosition, so only a placement of its own goes without
const WithoutPosition = defineSprite({
  base: QuadBase,
  features: [defineFeature({name: 'fixedPlacement', placement: (local) => local}), QuadSize],
});

const WavingKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, BillboardPlacement, QuadSize, wave({weight: 'top'})],
});

const DissolvingKind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Dissolve]});

// fade and flash are dynamic by default: a FeatureSprites uploads them with every update()
const FlashingKind = defineSprite({base: QuadBase, features: [InstancePosition, BillboardPlacement, QuadSize, Fade, Flash]});

// the version of the buffer behind every attribute of every chunk, which counts its uploads
const versionsOf = <A extends object>(field: SpriteField<A>) =>
  field.chunks.flatMap((chunk) =>
    Object.values(chunk.geometry!.attributes).map((attr) => ('isInterleavedBufferAttribute' in attr ? attr.data : attr).version),
  );

type Api = NonNullable<(typeof Kind)['__api']>;

const makeField = (options: Partial<SpriteFieldOptions<Api>> = {}) =>
  new SpriteField(Kind, {chunkSize: 120, extent: 2, ...options});

const at = (x: number, y: number, z: number): SpriteFieldPlace => ({x, y, z});

const square = (n: number, x0: number) => Array.from({length: n}, (_, i) => at(x0 + (i % 100), 0, 5));

function expectNothingBuilt(field: SpriteField<Api>) {
  expect(field.children).toHaveLength(0);
  expect(field.chunks).toHaveLength(0);
}

// the bounding sphere of the chunk holds every foot of its sprites, widened by extent
function expectSphereHoldsFeet(chunk: FeatureSprites<Api>, extent: number) {
  const sphere = chunk.geometry!.boundingSphere!;
  expect(sphere).not.toBeNull();
  const pool = chunk.spritePool!;
  for (let i = 0; i < pool.usedCount; i++) {
    const {x, y, z} = pool.getVO(i)!;
    expect(sphere.center.distanceTo(new Vector3(x, y, z)) + extent).toBeLessThanOrEqual(sphere.radius + 1e-6);
  }
}

describe('SpriteField', () => {
  test('uniforms answers the nodes setUniform writes, from construction on, and undefined once disposed', () => {
    const field = new SpriteField(DissolvingKind, {chunkSize: 120, extent: 2});
    const nodes = field.uniforms!;
    expect(nodes['dissolveScale']!.value).not.toBe(3);
    field.setUniform('dissolveScale', 3);
    expect(nodes['dissolveScale']!.value).toBe(3);
    field.plant([at(5, 0, 5)]);
    field.setUniform('dissolveScale', 7);
    expect(field.uniforms!['dissolveScale']!.value).toBe(7);
    field.dispose();
    expect(field.uniforms).toBeUndefined();
  });

  test('squares are floor(x / chunkSize), floor(z / chunkSize)', () => {
    const field = makeField();
    const handles = field.plant([at(-0.0001, 0, 5), at(120, 0, 5), at(5, 40, 5), at(-50, 0, 5), at(5, 0, 6)]);

    expect(handles).toHaveLength(5);
    expect(field.chunks).toHaveLength(3);
    // -0.0001 lies in square -1, with the other sprite at x < 0; 120 opens square 1
    const sizes = field.chunks.map((chunk) => chunk.spritePool!.usedCount).sort();
    expect(sizes).toEqual([1, 2, 2]);
    const chunkOf = (x: number) =>
      field.chunks.find((chunk) => {
        const pool = chunk.spritePool!;
        return Array.from({length: pool.usedCount}, (_, i) => pool.getVO(i)!.x).includes(Math.fround(x));
      });
    expect(chunkOf(-0.0001)).toBe(chunkOf(-50));
    // the height does not count: y 40 lands with y 0 of the same square
    expect(chunkOf(5)!.spritePool!.usedCount).toBe(2);
    expect(chunkOf(120)).not.toBe(chunkOf(5));
    field.dispose();
  });

  test('a negative z lies in the square below 0', () => {
    const field = makeField();
    const [near, far, ahead] = field.plant([at(5, 0, -0.5), at(5, 0, -119), at(5, 0, 0)]);

    expect(field.chunks).toHaveLength(2);
    const chunkOf = (z: number) =>
      field.chunks.find((chunk) => {
        const pool = chunk.spritePool!;
        return Array.from({length: pool.usedCount}, (_, i) => pool.getVO(i)!.z).includes(Math.fround(z));
      });
    expect(chunkOf(-0.5)).toBe(chunkOf(-119));
    expect(chunkOf(0)).not.toBe(chunkOf(-0.5));
    expect([near!.z, far!.z, ahead!.z]).toEqual([-0.5, -119, 0]);
    field.dispose();
  });

  test('a place within float32 rounding below a border lands in the square its stored foot says', () => {
    const field = makeField();
    // stored as float32, 120 - 1e-6 is 120, the first value of square 1
    const below = 120 - 1e-6;
    expect(Math.fround(below)).toBe(120);
    const [planted] = field.plant([at(below, 0, 5)]);
    const created = field.createInstance(below, 0, 5);
    const [neighbour] = field.plant([at(130, 0, 5)]);

    expect(field.chunks).toHaveLength(1);
    expect([planted!.x, created.x, neighbour!.x]).toEqual([120, 120, 130]);
    // a circle whose box starts at square 1 finds both, on its rim
    const found = new Set<unknown>();
    field.forEachWithin(125.5, 5, 5.5, (handle) => found.add(handle));
    expect(found).toEqual(new Set([planted, created, neighbour]));
    field.dispose();
  });

  test('plant() sizes each chunk to its square', () => {
    const field = makeField();
    field.plant([...square(50, 0), ...square(7, 120)]);

    expect(field.chunks.map((chunk) => chunk.spritePool!.capacity).sort((a, b) => a - b)).toEqual([7, 50]);
    field.dispose();
  });

  test('plant() builds every chunk before init runs', () => {
    const field = makeField();
    const places = [at(1, 0, 1), at(130, 0, 1), at(2, 0, 2)];
    const calls: [unknown, SpriteFieldPlace, number, number][] = [];

    const handles = field.plant(places, (handle, place, index) => {
      calls.push([handle, place, index, field.chunks.length]);
    });

    expect(calls.map(([, , , chunks]) => chunks)).toEqual([2, 2, 2]);
    expect(calls.map(([, place, index]) => [place, index])).toEqual(places.map((place, i) => [place, i]));
    expect(calls.map(([handle]) => handle)).toEqual(handles);
    expect(handles.map((handle) => handle.x)).toEqual([1, 130, 2]);
    field.dispose();
  });

  test('an init that throws leaves every sprite planted, reached through forEachWithin()', () => {
    const field = makeField();

    expect(() =>
      field.plant([at(1, 0, 1), at(2, 0, 2), at(130, 0, 1)], (_handle, _place, i) => {
        if (i === 1) throw new Error('init broke');
      }),
    ).toThrow('init broke');

    expect(field.chunks.map((chunk) => chunk.spritePool!.usedCount)).toEqual([2, 1]);
    const found: unknown[] = [];
    field.forEachWithin(0, 0, 1000, (handle) => found.push(handle));
    expect(found).toHaveLength(3);
    field.dispose();
  });

  test('a handle stands on its place', () => {
    const field = makeField();
    const [handle] = field.plant([at(-7.5, 3.25, 250)]);

    expect([handle!.x, handle!.y, handle!.z]).toEqual([-7.5, 3.25, 250]);
    expect(handle!.alive).toBe(true);
    field.dispose();
  });

  test('a handle writes through to its sprite', () => {
    const field = makeField();
    const [handle] = field.plant([at(1, 0, 1)]);

    handle!.setSize(3, 4);

    const sprite = field.chunks[0]!.spritePool!.getVO(0)!;
    expect([sprite.width, sprite.height]).toEqual([3, 4]);
    field.dispose();
  });

  test('every chunk is a culled FeatureSprites with a static position', () => {
    const field = makeField();
    field.plant([at(1, 0, 1)]);
    const [chunk] = field.chunks;

    expect(chunk).toBeInstanceOf(FeatureSprites);
    expect(chunk!.frustumCulled).toBe(true);
    expect(chunk!.parent).toBe(field);
    expect(chunk!.spritePool!.descriptor.getAttribute('instancePosition')!.usageType).toBe('static');
    field.dispose();
  });

  test('every attribute is static unless attributeUsage names it dynamic or stream', () => {
    const usageOf = <A extends object>(field: SpriteField<A>, name: string) =>
      field.chunks[0]!.spritePool!.descriptor.getAttribute(name)!.usageType;
    const plain = new SpriteField(FlashingKind, {chunkSize: 120, extent: 2});
    plain.plant([at(1, 0, 1)]);
    const named = new SpriteField(FlashingKind, {
      chunkSize: 120,
      extent: 2,
      attributeUsage: {dynamic: ['fade'], stream: ['flash']},
    });
    named.plant([at(1, 0, 1)]);

    expect(['instancePosition', 'quadSize', 'fade', 'flash'].map((name) => usageOf(plain, name))).toEqual([
      'static',
      'static',
      'static',
      'static',
    ]);
    expect(['instancePosition', 'fade', 'flash'].map((name) => usageOf(named, name))).toEqual(['static', 'dynamic', 'stream']);
    plain.dispose();
    named.dispose();
  });

  test('a frame without a write uploads nothing, for a kind whose features are dynamic by default as well', () => {
    const field = new SpriteField(FlashingKind, {chunkSize: 120, extent: 2});
    const [handle] = field.plant([at(1, 0, 1), at(130, 0, 1)]);
    field.update();
    const first = versionsOf(field);

    field.update();
    expect(versionsOf(field)).toEqual(first);

    handle!.fade = 0.5;
    field.update();
    expect(versionsOf(field)).not.toEqual(first);
    field.dispose();
  });

  test('an attribute named dynamic is uploaded by every update()', () => {
    const field = new SpriteField(FlashingKind, {chunkSize: 120, extent: 2, attributeUsage: {dynamic: ['fade']}});
    field.plant([at(1, 0, 1)]);
    field.update();
    const first = versionsOf(field);

    field.update();
    expect(versionsOf(field)).not.toEqual(first);
    field.dispose();
  });

  test('chunks is a fresh frozen array per read', () => {
    const field = makeField();
    field.plant([at(1, 0, 1)]);

    expect(field.chunks).not.toBe(field.chunks);
    expect(Object.isFrozen(field.chunks)).toBe(true);
    field.dispose();
  });

  test('the chunks share one material without passes', () => {
    const field = makeField();
    field.plant([at(1, 0, 1), at(130, 0, 1)]);
    const [a, b] = field.chunks;

    expect(a!.material).toBeDefined();
    expect(a!.material).toBe(b!.material);
    field.dispose();
  });

  test('with passes every chunk builds its own material', () => {
    const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes: [ReflectionPass]});
    field.plant([at(1, 0, 1), at(130, 0, 1)]);
    const [a, b] = field.chunks;

    expect(a!.material).not.toBe(b!.material);
    expect(Object.keys(a!.passes)).toEqual([ReflectionPass.name]);
    field.dispose();
  });

  test('every pass mesh of a chunk is culled with the sphere of the chunk, also after a growth', () => {
    const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes: [ShadowPass]});
    for (let i = 0; i < 64; i++) field.createInstance(i, 0, 5);
    const [chunk] = field.chunks;
    const shadow = chunk!.passes['shadow']!;
    expect(shadow.frustumCulled).toBe(true);

    field.createInstance(100, 3, 110);
    field.update();

    expect(chunk!.spritePool!.capacity).toBe(128);
    expect(shadow.frustumCulled).toBe(true);
    expect(shadow.geometry).toBe(chunk!.geometry);
    expectSphereHoldsFeet(chunk as unknown as FeatureSprites<Api>, 2);
    field.dispose();
  });

  test('plant() into a square that has a chunk puts the sprite there', () => {
    const field = makeField();
    field.plant([at(1, 0, 1)]);
    const [chunk] = field.chunks;

    field.plant([at(2, 0, 2)]);

    expect(field.chunks).toEqual([chunk]);
    expect(chunk!.spritePool!.usedCount).toBe(2);
    field.dispose();
  });

  test('freeInstance() of the last sprite of a square disposes its chunk', () => {
    const field = makeField();
    const [lonely, other] = field.plant([at(1, 0, 1), at(130, 0, 1)]);
    const chunk = field.chunks[0]!;

    field.freeInstance(lonely!);

    expect(field.children).not.toContain(chunk);
    expect(field.chunks).not.toContain(chunk);
    expect(field.chunks).toHaveLength(1);
    expect(chunk.geometry).toBeUndefined();
    expect(lonely!.alive).toBe(false);
    expect(other!.alive).toBe(true);
    field.dispose();
  });

  test('freeInstance() of a sprite with neighbours keeps the chunk and the neighbours in place', () => {
    const field = makeField();
    const [a, b, c] = field.plant([at(1, 0, 1), at(2, 0, 2), at(3, 0, 3)]);

    field.freeInstance(a!);

    expect(field.chunks[0]!.spritePool!.usedCount).toBe(2);
    expect([b!.x, c!.x]).toEqual([2, 3]);
    field.dispose();
  });

  test('a freed handle refuses writes and says so', () => {
    const field = makeField();
    const [handle, other] = field.plant([at(4, 5, 6), at(7, 8, 9)]);
    handle!.setSize(2, 3);

    field.freeInstance(handle!);

    expect(() => {
      handle!.x = 1;
    }).toThrow('SpriteField: the handle was freed — check handle.alive before writing');
    expect(() => handle!.setSize(1, 1)).toThrow('SpriteField: the handle was freed — check handle.alive before writing');
    // the last values, also after another freed handle was read
    field.freeInstance(other!);
    expect([handle!.x, handle!.y, handle!.z, handle!.width, handle!.height]).toEqual([4, 5, 6, 2, 3]);
    expect([other!.x, other!.y, other!.z]).toEqual([7, 8, 9]);
    expect(handle!.x).toBe(4);
    field.dispose();
  });

  test('freeInstance() twice and of a foreign handle does nothing', () => {
    const field = makeField();
    const foreign = makeField();
    const [handle, kept] = field.plant([at(1, 0, 1), at(2, 0, 2)]);
    const [stranger] = foreign.plant([at(1, 0, 1)]);

    field.freeInstance(handle!);
    field.freeInstance(handle!);
    field.freeInstance(stranger!);
    field.freeInstance({alive: true} as unknown as typeof handle & object);

    expect(field.chunks[0]!.spritePool!.usedCount).toBe(1);
    expect(kept!.alive).toBe(true);
    expect(stranger!.alive).toBe(true);
    expect(foreign.chunks[0]!.spritePool!.usedCount).toBe(1);
    field.dispose();
    foreign.dispose();
  });

  test('clear() frees every sprite and chunk', () => {
    const field = makeField();
    const handles = field.plant([at(1, 0, 1), at(130, 0, 1), at(1, 0, 130)]);
    const chunks = field.chunks;
    const ownChild = new Group();
    field.add(ownChild);

    expect(field.clear()).toBe(field);

    expect(field.chunks).toHaveLength(0);
    // unlike Object3D#clear(), a child of the caller stays
    expect(field.children).toEqual([ownChild]);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(chunks.every((chunk) => chunk.geometry === undefined)).toBe(true);
    expect(handles.map((handle) => handle.x)).toEqual([1, 130, 1]);
    // the field plants anew after it
    field.plant([at(5, 0, 5)]);
    expect(field.chunks).toHaveLength(1);
    field.dispose();
  });

  test('clear() copies the values of each chunk out once, and every freed handle reads its own', () => {
    const field = makeField();
    const places = [at(1, 0, 1), at(2, 0, 2), at(3, 0, 3), at(4, 0, 4), at(130, 0, 1), at(131, 0, 2), at(1, 0, 130)];
    const handles = field.plant(places, (handle, _place, i) => handle.setSize(i + 1, 10 * (i + 1)));
    // the last sprite of the first chunk moves into the slot of the one freed
    field.freeInstance(handles[1]!);
    const kept = handles.filter((_, i) => i !== 1);
    const copied = vi.spyOn(VertexObjectBuffer.prototype, 'toAttributeArrays');

    field.clear();

    expect(copied).toHaveBeenCalledTimes(3);
    for (const handle of kept) {
      const i = handles.indexOf(handle);
      expect([handle.x, handle.z, handle.width, handle.height]).toEqual([places[i]!.x, places[i]!.z, i + 1, 10 * (i + 1)]);
    }
    field.dispose();
  });

  test('clear() lets go of the handles written since the last update()', async () => {
    const gc = (globalThis as {gc?: () => void}).gc;
    expect(gc, 'the workers run with --expose-gc').toBeTypeOf('function');
    const field = makeField();
    field.plant([at(5, 0, 5)]);
    // planted, written and cleared in a scope of its own, so that nothing in this test holds it
    const ref = ((): WeakRef<object> => {
      const [handle] = field.plant([at(1, 0, 1)]);
      handle!.setSize(2, 2);
      field.clear();
      return new WeakRef(handle!);
    })();
    // a WeakRef keeps its target alive until the job it was made in has ended
    await new Promise((resolve) => setTimeout(resolve, 0));
    gc!();

    expect(ref.deref(), 'the written handle').toBeUndefined();
    field.dispose();
  });

  test('update() updates every chunk', () => {
    const field = makeField();
    field.plant([at(1, 0, 1), at(130, 0, 1)]);
    const spies = field.chunks.map((chunk) => vi.spyOn(chunk, 'update'));

    field.update();

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    field.dispose();
  });

  test('a chunk whose update() throws stops neither the uploads of the chunks after it nor the refusal of a move', () => {
    const field = new SpriteField(DissolvingKind, {chunkSize: 120, extent: 2});
    const [moved, , later] = field.plant([at(1, 0, 1), at(2, 0, 2), at(130, 0, 1)]);
    let broken = false;
    field.bindUniform('dissolveEdgeColor', {
      type: 'vec3',
      write: (out: Vector3) => {
        if (broken) throw new Error('the source broke');
        out.set(0, 0, 0);
      },
    });
    field.update();
    const second = field.chunks[1]!;
    const versions = () => versionsOf(field).slice(-Object.keys(second.geometry!.attributes).length);
    expect(second.spritePool!.getVO(0)!.x).toBe(130);
    const before = versions();

    broken = true;
    moved!.x = 120 * 2 ** 25;
    later!.setSize(3, 3);

    let thrown: unknown;
    try {
      field.update();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(AggregateError);
    const messages = (thrown as AggregateError).errors.map((error: Error) => error.message);
    expect(messages).toHaveLength(3);
    expect(messages.filter((message) => message.includes('a handle was moved outside the squares'))).toHaveLength(1);
    expect(
      messages.filter((message) => message.includes('dissolveEdgeColor') && message.includes('the source broke')),
    ).toHaveLength(2);
    // the chunk after the one that threw first uploaded the write of the frame
    expect(versions()).not.toEqual(before);
    field.dispose();
  });

  test("dispose() releases chunks and the material, keeps the caller's textures, and is idempotent", () => {
    const texture = new Texture();
    const textureDisposed = vi.fn();
    texture.addEventListener('dispose', textureDisposed);
    const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, textures: {colorMap: texture}});
    const parent = new Group();
    parent.add(field);
    const handles = field.plant([at(1, 0, 1), at(130, 0, 1)]);
    const chunks = field.chunks;
    const material = chunks[0]!.material!;
    const materialDisposed = vi.fn();
    material.addEventListener('dispose', materialDisposed);

    field.dispose();
    field.dispose();

    expect(materialDisposed).toHaveBeenCalledTimes(1);
    expect(textureDisposed).not.toHaveBeenCalled();
    expect(chunks.every((chunk) => chunk.geometry === undefined)).toBe(true);
    expect(field.parent).toBeNull();
    expect(field.chunks).toHaveLength(0);
    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(handles[1]!.x).toBe(130);
    // a disposed field plants nothing
    expect(field.plant([at(1, 0, 1)])).toEqual([]);
    expectNothingBuilt(field as unknown as SpriteField<Api>);
    texture.dispose();
  });

  describe('growth', () => {
    test('createInstance() builds a chunk of 64 and grows it', () => {
      const field = makeField();
      const handles = Array.from({length: 64}, (_, i) => field.createInstance(i, 0, 5));
      const [chunk] = field.chunks;
      expect(chunk!.spritePool!.capacity).toBe(64);

      handles.push(field.createInstance(64, 0, 5));

      expect(field.chunks).toEqual([chunk]);
      expect(chunk!.spritePool!.capacity).toBe(128);
      expect(chunk!.spritePool!.usedCount).toBe(65);
      handles.forEach((handle, i) => {
        expect(handle.alive).toBe(true);
        expect([handle.x, handle.y, handle.z]).toEqual([i, 0, 5]);
      });
      field.dispose();
    });

    test('a grown chunk keeps its bounding sphere and logs nothing', () => {
      const info = vi.spyOn(console, 'info');
      const field = makeField();
      for (let i = 0; i < 64; i++) field.createInstance(i, i % 3, 5 + (i % 7));
      field.update();
      const before = field.chunks[0]!.geometry;

      field.createInstance(100, 9, 110);
      field.update();

      const [chunk] = field.chunks;
      expect(chunk!.geometry).not.toBe(before);
      expectSphereHoldsFeet(chunk!, 2);
      expect(info).not.toHaveBeenCalled();
      field.dispose();
    });

    test('a handle planted by plant() reads and writes its sprite after a later plant() grows its chunk', () => {
      const info = vi.spyOn(console, 'info');
      const field = makeField();
      const [handle] = field.plant([at(1, 0, 1)]);
      handle!.setSize(3, 4);

      field.plant(square(5, 2));

      const [chunk] = field.chunks;
      expect(chunk!.spritePool!.capacity).toBeGreaterThanOrEqual(6);
      expect([handle!.x, handle!.width, handle!.height]).toEqual([1, 3, 4]);
      handle!.setSize(5, 6);
      expect(chunk!.spritePool!.getVO(0)!.width).toBe(5);
      expect(info).not.toHaveBeenCalled();
      field.dispose();
    });
  });

  describe('moves and bounds', () => {
    test('a write through a handle marks its sprite for upload', () => {
      const field = makeField();
      const [handle] = field.plant([at(1, 0, 1)]);
      const pool = field.chunks[0]!.spritePool!;
      const touched = vi.spyOn(pool, 'touchVO');

      handle!.setSize(2, 3);
      handle!.y = 4;

      expect(touched.mock.calls).toEqual([[pool.getVO(0)], [pool.getVO(0)]]);
      field.dispose();
    });

    test('setPosition() across a border moves the sprite on update()', () => {
      const field = new SpriteField(TintedKind, {chunkSize: 120, extent: 2});
      const [handle, neighbour] = field.plant([at(10, 0, 10), at(300, 0, 10)]);
      const [left, right] = field.chunks;
      handle!.setColorValues(0.25, 0.5, 0.75, 1);
      handle!.setSize(3, 4);

      handle!.setPosition(130, 1, 10);

      // the move waits for update()
      expect(field.chunks).toEqual([left, right]);
      expect(handle!.x).toBe(130);

      field.update();

      // the square the sprite left is empty and goes; the one it entered gets a chunk
      expect(left!.geometry).toBeUndefined();
      expect(field.children).not.toContain(left);
      expect(field.chunks).toHaveLength(2);
      const entered = field.chunks.find((chunk) => chunk !== right)!;
      expect(entered.spritePool!.usedCount).toBe(1);
      expect(handle!.alive).toBe(true);
      expect([handle!.x, handle!.y, handle!.z, handle!.width, handle!.height]).toEqual([130, 1, 10, 3, 4]);
      expect([handle!.r, handle!.g, handle!.b, handle!.a]).toEqual([0.25, 0.5, 0.75, 1]);
      const sprite = entered.spritePool!.getVO(0)!;
      expect([sprite.x, sprite.r]).toEqual([130, 0.25]);
      handle!.setSize(5, 6);
      expect(sprite.width).toBe(5);
      expect(neighbour!.x).toBe(300);

      // into a square that has a chunk: no chunk built
      handle!.x = 310;
      field.update();

      expect(entered.geometry).toBeUndefined();
      expect(field.chunks).toEqual([right]);
      expect(right!.spritePool!.usedCount).toBe(2);
      expect([handle!.x, handle!.width, handle!.r]).toEqual([310, 5, 0.25]);
      field.dispose();
    });

    test('an accessor write that crosses a border moves the sprite', () => {
      const field = makeField();
      const [handle] = field.plant([at(10, 0, 10)]);
      const [before] = field.chunks;

      handle!.x = 130;
      field.update();

      expect(field.chunks).toHaveLength(1);
      expect(field.chunks[0]).not.toBe(before);
      expect(before!.geometry).toBeUndefined();
      expect(handle!.x).toBe(130);
      expectSphereHoldsFeet(field.chunks[0]!, 2);
      field.dispose();
    });

    test('a write within the square only redraws its bounds', () => {
      const field = makeField();
      const [handle] = field.plant([at(10, 0, 10), at(20, 0, 10)]);
      field.update();
      const [chunk] = field.chunks;
      const sphere = chunk!.geometry!.boundingSphere!;
      // the box of the feet is 10 wide: its centre, half its diagonal and the extent of 2
      expect([sphere.center.toArray(), sphere.radius]).toEqual([[15, 0, 10], 7]);
      const added = vi.spyOn(field, 'add');

      handle!.x = 0;
      field.update();

      expect(field.chunks).toEqual([chunk]);
      expect(added).not.toHaveBeenCalled();
      const moved = chunk!.geometry!.boundingSphere!;
      expect([moved.center.toArray(), moved.radius]).toEqual([[10, 0, 10], 12]);
      field.dispose();
    });

    test('extent set later widens every sphere on the next update()', () => {
      const field = makeField();
      field.plant([at(10, 0, 10), at(130, 0, 10)]);
      field.update();
      const before = field.chunks.map((chunk) => chunk.geometry!.boundingSphere!.radius);

      field.extent = 10;
      field.update();

      expect(field.extent).toBe(10);
      expect(field.chunks.map((chunk) => chunk.geometry!.boundingSphere!.radius)).toEqual(before.map((radius) => radius + 8));
      field.dispose();
    });

    test('extent refuses what is no finite number above 0', () => {
      const field = makeField();
      expect(() => (field.extent = -1)).toThrow(RangeError);
      expect(() => (field.extent = -1)).toThrow('SpriteField#extent: extent must be');
      expect(() => (field.extent = Number.NaN)).toThrow('SpriteField#extent: extent must be');
      expect(field.extent).toBe(2);
      field.dispose();
    });

    test('liveSpriteOf() answers the sprite and pool of a live handle, undefined for a freed one', () => {
      const field = makeField();
      const [handle] = field.plant([at(10, 0, 10)]);
      const live = liveSpriteOf(handle!)!;

      expect(live.pool).toBe(field.chunks[0]!.spritePool);
      expect(live.sprite).toBe(live.pool.getVO(0));

      field.freeInstance(handle!);
      expect(liveSpriteOf(handle!)).toBeUndefined();
      field.dispose();
    });

    test('a handle freed after a write stays where it was freed', () => {
      const field = makeField();
      const [handle, other] = field.plant([at(10, 0, 10), at(20, 0, 10)]);

      handle!.x = 130;
      field.freeInstance(handle!);
      field.update();

      expect(field.chunks).toHaveLength(1);
      expect(field.chunks[0]!.spritePool!.usedCount).toBe(1);
      expect(other!.alive).toBe(true);
      field.dispose();
    });

    test('a write that moves a sprite outside the squares a field tells apart throws on update() and leaves it in its chunk', () => {
      const field = makeField();
      const [handle, other] = field.plant([at(10, 0, 10), at(20, 0, 10)]);
      const [chunk] = field.chunks;

      handle!.x = 120 * 2 ** 25;
      other!.x = 30;

      expect(() => field.update()).toThrow(
        'SpriteField#update(): a handle was moved outside the squares a field tells apart — floor(x / chunkSize) and floor(z / chunkSize) must lie within [-33554432, 33554431], got {x: 4026531840, y: 0, z: 10}; its sprite stays in the chunk it was in',
      );
      expect(field.chunks).toEqual([chunk]);
      expect(handle!.x).toBe(120 * 2 ** 25);
      expectSphereHoldsFeet(chunk!, 2);

      // a write back into the squares moves it as any other
      handle!.x = 130;
      field.update();
      expect(field.chunks).toHaveLength(2);
      field.dispose();
    });
    test('a write that moves a sprite into a full chunk throws on update() and leaves it in its chunk', () => {
      const field = makeField();
      const [handle] = field.plant([at(10, 0, 10), at(20, 0, 10), at(130, 0, 10)]);
      const [left, right] = field.chunks;
      // full for the one read of the check alone: the bounds and the upload after it read the real count
      vi.spyOn(right!.spritePool!, 'usedCount', 'get').mockReturnValueOnce(2 ** 24);

      handle!.x = 140;

      expect(() => field.update()).toThrow(
        'SpriteField#update(): a handle was moved into the square (1, 0), which is full — a chunk holds at most 16777216 sprites; its sprite stays in the chunk it was in',
      );
      expect(field.chunks).toEqual([left, right]);
      expect(left!.spritePool!.usedCount).toBe(2);
      expect(handle!.x).toBe(140);
      field.dispose();
    });
    test('a chunk FeatureSprites refuses for a move leaves the sprite where it was and update() working', () => {
      const field = makeField();
      const [handle, other] = field.plant([at(10, 0, 10), at(20, 0, 10)]);
      const [chunk] = field.chunks;
      const updated = vi.spyOn(chunk!, 'update');
      refusal.chunksLeft = 0;

      handle!.x = 130;
      other!.x = 30;

      expect(() => field.update()).toThrow('FeatureSprites: refused for the test');
      // the frame went on: the bounds hold both sprites, the chunk uploaded
      expect(field.chunks).toEqual([chunk]);
      expect(chunk!.spritePool!.usedCount).toBe(2);
      expect(handle!.x).toBe(130);
      expectSphereHoldsFeet(chunk!, 2);
      expect(updated).toHaveBeenCalledTimes(1);

      // the list of the written handles is empty again: the next update() runs clean
      refusal.chunksLeft = Number.POSITIVE_INFINITY;
      expect(() => field.update()).not.toThrow();
      expect(updated).toHaveBeenCalledTimes(2);
      handle!.x = 131;
      field.update();
      expect(field.chunks).toHaveLength(2);
      field.dispose();
    });
  });

  describe('forEachWithin()', () => {
    const within = (field: SpriteField<Api>, x: number, z: number, radius: number) => {
      const found: unknown[] = [];
      field.forEachWithin(x, z, radius, (handle) => found.push(handle));
      return found;
    };

    test('answers the handles in the circle', () => {
      const field = makeField();
      // at distances 1, 5 and 9 from (0, 0), in squares (0, 0) and (-1, 0)
      const [one, five, nine] = field.plant([at(1, 3, 0), at(-5, 0, 0), at(0, 0, 9)]);

      expect(new Set(within(field, 0, 0, 6))).toEqual(new Set([one, five]));
      // the rim counts
      expect(new Set(within(field, 0, 0, 5))).toEqual(new Set([one, five]));
      expect(within(field, 0, 0, 0.5)).toEqual([]);
      expect(new Set(within(field, 0, 9, 1))).toEqual(new Set([nine]));
      field.dispose();
    });

    test('a circle over four squares reads all four', () => {
      const field = makeField();
      const handles = field.plant([at(1, 0, 1), at(-1, 0, 1), at(1, 0, -1), at(-1, 0, -1), at(200, 0, 200)]);
      expect(field.chunks).toHaveLength(5);

      expect(new Set(within(field, 0, 0, 2))).toEqual(new Set(handles.slice(0, 4)));
      // a circle wider than the field reads every chunk
      expect(new Set(within(field, 0, 0, 1e12))).toEqual(new Set(handles));
      field.dispose();
    });

    test('counts a handle written to a new place there before update() moves it, and each once', () => {
      const field = makeField();
      const [arrived, left, stays] = field.plant([at(500, 0, 500), at(1, 0, 1), at(2, 0, 2)]);

      // into the circle from a square the circle does not touch, out of it within a touched chunk
      arrived!.setPosition(3, 0, 3);
      left!.setPosition(300, 0, 1);
      stays!.setSize(2, 2);

      const found = within(field, 0, 0, 5);
      expect(found).toHaveLength(2);
      expect(new Set(found)).toEqual(new Set([arrived, stays]));

      field.update();
      expect(new Set(within(field, 0, 0, 5))).toEqual(new Set([arrived, stays]));
      expect(within(field, 300, 1, 1)).toEqual([left]);
      field.dispose();
    });

    test('calls back for no handle a callback before has freed', () => {
      const field = makeField();
      field.plant([at(1, 0, 1), at(2, 0, 2), at(130, 0, 1)]);
      const seen: unknown[] = [];

      field.forEachWithin(0, 0, 1000, (handle) => {
        seen.push(handle);
        field.clear();
      });

      expect(seen).toHaveLength(1);
      field.dispose();
    });
  });

  describe('refusals', () => {
    test('a kind without InstancePosition', () => {
      expect(() => new SpriteField(WithoutPosition, {chunkSize: 120, extent: 2})).toThrow(
        'new SpriteField(): the kind has no InstancePosition — a field places its sprites by their foot',
      );
    });

    test('a kind that is none', () => {
      expect(() => new SpriteField({} as typeof Kind, {chunkSize: 120, extent: 2})).toThrow(
        'new SpriteField(): the kind must be a sprite kind from defineSprite()',
      );
    });

    test('options that are no object', () => {
      expect(() => new SpriteField(Kind, null as unknown as SpriteFieldOptions<Api>)).toThrow(
        'new SpriteField(): the options must be an object, got null',
      );
    });

    test.each([
      ['chunkSize', 0],
      ['chunkSize', -1],
      ['chunkSize', Number.NaN],
      ['chunkSize', Number.POSITIVE_INFINITY],
      ['chunkSize', undefined],
      ['extent', 0],
      ['extent', Number.NaN],
      ['extent', '2'],
    ])('%s of %s', (name, value) => {
      expect(() => makeField({[name]: value})).toThrow(`new SpriteField(): ${name} must be a finite number above 0`);
    });

    test('the options the field sizes its chunks with itself', () => {
      expect(() => makeField({capacity: 10, grow: true} as Partial<SpriteFieldOptions<Api>>)).toThrow(
        "new SpriteField(): capacity, grow are the field's — it sizes and grows its chunks itself",
      );
      for (const name of ['geometry', 'material', 'maxCapacity']) {
        expect(() => makeField({[name]: 1} as Partial<SpriteFieldOptions<Api>>)).toThrow(
          `new SpriteField(): ${name} is the field's — it sizes and grows its chunks itself`,
        );
      }
    });

    test('options FeatureSprites and FeatureSpritesMaterial refuse, with their message', () => {
      const materialDisposed = vi.spyOn(FeatureSpritesMaterial.prototype, 'dispose');
      expect(() => makeField({attributeUsage: {static: ['nope']}})).toThrow(
        'FeatureSpritesGeometry: attributeUsage names "nope"',
      );
      // the material built for the chunks goes when a chunk refuses the options
      expect(materialDisposed).toHaveBeenCalledTimes(1);
      materialDisposed.mockRestore();
      expect(() => makeField({attributeUsage: 'static' as unknown as SpriteFieldOptions<Api>['attributeUsage']})).toThrow(
        'new SpriteField(): attributeUsage must be an object, got "static"',
      );
      expect(() => makeField({uniforms: 'wave' as unknown as SpriteFieldOptions<Api>['uniforms']})).toThrow(
        'FeatureSpritesMaterial: uniforms must be an object of values by name, got "wave"',
      );
      expect(() => makeField({passes: 'all' as unknown as SpriteFieldOptions<Api>['passes']})).toThrow(
        'FeatureSprites: passes is a list of passes, got "all"',
      );
    });

    test('a place whose coordinates are not finite plants nothing', () => {
      const field = makeField();
      const places = [at(1, 0, 1), at(130, 0, 1), at(2, 0, 2), at(Number.NaN, 0, 3)];

      expect(() => field.plant(places)).toThrow('SpriteField#plant(): places[3].x must be a finite number, got NaN');
      expect(() => field.plant([at(1, Number.POSITIVE_INFINITY, 1)])).toThrow(
        'SpriteField#plant(): places[0].y must be a finite number',
      );
      expect(() => field.plant([at(1, 0, 1), {x: 1, y: 0} as SpriteFieldPlace])).toThrow(
        'SpriteField#plant(): places[1].z must be a finite number, got undefined',
      );
      expectNothingBuilt(field);
      field.dispose();
    });

    test('places that are no list, a place that is no object, an init that is no function', () => {
      const field = makeField();

      expect(() => field.plant(at(1, 0, 1) as unknown as SpriteFieldPlace[])).toThrow(
        'SpriteField#plant(): places is a list of {x, y, z}, got',
      );
      expect(() => field.plant([at(1, 0, 1), null as unknown as SpriteFieldPlace])).toThrow(
        'SpriteField#plant(): places[1] must be an object {x, y, z}, got null',
      );
      expect(() => field.plant([at(1, 0, 1)], 'init' as unknown as () => void)).toThrow(
        'SpriteField#plant(): init must be a function, got "init"',
      );
      expectNothingBuilt(field);
      field.dispose();
    });

    test('a chunk FeatureSprites refuses in the middle of plant() leaves nothing half-built', () => {
      const field = makeField();
      field.plant([at(1, 0, 1)]);
      const [kept] = field.chunks;
      const added = vi.spyOn(field, 'add');
      refusal.chunksLeft = 1;

      expect(() => field.plant([at(2, 0, 2), at(130, 0, 1), at(260, 0, 1)])).toThrow('FeatureSprites: refused for the test');

      expect(field.chunks).toEqual([kept]);
      expect(field.children).toEqual([kept]);
      expect(kept!.spritePool!.usedCount).toBe(1);
      // the one chunk built before the refusal was disposed on the way out
      const built = added.mock.calls.map(([chunk]) => chunk as FeatureSprites<Api>);
      expect(built).toHaveLength(1);
      expect(built[0]!.geometry).toBeUndefined();
      field.dispose();
    });

    test('a square plant() would fill beyond what a chunk holds plants nothing', () => {
      const field = makeField();
      field.plant([at(1, 0, 1)]);
      const [kept] = field.chunks;
      const used = vi.spyOn(kept!.spritePool!, 'usedCount', 'get').mockReturnValue(2 ** 24 - 1);

      expect(() => field.plant([at(130, 0, 1), at(2, 0, 2), at(3, 0, 3)])).toThrow(
        'SpriteField#plant(): the square (0, 0) would hold 16777217 sprites, more than the 16777216 a chunk holds — give the field a smaller chunkSize',
      );

      used.mockRestore();
      expect(field.chunks).toEqual([kept]);
      expect(kept!.spritePool!.usedCount).toBe(1);
      field.dispose();
    });

    test('a place outside the squares a field tells apart', () => {
      const field = makeField();
      // a square is told apart from another in [-2^25, 2^25 - 1], the range of packTileCoords(); a
      // foot is stored as float32, which steps by 256 this far out
      const lowest = -120 * 2 ** 25;
      const below = lowest - 256;

      expect(() => field.plant([at(1, 0, 1), at(120 * 2 ** 25, 0, 0)])).toThrow(
        'SpriteField#plant(): places[1] lies outside the squares a field tells apart — floor(x / chunkSize) and floor(z / chunkSize) must lie within [-33554432, 33554431], got {x: 4026531840, y: 0, z: 0}',
      );
      expect(() => field.plant([at(0, 0, below)])).toThrow('SpriteField#plant(): places[0] lies outside the squares');
      expect(() => field.createInstance(0, 0, below)).toThrow(
        'SpriteField#createInstance(): the place lies outside the squares a field tells apart — floor(x / chunkSize) and floor(z / chunkSize) must lie within [-33554432, 33554431], got {x: 0, y: 0, z: -4026532096}',
      );
      expectNothingBuilt(field);

      // the lowest square is one of them
      field.plant([at(lowest, 0, lowest)]);
      field.createInstance(lowest, 0, lowest);
      expect(field.chunks).toHaveLength(1);
      field.dispose();
    });

    test('createInstance() of a place whose coordinates are not finite', () => {
      const field = makeField();

      expect(() => field.createInstance(Number.NaN, 0, 0)).toThrow(
        'SpriteField#createInstance(): x must be a finite number, got NaN',
      );
      expect(() => field.createInstance(0, Number.POSITIVE_INFINITY, 0)).toThrow(
        'SpriteField#createInstance(): y must be a finite number, got Infinity',
      );
      expect(() => field.createInstance(0, 0, '1' as unknown as number)).toThrow(
        'SpriteField#createInstance(): z must be a finite number, got "1"',
      );
      expectNothingBuilt(field);
      field.dispose();
    });

    test('createInstance() into a full chunk names the square', () => {
      const field = makeField();
      field.createInstance(1, 0, -1);
      const [chunk] = field.chunks;
      vi.spyOn(chunk!.spritePool!, 'usedCount', 'get').mockReturnValueOnce(2 ** 24);

      expect(() => field.createInstance(2, 0, -2)).toThrow(
        'SpriteField#createInstance(): the square (0, -1) is full — a chunk holds at most 16777216 sprites; give the field a smaller chunkSize',
      );
      field.dispose();
    });

    test('createInstance() on a disposed field', () => {
      const field = makeField();
      field.dispose();

      expect(() => field.createInstance(1, 0, 1)).toThrow('SpriteField#createInstance(): the field is disposed');
      expectNothingBuilt(field);
    });

    test('forEachWithin() of a circle that is none', () => {
      const field = makeField();
      const callback = () => {};

      expect(() => field.forEachWithin(Number.NaN, 0, 1, callback)).toThrow(
        'SpriteField#forEachWithin(): x must be a finite number, got NaN',
      );
      expect(() => field.forEachWithin(0, Number.NEGATIVE_INFINITY, 1, callback)).toThrow(
        'SpriteField#forEachWithin(): z must be a finite number, got -Infinity',
      );
      for (const radius of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
        expect(() => field.forEachWithin(0, 0, radius, callback)).toThrow(
          'SpriteField#forEachWithin(): radius must be a finite number above 0',
        );
      }
      expect(() => field.forEachWithin(0, 0, 1, 'each' as unknown as () => void)).toThrow(
        'SpriteField#forEachWithin(): callback must be a function, got "each"',
      );
      field.dispose();
    });
  });

  describe('uniforms, textures and bindings', () => {
    const uniform = (sprites: Pick<FeatureSprites, 'uniforms'>, name: string) => sprites.uniforms![name]!.value;
    const wavingField = (options: Record<string, unknown> = {}) =>
      new SpriteField(WavingKind, {chunkSize: 120, extent: 2, ...options});
    const constant = {
      type: 'vec4' as const,
      write: (out: Vector4) => {
        out.set(1, 2, 3, 4);
      },
    };

    test('setUniform() reaches every chunk at once', () => {
      const field = wavingField();
      field.plant([at(5, 0, 5), at(200, 0, 5)]);

      field.setUniform('waveAmplitude', 0.4);

      expect(field.chunks).toHaveLength(2);
      for (const chunk of field.chunks) expect(uniform(chunk, 'waveAmplitude')).toBeCloseTo(0.4);
      field.dispose();
    });

    test('a chunk built later starts with the uniforms and textures set before', () => {
      const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes: [ShadowPass]});
      const texture = new Texture();
      field.setUniform('shadowColor', 0.25, 0.5, 0.75, 1);
      field.setTexture('colorMap', texture);
      field.createInstance(5, 0, 5);

      field.createInstance(500, 0, 5);

      expect(field.chunks).toHaveLength(2);
      for (const chunk of field.chunks) {
        expect((uniform(chunk, 'shadowColor') as Vector4).toArray()).toEqual([0.25, 0.5, 0.75, 1]);
        expect(chunk.getTexture('colorMap')).toBe(texture);
        expect(chunk.passes['shadow']!.material.uniforms['shadowColor']!.value).toBe(uniform(chunk, 'shadowColor'));
      }
      field.dispose();
    });

    test('bindUniform() writes on update(), unbindUniform() ends it — for chunks built before and after', () => {
      const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes: [ShadowPass]});
      field.createInstance(5, 0, 5);
      field.bindUniform('groundPlane', constant);
      field.createInstance(500, 0, 5);

      field.update();

      for (const chunk of field.chunks) expect((uniform(chunk, 'groundPlane') as Vector4).toArray()).toEqual([1, 2, 3, 4]);

      field.unbindUniform('groundPlane');
      field.setUniform('groundPlane', 9, 9, 9, 9);
      field.update();
      field.createInstance(900, 0, 5);
      field.update();

      expect(field.chunks).toHaveLength(3);
      for (const chunk of field.chunks) expect((uniform(chunk, 'groundPlane') as Vector4).toArray()).toEqual([9, 9, 9, 9]);
      field.dispose();
    });

    test('after unbindUniform() with passes a chunk built later starts at the value the binding wrote last', () => {
      const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes: [ShadowPass]});
      field.createInstance(5, 0, 5);
      field.bindUniform('groundPlane', constant);
      field.update();

      field.unbindUniform('groundPlane');
      field.createInstance(500, 0, 5);
      field.update();

      expect(field.chunks).toHaveLength(2);
      for (const chunk of field.chunks) expect((uniform(chunk, 'groundPlane') as Vector4).toArray()).toEqual([1, 2, 3, 4]);
      field.dispose();
    });

    test('bindUniform() without passes writes the shared material, for chunks built before and after', () => {
      const field = new SpriteField(DissolvingKind, {chunkSize: 120, extent: 2});
      const colour = {
        type: 'vec3' as const,
        write: (out: Vector3) => {
          out.set(0.1, 0.2, 0.3);
        },
      };
      field.createInstance(5, 0, 5);
      field.bindUniform('dissolveEdgeColor', colour);
      field.createInstance(500, 0, 5);

      field.update();

      expect(field.chunks).toHaveLength(2);
      for (const chunk of field.chunks) {
        expect((uniform(chunk, 'dissolveEdgeColor') as Vector3).toArray().map((v) => Math.round(v * 10))).toEqual([1, 2, 3]);
      }
      field.dispose();
    });

    test('getTexture() answers what setTexture() set, also without a chunk; touchTexture() reaches every material', () => {
      for (const passes of [undefined, [ShadowPass]]) {
        const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes});
        const texture = new Texture();
        expect(field.getTexture('colorMap')).toBeUndefined();

        field.setTexture('colorMap', texture);
        expect(field.getTexture('colorMap')).toBe(texture);

        field.plant([at(5, 0, 5), at(200, 0, 5)]);
        const touched = field.chunks.map((chunk) => vi.spyOn(chunk.material!, 'touchTexture'));
        field.touchTexture('colorMap');
        // without passes the chunks share one material: touched once, which every chunk sees
        for (const spy of touched) expect(spy).toHaveBeenCalledWith('colorMap');
        if (passes === undefined) expect(field.chunks[0]!.material).toBe(field.chunks[1]!.material);

        field.dispose();
        expect(field.getTexture('colorMap')).toBeUndefined();
      }
    });

    test('the refusals of FeatureSprites come through with its message, also without a chunk', () => {
      for (const passes of [undefined, [ShadowPass]]) {
        const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes});
        const sprites = new FeatureSprites(TexturedKind, {passes});
        const refused = (call: (target: Pick<SpriteField<object>, 'setUniform' | 'bindUniform' | 'setTexture'>) => void) => {
          let expected: unknown;
          try {
            call(sprites);
          } catch (error) {
            expected = error;
          }
          expect(expected).toBeInstanceOf(Error);
          expect(() => call(field)).toThrow((expected as Error).message);
        };
        refused((t) => t.setUniform('nope', 1));
        refused((t) => t.bindUniform('nope', constant));
        refused((t) => t.setTexture('colorMap', {} as never));
        sprites.dispose();
        field.dispose();
      }
    });

    test('setTexture(name, undefined) clears the texture, and a chunk built later starts without it', () => {
      const field = new SpriteField(TexturedKind, {chunkSize: 120, extent: 2, passes: [ShadowPass]});
      field.setTexture('colorMap', new Texture());
      field.setTexture('colorMap', undefined);

      field.createInstance(5, 0, 5);

      expect(field.getTexture('colorMap')).toBeUndefined();
      expect(field.chunks[0]!.getTexture('colorMap')).toBeUndefined();
      field.dispose();
    });

    test('a disposed field does nothing', () => {
      const field = wavingField();
      field.dispose();

      expect(() => {
        field.setUniform('waveAmplitude', 1);
        field.bindUniform('waveAmplitude', constant);
        field.unbindUniform('waveAmplitude');
        field.setTexture('x', new Texture());
        field.touchTexture('x');
      }).not.toThrow();
    });
  });
});
