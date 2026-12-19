import {Group, Texture} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';

import {defineSprite} from '../sprites/defineSprite.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {FeatureSpritesMaterial} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import {BillboardPlacement} from '../sprites/features/BillboardPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {TextureColor} from '../sprites/features/TextureColor.js';
import {ReflectionPass} from '../sprites/passes/passPresets.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {defineFeature} from '../sprites/SpriteFeature.js';
import {SpriteField, type SpriteFieldOptions, type SpriteFieldPlace} from './SpriteField.js';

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
// every built-in placement reads an instancePosition, so only a placement of its own goes without
const WithoutPosition = defineSprite({
  base: QuadBase,
  features: [defineFeature({name: 'fixedPlacement', placement: (local) => local}), QuadSize],
});

type Api = NonNullable<(typeof Kind)['__api']>;

const makeField = (options: Partial<SpriteFieldOptions<Api>> = {}) =>
  new SpriteField(Kind, {chunkSize: 120, extent: 2, ...options});

const at = (x: number, y: number, z: number): SpriteFieldPlace => ({x, y, z});

const square = (n: number, x0: number) => Array.from({length: n}, (_, i) => at(x0 + (i % 100), 0, 5));

function expectNothingBuilt(field: SpriteField<Api>) {
  expect(field.children).toHaveLength(0);
  expect(field.chunks).toHaveLength(0);
}

describe('SpriteField', () => {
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

  test('update() updates every chunk', () => {
    const field = makeField();
    field.plant([at(1, 0, 1), at(130, 0, 1)]);
    const spies = field.chunks.map((chunk) => vi.spyOn(chunk, 'update'));

    field.update();

    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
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
      refusal.chunksLeft = 1;

      expect(() => field.plant([at(2, 0, 2), at(130, 0, 1), at(260, 0, 1)])).toThrow('FeatureSprites: refused for the test');

      expect(field.chunks).toEqual([kept]);
      expect(field.children).toEqual([kept]);
      expect(kept!.spritePool!.usedCount).toBe(1);
      field.dispose();
    });
  });
});
