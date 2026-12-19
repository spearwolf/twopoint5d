import {
  BoxGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Vector3,
} from 'three/webgpu';
import {afterEach, describe, expect, expectTypeOf, test, vi} from 'vitest';

import {FeatureMeshes} from '../meshes/FeatureMeshes.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {ImpostorField, type ImpostorFieldHandle} from './ImpostorField.js';
import {SpriteField} from './SpriteField.js';

afterEach(() => {
  vi.restoreAllMocks();
});

// a sheet as bakeImpostor() builds it, without a renderer: a target of two textures and a hull
const makeSheet = (center = new Vector3(0, 3, 4), radius = 2) =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center,
    radius,
  });

const makeParts = () => new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial());

const camera = new PerspectiveCamera();

const spriteFieldsOf = (field: Group) => field.children.filter((child) => child instanceof SpriteField);
const meshesOf = (field: Group) => field.children.filter((child) => child instanceof FeatureMeshes);

// the handle of the sprite of an object, found where it stands
const spriteHandleOf = (field: Group, handle: {x: number; z: number}, species = 0) => {
  const found: Record<string, unknown>[] = [];
  spriteFieldsOf(field)[species]!.forEachWithin(handle.x, handle.z, 0.001, (sprite) => found.push(sprite));
  expect(found).toHaveLength(1);
  return found[0]!;
};

const oakField = (options: {shadow?: boolean} = {}) => {
  const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9, ...options});
  const sheet = makeSheet();
  const parts = makeParts();
  field.addSpecies('oak', {sheet, parts});
  return {field, sheet, parts};
};

const errorOf = (fn: () => unknown): Error => {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error('errorOf: nothing was thrown');
};

describe('ImpostorField', () => {
  test('addSpecies() builds a sprite field over the sheet and a model of nearLimit instances', () => {
    const {field, sheet} = oakField();

    const [sprites] = spriteFieldsOf(field);
    const [meshes] = meshesOf(field);
    expect(spriteFieldsOf(field)).toHaveLength(1);
    expect(meshesOf(field)).toHaveLength(1);
    expect(sprites!.chunkSize).toBe(50);
    expect(sprites!.getTexture('impostorColor')).toBe(sheet.options.textures.impostorColor);
    expect(sprites!.getTexture('impostorHulls')).toBe(sheet.options.textures.impostorHulls);
    expect(meshes!.instancePool!.capacity).toBe(4);
    expect(field.nearLimit).toBe(4);
    expect(field.chunkSize).toBe(50);
    // nothing near, nothing drawn: every part is culled against a sphere that holds nothing
    for (const mesh of meshes!.meshes) {
      expect(mesh.frustumCulled).toBe(true);
      expect(mesh.geometry.boundingSphere!.isEmpty()).toBe(true);
    }
  });

  test('addSpecies() keeps every attribute of the model static', () => {
    const {field} = oakField();
    const [meshes] = meshesOf(field);
    const geometry = meshes!.meshes[0]!.geometry;
    for (const name of ['instancePosition', 'yaw', 'scale', 'visible', 'dissolve']) {
      const attribute = geometry.getAttribute(name);
      const usage = 'isInterleavedBufferAttribute' in attribute ? attribute.data.usage : attribute.usage;
      expect(usage, name).toBe(35044 /* StaticDrawUsage */);
    }
  });

  test('species() answers the name, the sheet and the parts', () => {
    const {field, sheet, parts} = oakField();
    const species = field.species('oak');
    expect(species.name).toBe('oak');
    expect(species.sheet).toBe(sheet);
    expect(species.parts).toBe(parts);
    expect(field.addSpecies('fir', {sheet, parts}).name).toBe('fir');
  });

  test('plant() answers handles in the order of places, standing where the place says', () => {
    const {field} = oakField();
    const handles = field.plant('oak', [
      {x: 1, y: 2, z: 3, yaw: 0.5, scale: 1.5},
      {x: 10, y: 0, z: -20},
    ]);

    expect(handles).toHaveLength(2);
    const [a, b] = handles;
    expect([a!.x, a!.y, a!.z, a!.yaw, a!.scale]).toEqual([1, 2, 3, 0.5, 1.5]);
    expect([b!.x, b!.y, b!.z, b!.yaw, b!.scale]).toEqual([10, 0, -20, 0, 1]);
    expect(a!.species).toBe('oak');
    expect(a!.alive).toBe(true);
    const sprite = spriteHandleOf(field, a!);
    expect([sprite['yaw'], sprite['scale'], sprite['visible'], sprite['fieldNear']]).toEqual([0.5, 1.5, 1, 0]);
  });

  test('createInstance() answers the handle of one object', () => {
    const {field} = oakField();
    const handle = field.createInstance('oak', {x: 12, y: 0, z: -40, yaw: 1.25, scale: 0.75});
    expect([handle.x, handle.y, handle.z, handle.yaw, handle.scale]).toEqual([12, 0, -40, 1.25, 0.75]);
    expect(handle.species).toBe('oak');
  });

  test('the object cache grows past its first size and keeps every object where it stands', () => {
    const {field} = oakField();
    const places = Array.from({length: 40}, (_, i) => ({x: i, y: 0, z: 0}));
    const handles = field.plant('oak', places);
    const more = field.createInstance('oak', {x: 100, y: 0, z: 0, scale: 2});
    for (const handle of handles.slice(0, 20)) field.freeInstance(handle);
    field.update(camera);

    expect(handles.slice(20).map((handle) => handle.x)).toEqual(places.slice(20).map(({x}) => x));
    expect(more.scale).toBe(2);
  });

  test('a handle writes its sprite', () => {
    const {field} = oakField();
    const [handle] = field.plant('oak', [{x: 1, y: 0, z: 1}]);
    expectTypeOf(handle!.dissolve).toEqualTypeOf<number>();

    handle!.dissolve = 1;
    handle!.setPosition(2, 0, 3);

    const sprite = spriteHandleOf(field, {x: 2, z: 3});
    expect(sprite['dissolve']).toBe(1);
    expect(handle!.dissolve).toBe(1);
  });

  test('the handle has the API of the mesh kind only', () => {
    const {field} = oakField();
    const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
    for (const name of ['setPosition', 'x', 'y', 'z', 'yaw', 'scale', 'visible', 'dissolve', 'alive', 'species']) {
      expect(name in handle!, name).toBe(true);
    }
    for (const name of ['fieldNear', 'impostorView', 'impostorHull', 'setFieldNear']) expect(name in handle!, name).toBe(false);
    expect(Object.keys(handle!)).toEqual(['alive', 'species']);
  });

  test('freeInstance() frees the sprite; a freed handle reads its last values and refuses writes', () => {
    const {field} = oakField();
    const [a, b] = field.plant('oak', [
      {x: 1, y: 2, z: 3, yaw: 0.25},
      {x: 60, y: 0, z: 0},
    ]);
    a!.dissolve = 0.5;

    field.freeInstance(a!);

    expect(a!.alive).toBe(false);
    expect([a!.x, a!.y, a!.z, a!.yaw, a!.dissolve]).toEqual([1, 2, 3, 0.25, 0.5]);
    expect(() => {
      a!.dissolve = 1;
    }).toThrow('ImpostorField: the handle was freed — check handle.alive before writing');
    expect(() => a!.setPosition(0, 0, 0)).toThrow('ImpostorField: the handle was freed — check handle.alive before writing');
    // the square of a held no other sprite: its chunk went with it
    expect(spriteFieldsOf(field)[0]!.chunks).toHaveLength(1);
    expect(b!.alive).toBe(true);
    expect(b!.x).toBe(60);
  });

  test('freeInstance() twice, of a foreign handle and of something that is none does nothing', () => {
    const {field} = oakField();
    const other = oakField().field;
    const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
    const [foreign] = other.plant('oak', [{x: 0, y: 0, z: 0}]);

    field.freeInstance(handle!);
    field.freeInstance(handle!);
    field.freeInstance(foreign!);
    field.freeInstance(null as never);
    field.freeInstance(3 as never);

    expect(foreign!.alive).toBe(true);
    expect(spriteFieldsOf(other)[0]!.chunks).toHaveLength(1);
  });

  test('a handle freed after a write is passed over by update()', () => {
    const {field} = oakField();
    const [a, b] = field.plant('oak', [
      {x: 0, y: 0, z: 0},
      {x: 5, y: 0, z: 0},
    ]);
    a!.scale = 5;
    b!.scale = 2;
    field.freeInstance(a!);

    field.update(camera);

    // the freed handle wrote 5, but only the scale of a live object widens the extent
    expect(spriteFieldsOf(field)[0]!.extent).toBeCloseTo(2 * 7);
  });

  test('clear() frees every object and keeps the species and the children of the caller', () => {
    const {field} = oakField();
    const own = new Group();
    field.add(own);
    const handles = field.plant('oak', [
      {x: 0, y: 0, z: 0},
      {x: 80, y: 0, z: 80},
    ]);
    handles[0]!.dissolve = 0.5;

    expect(field.clear()).toBe(field);

    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(handles[0]!.dissolve).toBe(0.5);
    expect(spriteFieldsOf(field)[0]!.chunks).toHaveLength(0);
    expect(meshesOf(field)[0]!.instancePool!.usedCount).toBe(0);
    expect(own.parent).toBe(field);
    field.update(camera);
    const [again] = field.plant('oak', [{x: 1, y: 0, z: 1}]);
    expect(again!.alive).toBe(true);
    expect(field.species('oak').name).toBe('oak');
  });

  test("dispose() keeps what is the caller's", () => {
    const {field, sheet, parts} = oakField();
    const scene = new Group();
    scene.add(field);
    const material = new MeshBasicNodeMaterial();
    const fir = makeParts();
    field.addSpecies('fir', {sheet, parts: fir, materials: material});
    const handle = field.createInstance('oak', {x: 0, y: 0, z: 0});
    const released = vi.fn();
    const children = [...spriteFieldsOf(field), ...meshesOf(field)];
    for (const child of children) child.addEventListener('dispose', released);
    const callers: {addEventListener(type: 'dispose', listener: () => void): void}[] = [
      ...Object.values(sheet.options.textures),
      parts.geometry,
      parts.material,
      fir.geometry,
      fir.material,
      material,
    ];
    const lost = vi.fn();
    for (const object of callers) object.addEventListener('dispose', lost);

    field.dispose();
    field.dispose();

    expect(released).toHaveBeenCalledTimes(4);
    expect(lost).not.toHaveBeenCalled();
    expect(field.parent).toBeNull();
    expect(handle.alive).toBe(false);
    expect(field.plant('oak', [{x: 0, y: 0, z: 0}])).toEqual([]);
    expect(() => field.createInstance('oak', {x: 0, y: 0, z: 0})).toThrow(
      'ImpostorField#createInstance(): the field is disposed',
    );
    expect(() => field.addSpecies('elm', {sheet, parts})).toThrow('ImpostorField#addSpecies(): the field is disposed');
    expect(() => field.update(camera)).not.toThrow();
    // the sheet stays usable
    expect(sheet.options.textures.impostorColor).toBeDefined();
  });

  test('a scale beyond the largest so far widens the extent', () => {
    const {field} = oakField();
    const [sprites] = spriteFieldsOf(field);
    // |center| + radius = 5 + 2, at scale 1 at least
    expect(sprites!.extent).toBeCloseTo(7);

    const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0, scale: 2}]);
    expect(sprites!.extent).toBeCloseTo(14);
    field.plant('oak', [{x: 1, y: 0, z: 0, scale: 0.5}]);
    expect(sprites!.extent).toBeCloseTo(14);

    handle!.scale = 3;
    field.update(camera);
    expect(sprites!.extent).toBeCloseTo(21);
  });

  test('with shadow the extent is three times as far', () => {
    const {field} = oakField({shadow: true});
    const [sprites] = spriteFieldsOf(field);
    expect(sprites!.extent).toBeCloseTo(21);
    field.createInstance('oak', {x: 0, y: 0, z: 0, scale: 2});
    expect(sprites!.extent).toBeCloseTo(42);
  });

  test('shadow gives every chunk the shadow pass', () => {
    const {field} = oakField({shadow: true});
    field.plant('oak', [
      {x: 0, y: 0, z: 0},
      {x: 80, y: 0, z: 0},
    ]);
    const {chunks} = spriteFieldsOf(field)[0]!;
    expect(chunks).toHaveLength(2);
    for (const chunk of chunks) expect(chunk.passes['shadow']).toBeDefined();

    const plain = oakField().field;
    plain.plant('oak', [{x: 0, y: 0, z: 0}]);
    expect(spriteFieldsOf(plain)[0]!.chunks[0]!.passes['shadow']).toBeUndefined();
  });

  test('update() updates every sprite field and every model', () => {
    const {field, sheet, parts} = oakField();
    field.addSpecies('fir', {sheet, parts});
    const spriteUpdate = vi.spyOn(SpriteField.prototype, 'update');
    const meshUpdate = vi.spyOn(FeatureMeshes.prototype, 'update');

    field.update(camera);

    expect(spriteUpdate).toHaveBeenCalledTimes(2);
    expect(meshUpdate).toHaveBeenCalledTimes(2);
  });

  test('what one update() throws keeps no other from running, and comes out after them', () => {
    const {field, sheet, parts} = oakField();
    field.addSpecies('fir', {sheet, parts});
    const meshUpdate = vi.spyOn(FeatureMeshes.prototype, 'update');
    const spriteUpdate = vi.spyOn(SpriteField.prototype, 'update').mockImplementationOnce(() => {
      throw new Error('SpriteField: first');
    });

    expect(() => field.update(camera)).toThrow('SpriteField: first');
    expect(meshUpdate).toHaveBeenCalledTimes(2);

    spriteUpdate.mockImplementation(() => {
      throw new Error('SpriteField: again');
    });
    const error = errorOf(() => field.update(camera));
    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors).toHaveLength(2);
    expect(error.message).toBe('ImpostorField#update(): more than one sprite field or model threw');

    spriteUpdate.mockRestore();
    const sprites = vi.spyOn(SpriteField.prototype, 'update');
    meshUpdate.mockImplementationOnce(() => {
      throw new Error('FeatureMeshes: a model');
    });
    expect(() => field.update(camera)).toThrow('FeatureMeshes: a model');
    expect(sprites).toHaveBeenCalledTimes(2);
  });

  test('the handle type follows the features', () => {
    type Plain = ReturnType<ImpostorField['createInstance']>;
    expectTypeOf<Plain>().toExtend<ImpostorFieldHandle<{yaw: number; scale: number; visible: number}>>();
    expectTypeOf<Plain>().not.toHaveProperty('dissolve');
  });

  describe('refusals', () => {
    test('options that are no object', () => {
      expect(() => new ImpostorField(undefined as never)).toThrow(
        'new ImpostorField(): the options must be an object, got undefined',
      );
      expect(() => new ImpostorField(3 as never)).toThrow(TypeError);
    });

    test('a chunkSize, texelZoom or reach that is no finite number above 0', () => {
      for (const chunkSize of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '5']) {
        expect(() => new ImpostorField({chunkSize: chunkSize as number, nearLimit: 1})).toThrow(
          `new ImpostorField(): chunkSize must be a finite number above 0`,
        );
      }
      expect(() => new ImpostorField({chunkSize: 1, nearLimit: 1, texelZoom: 0})).toThrow(
        'new ImpostorField(): texelZoom must be a finite number above 0, got 0',
      );
      expect(() => new ImpostorField({chunkSize: 1, nearLimit: 1, reach: Number.NaN})).toThrow(
        'new ImpostorField(): reach must be a finite number above 0, got NaN',
      );
    });

    test('reach beside texelZoom', () => {
      expect(() => new ImpostorField({chunkSize: 1, nearLimit: 1, reach: 9, texelZoom: 2})).toThrow(
        'new ImpostorField(): reach and texelZoom exclude each other — give a fixed reach or a texelZoom',
      );
    });

    test('a nearLimit that is no whole number of 1 or more', () => {
      for (const nearLimit of [0, 1.5, -2, Number.NaN, undefined]) {
        expect(() => new ImpostorField({chunkSize: 1, nearLimit: nearLimit as number})).toThrow(
          'new ImpostorField(): nearLimit must be a whole number of 1 or more',
        );
      }
    });

    test('a shadow that is no boolean', () => {
      expect(() => new ImpostorField({chunkSize: 1, nearLimit: 1, shadow: 'yes' as never})).toThrow(
        'new ImpostorField(): shadow must be true or false, got "yes"',
      );
    });

    test('the features impostorFieldKinds() refuses, in its words', () => {
      expect(() => new ImpostorField({chunkSize: 1, nearLimit: 1, features: [Yaw as never]})).toThrow(
        `new ImpostorField(): feature "yaw" is the field's own — leave it out of features`,
      );
    });

    test('species() of a name not added lists those that are', () => {
      const {field, sheet, parts} = oakField();
      field.addSpecies('fir', {sheet, parts});
      expect(() => field.species('elm')).toThrow('ImpostorField#species(): no species "elm" — the species are: "oak", "fir"');
      expect(() => new ImpostorField({chunkSize: 1, nearLimit: 1}).species('elm')).toThrow(
        'ImpostorField#species(): no species "elm" — no species is added yet',
      );
    });

    test('addSpecies() of a name taken leaves the species there as it was', () => {
      const {field, sheet, parts} = oakField();
      const before = [...field.children];
      expect(() => field.addSpecies('oak', {sheet: makeSheet(), parts})).toThrow(
        'ImpostorField#addSpecies(): the species "oak" is added already',
      );
      expect(field.children).toEqual(before);
      expect(field.species('oak').sheet).toBe(sheet);
    });

    test('addSpecies() of a name that is no string, options that are no object, a sheet that is none', () => {
      const field = new ImpostorField({chunkSize: 1, nearLimit: 1});
      const parts = makeParts();
      expect(() => field.addSpecies(3 as never, {sheet: makeSheet(), parts})).toThrow(
        'ImpostorField#addSpecies(): the name must be a string, got 3',
      );
      expect(() => field.addSpecies('oak', null as never)).toThrow(
        'ImpostorField#addSpecies(): the options must be an object {sheet, parts}, got null',
      );
      expect(() => field.addSpecies('oak', {sheet: {} as never, parts})).toThrow(
        'ImpostorField#addSpecies(): the sheet must be an ImpostorSheet, got {}',
      );
      expect(field.children).toHaveLength(0);
    });

    test('addSpecies() of parts FeatureMeshes refuses, with its message, leaves nothing built', () => {
      const field = new ImpostorField({chunkSize: 1, nearLimit: 1});
      const disposed = vi.spyOn(SpriteField.prototype, 'dispose');
      expect(() => field.addSpecies('oak', {sheet: makeSheet(), parts: [] as never})).toThrow(
        'FeatureMeshes: the parts hold no Mesh',
      );
      expect(disposed).toHaveBeenCalledOnce();
      expect(field.children).toHaveLength(0);
      expect(() => field.species('oak')).toThrow('no species "oak"');
    });

    test('addSpecies() of materials FeatureMeshes refuses, with its message, leaves nothing built', () => {
      const field = new ImpostorField({chunkSize: 1, nearLimit: 1});
      const spriteDisposed = vi.spyOn(SpriteField.prototype, 'dispose');
      const meshDisposed = vi.spyOn(FeatureMeshes.prototype, 'dispose');
      const parts = makeParts();
      expect(() => field.addSpecies('oak', {sheet: makeSheet(), parts, materials: [] as never})).toThrow(
        'FeatureMeshes#setMaterials(): takes one material, or a list of 1',
      );
      expect(spriteDisposed).toHaveBeenCalledOnce();
      expect(meshDisposed).toHaveBeenCalledOnce();
      expect(field.children).toHaveLength(0);
      // the name is free for the next try
      expect(field.addSpecies('oak', {sheet: makeSheet(), parts}).name).toBe('oak');
    });

    test('addSpecies() of a disposed sheet', () => {
      const field = new ImpostorField({chunkSize: 1, nearLimit: 1});
      const sheet = makeSheet();
      sheet.dispose();
      expect(() => field.addSpecies('oak', {sheet, parts: makeParts()})).toThrow('ImpostorSheet#options is not available');
      expect(field.children).toHaveLength(0);
    });

    test('plant() and createInstance() of a species not added', () => {
      const {field, sheet, parts} = oakField();
      field.addSpecies('fir', {sheet, parts});
      expect(() => field.plant('elm', [])).toThrow('ImpostorField#plant(): no species "elm" — the species are: "oak", "fir"');
      expect(() => field.createInstance('elm', {x: 0, y: 0, z: 0})).toThrow(
        'ImpostorField#createInstance(): no species "elm" — the species are: "oak", "fir"',
      );
    });

    test('a place whose x, y, z or yaw is not finite, or whose scale is not finite or below 0, plants nothing', () => {
      const {field} = oakField();
      const bad: [Record<string, unknown>, string][] = [
        [{x: Number.NaN, y: 0, z: 0}, 'x must be a finite number, got NaN'],
        [{x: 0, y: '1', z: 0}, 'y must be a finite number, got "1"'],
        [{x: 0, y: 0}, 'z must be a finite number, got undefined'],
        [{x: 0, y: 0, z: 0, yaw: Number.POSITIVE_INFINITY}, 'yaw must be a finite number, got Infinity'],
        [{x: 0, y: 0, z: 0, scale: -1}, 'scale must be a finite number of 0 or more, got -1'],
        [{x: 0, y: 0, z: 0, scale: Number.NaN}, 'scale must be a finite number of 0 or more, got NaN'],
      ];
      for (const [place, message] of bad) {
        expect(() => field.plant('oak', [{x: 1, y: 0, z: 1}, place as never])).toThrow(
          `ImpostorField#plant(): places[1].${message}`,
        );
        expect(() => field.createInstance('oak', place as never)).toThrow(`ImpostorField#createInstance(): ${message}`);
      }
      expect(spriteFieldsOf(field)[0]!.chunks).toHaveLength(0);
    });

    test('places that are no list and a place that is no object', () => {
      const {field} = oakField();
      expect(() => field.plant('oak', 'here' as never)).toThrow(
        'ImpostorField#plant(): places is a list of {x, y, z, yaw?, scale?}, got "here"',
      );
      expect(() => field.plant('oak', [null as never])).toThrow(
        'ImpostorField#plant(): places[0] must be an object {x, y, z, yaw?, scale?}, got null',
      );
      expect(() => field.createInstance('oak', 'here' as never)).toThrow(
        'ImpostorField#createInstance(): the place must be an object {x, y, z, yaw?, scale?}, got "here"',
      );
    });

    test('what SpriteField refuses of a place comes through with its message and plants nothing', () => {
      const {field} = oakField();
      const far = {x: 1e12, y: 0, z: 0};
      expect(() => field.plant('oak', [{x: 0, y: 0, z: 0}, far])).toThrow(
        'SpriteField#plant(): places[1] lies outside the squares',
      );
      expect(() => field.createInstance('oak', far)).toThrow('SpriteField#createInstance(): the place lies outside the squares');
      expect(spriteFieldsOf(field)[0]!.chunks).toHaveLength(0);
      field.update(camera);
    });
  });
});
