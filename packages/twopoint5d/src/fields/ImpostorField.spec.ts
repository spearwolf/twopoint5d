import {
  BoxGeometry,
  DataTexture,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  RenderTarget,
  Sphere,
  type Vector2,
  Vector3,
  type Vector4,
} from 'three/webgpu';
import {on} from '@spearwolf/eventize';
import {afterEach, describe, expect, expectTypeOf, test, vi} from 'vitest';

import {FeatureMeshes} from '../meshes/FeatureMeshes.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {Tint} from '../sprites/features/Tint.js';
import {wave} from '../sprites/features/Wave.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {type ImpostorFieldChange, OnFieldChange} from '../events.js';
import {ImpostorField, type ImpostorFieldHandle} from './ImpostorField.js';
import {impostorFieldKinds} from './impostorFieldKinds.js';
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

const oakField = (options: {shadow?: boolean; nearLimit?: number; reach?: number} = {}) => {
  const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9, ...options});
  const sheet = makeSheet();
  const parts = makeParts();
  field.addSpecies('oak', {sheet, parts});
  return {field, sheet, parts};
};

const cameraAt = (x: number, y: number, z: number) => {
  const at = new PerspectiveCamera();
  at.position.set(x, y, z);
  return at;
};

// the objects drawn as models now, over every species
const modelCount = (field: Group) => meshesOf(field).reduce((sum, meshes) => sum + meshes.instancePool!.usedCount, 0);

// the values of attribute `name` of every model instance of a species, slot after slot
const instanceValues = (field: Group, name: string, species = 0) => {
  const pool = meshesOf(field)[species]!.instancePool!;
  return Array.from(pool.buffer.toAttributeArrays([name], 0, pool.usedCount)[name]!);
};

const fieldNearOf = (field: Group, handle: {x: number; z: number}, species = 0) =>
  spriteHandleOf(field, handle, species)['fieldNear'];

// the sphere of an object of the sheet of makeSheet() — centre (0, 3, 4), radius 2 — standing at (x, y, z)
const sphereOf = (x: number, y: number, z: number, yaw = 0, scale = 1) => {
  const centre = new Vector3(0, 3, 4).applyAxisAngle(new Vector3(0, 1, 0), yaw).multiplyScalar(scale);
  return new Sphere(centre.add(new Vector3(x, y, z)), 2 * scale);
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
    // nothing near, nothing drawn: every part is hidden, its sphere empty
    for (const mesh of meshes!.meshes) {
      expect(mesh.frustumCulled).toBe(true);
      expect(mesh.visible).toBe(false);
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

  test('a freed handle whose alive is forged frees nothing of another object', () => {
    const {field} = oakField();
    const [a, b] = field.plant('oak', [
      {x: 0, y: 0, z: 0},
      {x: 5, y: 0, z: 0},
    ]);
    field.freeInstance(a!);
    (a as {alive: boolean}).alive = true;

    field.freeInstance(a!);

    expect(b!.alive).toBe(true);
    field.update(cameraAt(5, 3, 10));
    expect(b!.x).toBe(5);
    expect(modelCount(field)).toBe(1);
    expect(fieldNearOf(field, b!)).toBe(1);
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

  test('clear() frees every object, near ones included, and keeps the species and the children of the caller', () => {
    const {field} = oakField();
    const own = new Group();
    field.add(own);
    const handles = field.plant('oak', [
      {x: 0, y: 0, z: 0},
      {x: 1, y: 0, z: 0},
      {x: 80, y: 0, z: 80},
    ]);
    handles[0]!.dissolve = 0.5;
    field.update(cameraAt(0, 3, 10));
    expect(modelCount(field)).toBe(2);

    expect(field.clear()).toBe(field);

    expect(handles.every((handle) => !handle.alive)).toBe(true);
    expect(handles[0]!.dissolve).toBe(0.5);
    expect(spriteFieldsOf(field)[0]!.chunks).toHaveLength(0);
    expect(meshesOf(field)[0]!.instancePool!.usedCount).toBe(0);
    for (const mesh of meshesOf(field)[0]!.meshes) {
      expect(mesh.visible).toBe(false);
      expect(mesh.geometry.boundingSphere!.isEmpty()).toBe(true);
    }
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
    const spriteUpdate = vi.spyOn(SpriteField.prototype, 'update');
    expect(() => field.update(camera)).not.toThrow();
    expect(spriteUpdate).not.toHaveBeenCalled();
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
    expect(error.message).toBe('ImpostorField#update(): more than one scale was refused or sprite field or model threw');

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

  describe('the near objects', () => {
    test('an object within reach is a model, its sprite collapsed', () => {
      const {field} = oakField();
      const [near, far] = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 200, y: 0, z: 0},
      ]);

      // 5 radii from the middle of the sphere, the reach is 9
      field.update(cameraAt(0, 3, 14));

      expect(meshesOf(field)[0]!.instancePool!.usedCount).toBe(1);
      expect(fieldNearOf(field, near!)).toBe(1);
      expect(fieldNearOf(field, far!)).toBe(0);
    });

    test("the hand-over copies every attribute of the mesh kind, a feature of one's own included", () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 1000);
      const [handle] = field.plant('oak', [{x: 1, y: 0, z: 2}]);
      handle!.dissolve = 0.3;
      handle!.yaw = 1.2;
      handle!.scale = 0.9;
      field.update(view);
      expect(modelCount(field)).toBe(0);

      view.position.set(1, 3, 16);
      field.update(view);

      expect(modelCount(field)).toBe(1);
      expect(instanceValues(field, 'instancePosition')).toEqual([1, 0, 2]);
      expect(instanceValues(field, 'dissolve')[0]).toBeCloseTo(0.3);
      expect(instanceValues(field, 'yaw')[0]).toBeCloseTo(1.2);
      expect(instanceValues(field, 'scale')[0]).toBeCloseTo(0.9);
      expect(instanceValues(field, 'visible')).toEqual([1]);
    });

    test('a renamed attribute reaches the model', () => {
      const field = new ImpostorField({features: [Tint], chunkSize: 50, nearLimit: 2, reach: 9});
      const geometry = new BoxGeometry(1, 1, 1);
      geometry.setAttribute(
        'color',
        new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3),
      );
      field.addSpecies('oak', {sheet: makeSheet(), parts: new Mesh(geometry, new MeshBasicNodeMaterial())});
      const view = cameraAt(0, 3, 1000);
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      handle!.setColorValues(0.25, 0.5, 0.75, 1);
      field.update(view);

      view.position.set(0, 3, 14);
      field.update(view);
      expect(instanceValues(field, 'instance_color')).toEqual([0.25, 0.5, 0.75, 1]);

      handle!.setColorValues(1, 0.5, 0.25, 0.5);
      expect(instanceValues(field, 'instance_color')).toEqual([1, 0.5, 0.25, 0.5]);
    });

    test('writes while near reach both forms; going off leaves the sprite current and frees the instance', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 14);
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(view);
      const touch = vi.spyOn(meshesOf(field)[0]!.instancePool!, 'touchVO');

      handle!.dissolve = 0.7;
      handle!.setPosition(1, 0, 1);

      // the model has the value before the next update()
      expect(instanceValues(field, 'dissolve')[0]).toBeCloseTo(0.7);
      expect(instanceValues(field, 'instancePosition')).toEqual([1, 0, 1]);
      expect(touch).toHaveBeenCalled();
      field.update(view);
      expect(modelCount(field)).toBe(1);

      // beyond 1.1 times the reach of 18
      view.position.set(1, 3, 25);
      field.update(view);

      expect(modelCount(field)).toBe(0);
      const sprite = spriteHandleOf(field, handle!);
      expect(sprite['fieldNear']).toBe(0);
      expect(sprite['dissolve']).toBeCloseTo(0.7);
      expect([sprite['x'], sprite['z']]).toEqual([1, 1]);
    });

    test('a plant in front of a still camera is near at once', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 14);
      field.update(view);
      field.update(view);

      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(view);

      expect(modelCount(field)).toBe(1);
      expect(fieldNearOf(field, handle!)).toBe(1);
    });

    test('the limit holds over all species', () => {
      const {field, sheet, parts} = oakField({nearLimit: 10});
      field.addSpecies('fir', {sheet, parts});
      const handles = Array.from({length: 40}, (_, i) =>
        field.createInstance(i % 2 === 0 ? 'oak' : 'fir', {x: i * 0.5, y: 0, z: 0}),
      );
      const create = vi.spyOn(FeatureMeshes.prototype, 'createInstance');
      const view = cameraAt(0, 3, 6);

      for (const x of [10.1, 4.1, 15.1, 0.1]) {
        view.position.x = x;
        field.update(view);

        expect(modelCount(field), `camera at ${x}`).toBe(10);
        // the ten nearest feet, every one of them within reach
        const nearest = [...handles].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, 10);
        const near = handles.filter((handle) => fieldNearOf(field, handle, handle.species === 'oak' ? 0 : 1) === 1);
        expect(new Set(near)).toEqual(new Set(nearest));
      }
      expect(create.mock.results.every(({value}) => value !== undefined)).toBe(true);
    });

    test('the camera picks again after 5 % of the shortest near distance', () => {
      // radius 2, reach 10: near within 20, the step is 1
      const {field} = oakField({reach: 10});
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      const view = cameraAt(0, 3, 4 + 20.5);
      field.update(view);
      expect(modelCount(field)).toBe(0);

      view.position.z -= 0.9;
      field.update(view);
      expect(modelCount(field)).toBe(0);

      view.position.z = 4 + 19.5;
      field.update(view);
      expect(modelCount(field)).toBe(1);
      expect(fieldNearOf(field, handle!)).toBe(1);
    });

    test('visible = 0 hides both forms; a hidden object goes back to its sprite', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 14);
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(view);

      handle!.visible = 0;
      expect(instanceValues(field, 'visible')).toEqual([0]);
      field.update(view);

      expect(modelCount(field)).toBe(0);
      expect(spriteHandleOf(field, handle!)['visible']).toBe(0);
      expect(fieldNearOf(field, handle!)).toBe(0);

      handle!.visible = 1;
      field.update(view);
      expect(modelCount(field)).toBe(1);
    });

    test('a near object freed gives its model back', () => {
      const {field} = oakField({nearLimit: 1});
      const view = cameraAt(0, 3, 10);
      const [a, b] = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 3, y: 0, z: 0},
      ]);
      a!.dissolve = 0.5;
      field.update(view);
      expect(fieldNearOf(field, a!)).toBe(1);

      field.freeInstance(a!);

      expect(modelCount(field)).toBe(0);
      expect(a!.dissolve).toBe(0.5);
      expect(() => {
        a!.dissolve = 1;
      }).toThrow('ImpostorField: the handle was freed — check handle.alive before writing');
      // the camera stands, but the pick runs again
      field.update(view);
      expect(modelCount(field)).toBe(1);
      expect(fieldNearOf(field, b!)).toBe(1);
    });

    test('an object swapped into the slot of a freed one is picked where it stands', () => {
      const {field} = oakField();
      const view = cameraAt(3, 3, 10);
      const [a, b, c] = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 200, y: 0, z: 0},
        {x: 6, y: 0, z: 0},
      ]);
      field.update(view);
      expect(modelCount(field)).toBe(2);
      const create = vi.spyOn(FeatureMeshes.prototype, 'createInstance');

      // c takes the slot of b, its model with it
      field.freeInstance(b!);
      field.update(view);
      expect(modelCount(field)).toBe(2);
      expect(create).not.toHaveBeenCalled();

      // c within reach, a not
      view.position.set(20, 3, 4);
      field.update(view);
      expect(modelCount(field)).toBe(1);
      expect(fieldNearOf(field, c!)).toBe(1);
      expect(fieldNearOf(field, a!)).toBe(0);
    });

    test('a near handle writes the model instance where FeatureMeshes moved it', () => {
      const {field} = oakField();
      const view = cameraAt(3, 3, 10);
      const [a, c] = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 6, y: 0, z: 0},
      ]);
      field.update(view);
      expect(modelCount(field)).toBe(2);

      // the instance of c takes the slot of a
      field.freeInstance(a!);
      field.update(view);
      expect(modelCount(field)).toBe(1);
      c!.dissolve = 0.3;

      expect(instanceValues(field, 'dissolve')).toHaveLength(1);
      expect(instanceValues(field, 'dissolve')[0]).toBeCloseTo(0.3);
    });

    test('setPosition() of a far object into reach, in front of a still camera, makes it a model at the next update()', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 14);
      const [handle] = field.plant('oak', [{x: 200, y: 0, z: 0}]);
      field.update(view);
      field.update(view);
      expect(modelCount(field)).toBe(0);

      handle!.setPosition(0, 0, 0);
      field.update(view);

      expect(modelCount(field)).toBe(1);
      expect(fieldNearOf(field, handle!)).toBe(1);
    });

    test('texelZoom works the reach out of the sheet, the camera and the drawing buffer', () => {
      const field = new ImpostorField({chunkSize: 50, nearLimit: 4});
      field.addSpecies('oak', {sheet: makeSheet(), parts: makeParts()});
      field.plant('oak', [{x: 0, y: 0, z: 0}]);
      let height = 1080;
      const renderer = {getDrawingBufferSize: (target: Vector2) => target.set(1920, height)};
      // cellSize 16, fov 50, 1080 pixels high: a reach of 154 radii, 309 for the radius 2
      const view = cameraAt(0, 3, 204);

      field.update(view, renderer);
      expect(modelCount(field)).toBe(1);

      // half as high, half the reach: 200 lies beyond 1.1 times 154, the camera standing
      height = 540;
      field.update(view, renderer);
      expect(modelCount(field)).toBe(0);
    });

    test('texelZoom needs a perspective camera and the renderer', () => {
      const field = new ImpostorField({chunkSize: 50, nearLimit: 4, texelZoom: 2});
      const renderer = {getDrawingBufferSize: (target: Vector2) => target.set(1920, 1080)};
      expect(() => field.update(new OrthographicCamera(), renderer)).toThrow(
        'ImpostorField#update(): texelZoom needs a PerspectiveCamera — give the field a fixed reach for another camera',
      );
      expect(() => field.update(camera)).toThrow(
        'ImpostorField#update(): texelZoom needs the renderer, for the height of the drawing buffer — give update() the renderer or the field a fixed reach',
      );
      // a fixed reach needs neither
      expect(() => oakField().field.update(new OrthographicCamera())).not.toThrow();
    });

    test('the parts are culled around the near objects', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 12);
      const [a, b] = field.plant('oak', [
        {x: -2, y: 0, z: 0, yaw: 0.5},
        {x: 3, y: 1, z: 1, scale: 1.5},
      ]);
      field.plant('oak', [{x: 300, y: 0, z: 0}]);
      field.update(view);
      expect(modelCount(field)).toBe(2);

      const spheres = [sphereOf(a!.x, a!.y, a!.z, a!.yaw), sphereOf(b!.x, b!.y, b!.z, 0, b!.scale)];
      for (const mesh of meshesOf(field)[0]!.meshes) {
        expect(mesh.visible).toBe(true);
        const bound = mesh.geometry.boundingSphere!;
        for (const sphere of spheres) {
          expect(bound.center.distanceTo(sphere.center) + sphere.radius).toBeLessThanOrEqual(bound.radius + 1e-4);
        }
      }

      // a near object that moves takes the sphere with it
      b!.setPosition(4, 1, 1);
      field.update(view);
      const moved = sphereOf(4, 1, 1, 0, 1.5);
      const bound = meshesOf(field)[0]!.meshes[0]!.geometry.boundingSphere!;
      expect(bound.center.distanceTo(moved.center) + moved.radius).toBeLessThanOrEqual(bound.radius + 1e-4);

      // without a near object the parts are hidden: three's frustum lets an empty sphere through where the
      // origin lies inside the view
      view.position.set(0, 3, 500);
      field.update(view);
      for (const mesh of meshesOf(field)[0]!.meshes) {
        expect(mesh.visible).toBe(false);
        expect(mesh.geometry.boundingSphere!.isEmpty()).toBe(true);
      }
    });
  });

  describe('uniforms', () => {
    const waving = (options: {shadow?: boolean} = {}) => {
      const field = new ImpostorField({
        features: [Dissolve, wave({weight: 'height'})],
        chunkSize: 50,
        nearLimit: 4,
        reach: 9,
        ...options,
      });
      const parts = makeParts();
      field.addSpecies('oak', {sheet: makeSheet(), parts});
      field.addSpecies('fir', {sheet: makeSheet(), parts});
      field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 80, y: 0, z: 0},
      ]);
      field.plant('fir', [{x: 0, y: 0, z: 0}]);
      return field;
    };
    // the value of a uniform in every chunk of a species' sprite field, and in its model
    const spriteValues = (field: Group, name: string, species = 0) =>
      spriteFieldsOf(field)[species]!.chunks.map((chunk) => chunk.uniforms![name]!.value);
    const modelValue = (field: Group, name: string, species = 0) => meshesOf(field)[species]!.uniforms![name]!.value;
    const triple = (value: unknown) => (value as Vector3).toArray();

    const constant = {
      type: 'vec3' as const,
      write: (out: Vector3) => {
        out.set(1, 2, 3);
      },
    };

    test('setUniform() reaches both forms of every species', () => {
      const field = waving();
      field.setUniform('waveAmplitude', 0.4);

      for (const species of [0, 1]) {
        for (const value of spriteValues(field, 'waveAmplitude', species)) expect(value).toBeCloseTo(0.4);
        expect(modelValue(field, 'waveAmplitude', species)).toBeCloseTo(0.4);
      }
    });

    test('the species reach writes one species', () => {
      const field = waving();
      field.species('oak').setUniform('waveHeight', 8.7);

      for (const value of spriteValues(field, 'waveHeight', 0)) expect(value).toBeCloseTo(8.7);
      expect(modelValue(field, 'waveHeight', 0)).toBeCloseTo(8.7);
      for (const value of spriteValues(field, 'waveHeight', 1)) expect(value).toBe(1);
      expect(modelValue(field, 'waveHeight', 1)).toBe(1);
    });

    test('a form narrows the reach', () => {
      const field = waving();
      field.setUniform('dissolveScale', 2.4, {form: 'sprite'});
      field.species('fir').setUniform('dissolveScale', 7, {form: 'model'});

      for (const value of spriteValues(field, 'dissolveScale', 0)) expect(value).toBeCloseTo(2.4);
      expect(modelValue(field, 'dissolveScale', 0)).toBe(4);
      for (const value of spriteValues(field, 'dissolveScale', 1)) expect(value).toBeCloseTo(2.4);
      expect(modelValue(field, 'dissolveScale', 1)).toBeCloseTo(7);
    });

    test('the reach follows one to four numbers', () => {
      const field = waving();
      field.setUniform('dissolveEdgeColor', 0.5, 0.25, 0.125, {form: 'model'});
      field.setUniform('impostorSun', 1, 2, 3, 4, {form: 'sprite'});

      expect(triple(modelValue(field, 'dissolveEdgeColor'))).toEqual([0.5, 0.25, 0.125]);
      for (const value of spriteValues(field, 'dissolveEdgeColor')) expect(triple(value)).toEqual([1, 0.6, 0.2]);
      for (const value of spriteValues(field, 'impostorSun')) expect((value as Vector4).toArray()).toEqual([1, 2, 3, 4]);
    });

    test('a sprite-only uniform needs no form', () => {
      const field = waving();
      expect(() => field.setUniform('impostorSun', 0, 1, 0, 0)).not.toThrow();

      for (const value of spriteValues(field, 'impostorSun')) expect((value as Vector4).toArray()).toEqual([0, 1, 0, 0]);
      expect(meshesOf(field)[0]!.uniforms!['impostorSun']).toBeUndefined();
    });

    test('bindUniform() binds where the name is declared, unbindUniform() ends it', () => {
      const field = waving();
      field.bindUniform('dissolveEdgeColor', constant);
      field.bindUniform('impostorSunColor', {type: 'vec3', write: (out: Vector3) => void out.set(4, 5, 6)}, {form: 'sprite'});
      field.update(camera);

      for (const species of [0, 1]) {
        for (const value of spriteValues(field, 'dissolveEdgeColor', species)) expect(triple(value)).toEqual([1, 2, 3]);
        expect(triple(modelValue(field, 'dissolveEdgeColor', species))).toEqual([1, 2, 3]);
      }
      for (const value of spriteValues(field, 'impostorSunColor')) expect(triple(value)).toEqual([4, 5, 6]);

      field.unbindUniform('dissolveEdgeColor');
      field.setUniform('dissolveEdgeColor', 9, 8, 7);
      field.update(camera);

      for (const value of spriteValues(field, 'dissolveEdgeColor')) expect(triple(value)).toEqual([9, 8, 7]);
      expect(triple(modelValue(field, 'dissolveEdgeColor'))).toEqual([9, 8, 7]);
      for (const value of spriteValues(field, 'impostorSunColor')) expect(triple(value)).toEqual([4, 5, 6]);

      field.unbindUniform('impostorSunColor', {form: 'sprite'});
      field.setUniform('impostorSunColor', 1, 1, 1);
      field.update(camera);
      for (const value of spriteValues(field, 'impostorSunColor')) expect(triple(value)).toEqual([1, 1, 1]);
    });

    test('with shadow the uniforms of the shadow pass are the sprites', () => {
      const field = waving({shadow: true});
      field.setUniform('shadowLight', 1, 2, 3, 0);
      field.setUniform('groundPlane', 0, 1, 0, 2, {form: 'sprite'});

      const [chunk] = spriteFieldsOf(field)[0]!.chunks;
      expect((chunk!.uniforms!['shadowLight']!.value as Vector4).toArray()).toEqual([1, 2, 3, 0]);
      expect((chunk!.uniforms!['groundPlane']!.value as Vector4).toArray()).toEqual([0, 1, 0, 2]);
      expect(() => field.setUniform('shadowLight', 1, 2, 3, 0, {form: 'model'})).toThrow(
        'ImpostorField#setUniform(): the model declares no uniform "shadowLight"',
      );
    });

    test('without shadow the uniforms of the shadow pass are declared by no form', () => {
      const field = waving();
      for (const name of ['shadowLight', 'groundPlane']) {
        expect(() => field.setUniform(name, 0, 1, 0, 0)).toThrow(
          `ImpostorField#setUniform(): no feature of the field declares the uniform "${name}"`,
        );
      }
      expect(() => field.setUniform('shadowLight', 0, 1, 0, 0, {form: 'sprite'})).toThrow(
        'ImpostorField#setUniform(): the sprite declares no uniform "shadowLight"',
      );
      expect(() => field.bindUniform('shadowLight', {type: 'vec4', write: () => undefined})).toThrow(
        'ImpostorField#bindUniform(): no feature of the field declares the uniform "shadowLight"',
      );
    });

    test('a near object keeps its shadow: the pass leaves out fieldNear, not visible', () => {
      const {shadowPass} = impostorFieldKinds([Dissolve], undefined);
      expect(shadowPass.without).toEqual(expect.arrayContaining(['impostorView', 'fieldNear']));
      expect(shadowPass.without).not.toContain('visible');

      const field = waving({shadow: true});
      for (const chunk of spriteFieldsOf(field)[0]!.chunks) expect(chunk.passes['shadow']).toBeDefined();
    });

    test('the refusals come in the words of the field, and of SpriteField for the value', () => {
      const field = waving();
      expect(() => field.setUniform('nope', 1)).toThrow(
        new TypeError('ImpostorField#setUniform(): no feature of the field declares the uniform "nope"'),
      );
      expect(() => field.species('oak').setUniform('nope', 1)).toThrow(
        'ImpostorFieldSpecies#setUniform(): no feature of the field declares the uniform "nope"',
      );
      expect(() => field.setUniform('impostorSun', 1, 2, 3, 4, {form: 'model'})).toThrow(
        new TypeError('ImpostorField#setUniform(): the model declares no uniform "impostorSun"'),
      );
      expect(() => field.setUniform('waveAmplitude', 1, {form: 'both' as 'sprite'})).toThrow(
        `ImpostorField#setUniform(): the form must be 'sprite' or 'model', got "both"`,
      );
      expect(() => field.unbindUniform('nope')).toThrow(
        'ImpostorField#unbindUniform(): no feature of the field declares the uniform "nope"',
      );
      expect(() => field.bindUniform('impostorSun', {type: 'vec4', write: () => undefined}, {form: 'model'})).toThrow(
        'ImpostorField#bindUniform(): the model declares no uniform "impostorSun"',
      );

      const spriteWords = errorOf(() => spriteFieldsOf(field)[0]!.setUniform('waveAmplitude', 'x' as unknown as number));
      expect(errorOf(() => field.setUniform('waveAmplitude', 'x' as unknown as number)).message).toBe(spriteWords.message);
      expect(spriteValues(field, 'waveAmplitude')[0]).toBe(1);
    });

    test('what the field wrote and bound replays on a species added later; a species view is not recorded', () => {
      const field = waving();
      field.setUniform('waveAmplitude', 0.4);
      field.setUniform('dissolveScale', 2.4, {form: 'sprite'});
      field.species('oak').setUniform('waveHeight', 8.7);
      field.bindUniform('dissolveEdgeColor', constant);
      field.addSpecies('elm', {sheet: makeSheet(), parts: makeParts()});
      field.plant('elm', [{x: 0, y: 0, z: 0}]);
      field.update(camera);

      for (const value of spriteValues(field, 'waveAmplitude', 2)) expect(value).toBeCloseTo(0.4);
      expect(modelValue(field, 'waveAmplitude', 2)).toBeCloseTo(0.4);
      for (const value of spriteValues(field, 'dissolveScale', 2)) expect(value).toBeCloseTo(2.4);
      expect(modelValue(field, 'dissolveScale', 2)).toBe(4);
      expect(modelValue(field, 'waveHeight', 2)).toBe(1);
      expect(triple(modelValue(field, 'dissolveEdgeColor', 2))).toEqual([1, 2, 3]);
      for (const value of spriteValues(field, 'dissolveEdgeColor', 2)) expect(triple(value)).toEqual([1, 2, 3]);
    });

    test('unbindUniform() takes the binding out of the record', () => {
      const field = waving();
      field.bindUniform('dissolveEdgeColor', constant);
      field.unbindUniform('dissolveEdgeColor', {form: 'model'});
      field.addSpecies('elm', {sheet: makeSheet(), parts: makeParts()});
      field.update(camera);

      expect(triple(modelValue(field, 'dissolveEdgeColor', 2))).not.toEqual([1, 2, 3]);
      for (const value of spriteValues(field, 'dissolveEdgeColor', 2)) expect(triple(value)).toEqual([1, 2, 3]);
    });
  });

  describe('a value no form takes', () => {
    test('is refused at the call on a field without species, and recorded nowhere', () => {
      const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9});
      expect(() => field.setUniform('dissolveScale', Number.NaN)).toThrow(TypeError);
      expect(() => field.setUniform('dissolveScale', 1, 2)).toThrow('takes a finite number');
      expect(() => field.setUniform('impostorSun', 1, 2, 3, Number.POSITIVE_INFINITY, {form: 'sprite'})).toThrow(
        '4 finite numbers',
      );

      field.addSpecies('oak', {sheet: makeSheet(), parts: makeParts()});
      field.plant('oak', [{x: 0, y: 0, z: 0}]);
      expect(spriteFieldsOf(field)[0]!.chunks[0]!.uniforms!['dissolveScale']!.value).toBe(4);
      expect(meshesOf(field)[0]!.uniforms!['dissolveScale']!.value).toBe(4);
    });
  });

  describe('bindUniform without species', () => {
    test('refuses and records nothing', () => {
      const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9});
      const vec3 = {type: 'vec3' as const, write: () => undefined};
      const vec4 = {type: 'vec4' as const, write: () => undefined};
      expect(() => field.bindUniform('dissolveEdgeColor', 'x' as never)).toThrow('takes a source with a type of vec3 or vec4');
      expect(() => field.bindUniform('dissolveEdgeColor', {type: 'vec3'} as never)).toThrow(TypeError);
      expect(() => field.bindUniform('dissolveEdgeColor', vec4)).toThrow('the source bound to it writes a vec4');
      expect(() => field.bindUniform('dissolveEdgeColor', vec3, {form: 'model'})).not.toThrow();
      field.unbindUniform('dissolveEdgeColor');

      field.addSpecies('oak', {sheet: makeSheet(), parts: makeParts()});
      field.addSpecies('fir', {sheet: makeSheet(), parts: makeParts()});
      expect(meshesOf(field)).toHaveLength(2);
    });
  });

  describe('reading the objects', () => {
    const forest = () => {
      const {field} = oakField();
      field.addSpecies('fir', {sheet: makeSheet(), parts: makeParts()});
      const oaks = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 10, y: 0, z: 0},
        {x: 200, y: 0, z: 0},
      ]);
      const firs = field.plant('fir', [{x: 3, y: 0, z: 0}]);
      return {field, oaks, firs};
    };
    const collect = (visit: (callback: (handle: ImpostorFieldHandle) => void) => void) => {
      const found: ImpostorFieldHandle[] = [];
      visit((handle) => found.push(handle));
      return found;
    };

    test('forEach() visits every object once', () => {
      const {field, oaks, firs} = forest();
      const found = collect((callback) => field.forEach(callback));

      expect(found).toHaveLength(4);
      expect(new Set(found)).toEqual(new Set([...oaks, ...firs]));
    });

    test('forEachWithin() finds the objects in the circle over species', () => {
      const {field, oaks, firs} = forest();
      const found = collect((callback) => field.forEachWithin(2, 0, 5, callback));

      expect(new Set(found)).toEqual(new Set([oaks[0], firs[0]]));
      expect(found.map(({species}) => species).sort()).toEqual(['fir', 'oak']);
    });

    test('forEachNear() visits the models', () => {
      const {field, oaks} = forest();
      field.update(cameraAt(200, 3, 14));

      expect(collect((callback) => field.forEachNear(callback))).toEqual([oaks[2]]);
    });

    test('a callback may free: the handles it frees before their turn are left out', () => {
      const {field, oaks, firs} = forest();
      const seen: unknown[] = [];
      field.forEach((handle) => {
        seen.push(handle);
        for (const other of [...oaks, ...firs]) if (other !== handle) field.freeInstance(other);
      });
      expect(seen).toHaveLength(1);

      field.update(cameraAt(0, 3, 14));
      const near: unknown[] = [];
      field.forEachNear((handle) => {
        near.push(handle);
        field.freeInstance(handle);
      });
      expect(near.length).toBeLessThanOrEqual(1);
      expect(field.forEachNear(() => undefined)).toBeUndefined();
    });

    test('a freed object is read no more', () => {
      const {field, oaks} = forest();
      field.freeInstance(oaks[0]!);

      expect(collect((callback) => field.forEach(callback))).not.toContain(oaks[0]);
      expect(collect((callback) => field.forEachWithin(0, 0, 5, callback))).toHaveLength(1);
    });

    test('the refusals of SpriteField#forEachWithin(), under the name of the field', () => {
      const {field} = forest();
      const none = () => undefined;
      expect(() => field.forEachWithin(Number.NaN, 0, 1, none)).toThrow(
        'ImpostorField#forEachWithin(): x must be a finite number',
      );
      expect(() => field.forEachWithin(0, 0, 0, none)).toThrow('ImpostorField#forEachWithin(): radius');
      expect(() => field.forEachWithin(0, 0, 1, 'f' as never)).toThrow(
        new TypeError('ImpostorField#forEachWithin(): callback must be a function, got "f"'),
      );
      expect(() => field.forEach(1 as never)).toThrow(
        new TypeError('ImpostorField#forEach(): callback must be a function, got 1'),
      );
      expect(() => field.forEachNear(1 as never)).toThrow(
        new TypeError('ImpostorField#forEachNear(): callback must be a function, got 1'),
      );
    });
  });

  describe('OnFieldChange', () => {
    const listening = (field: ImpostorField<never>) => {
      const changes: ImpostorFieldChange[] = [];
      on(field, OnFieldChange, (change: ImpostorFieldChange) => changes.push(change));
      return changes;
    };

    test('comes once per update with what changed', () => {
      const {field} = oakField();
      field.addSpecies('fir', {sheet: makeSheet(), parts: makeParts()});
      const changes = listening(field);
      const oaks = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 10, y: 0, z: 0},
        {x: 20, y: 0, z: 0},
      ]);
      const [fir] = field.plant('fir', [{x: 5, y: 0, z: 0}]);
      field.update(camera);
      changes.length = 0;

      field.freeInstance(oaks[0]!);
      oaks[1]!.setPosition(11, 0, 1);
      oaks[2]!.visible = 0;
      fir!.dissolve = 0.5;
      const [planted] = field.plant('oak', [{x: 30, y: 0, z: 0}]);
      field.update(camera);

      expect(changes).toHaveLength(1);
      const [change] = changes;
      expect(change!.field).toBe(field);
      expect(change!.planted).toEqual([planted]);
      expect(change!.freed).toEqual([oaks[0]]);
      expect(change!.moved).toEqual([oaks[1]]);
      expect(change!.hidden).toEqual([oaks[2]]);
      expect([...change!.written]).toEqual(['fir']);
    });

    test('a dissolve write on one species and a move on another: written the one, moved the other', () => {
      const {field} = oakField();
      field.addSpecies('fir', {sheet: makeSheet(), parts: makeParts()});
      const [oak] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      const [fir] = field.plant('fir', [{x: 5, y: 0, z: 0}]);
      field.update(camera);
      const changes = listening(field);

      oak!.dissolve = 0.5;
      fir!.setPosition(6, 0, 0);
      field.update(camera);

      expect([...changes[0]!.written]).toEqual(['oak']);
      expect(changes[0]!.moved).toEqual([fir]);
    });

    test('written names the species whose handles wrote another value', () => {
      const {field} = oakField();
      field.addSpecies('fir', {sheet: makeSheet(), parts: makeParts()});
      const [oak] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.plant('fir', [{x: 5, y: 0, z: 0}]);
      field.update(camera);
      const changes = listening(field);

      oak!.dissolve = 0.5;
      field.update(camera);

      expect(changes).toHaveLength(1);
      expect([...changes[0]!.written]).toEqual(['oak']);
      expect(changes[0]!.moved).toEqual([]);
    });

    test('a write of the same value reports the species written', () => {
      const {field} = oakField();
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(camera);
      const changes = listening(field);

      handle!.x = handle!.x;
      field.update(camera);

      expect(changes).toHaveLength(1);
      expect(changes[0]!.moved).toEqual([]);
      expect([...changes[0]!.written]).toEqual(['oak']);
    });

    test('a frame without a write emits nothing', () => {
      const {field} = oakField();
      field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(camera);
      const changes = listening(field);

      field.update(camera);
      field.update(cameraAt(0, 3, 14));

      expect(changes).toHaveLength(0);
    });

    test('a plant freed before update() is reported freed only', () => {
      const {field} = oakField();
      const changes = listening(field);
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      handle!.setPosition(1, 0, 0);
      field.freeInstance(handle!);
      field.update(camera);

      expect(changes).toHaveLength(1);
      expect(changes[0]!.planted).toEqual([]);
      expect(changes[0]!.moved).toEqual([]);
      expect(changes[0]!.freed).toEqual([handle]);
    });

    test('clear() reports every object freed', () => {
      const {field} = oakField();
      const handles = field.plant('oak', [
        {x: 0, y: 0, z: 0},
        {x: 4, y: 0, z: 0},
      ]);
      field.update(camera);
      const changes = listening(field);
      field.clear();
      field.update(camera);

      expect(changes[0]!.freed).toEqual(handles);
    });

    test('a listener that throws comes out of update() after the uploads', () => {
      const {field} = oakField();
      on(field, OnFieldChange, () => {
        throw new Error('listener');
      });
      field.plant('oak', [{x: 0, y: 0, z: 0}]);

      expect(() => field.update(camera)).toThrow('listener');
      expect(spriteFieldsOf(field)[0]!.chunks[0]!.spritePool!.usedCount).toBe(1);
    });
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

    for (const [scale, quoted] of [
      [Number.NaN, 'NaN'],
      [Number.POSITIVE_INFINITY, 'Infinity'],
      [-1, '-1'],
    ] as const) {
      test(`a ${quoted} scale written through a handle is refused once, and the next update() runs`, () => {
        const {field} = oakField();
        const [sprites] = spriteFieldsOf(field);
        const view = cameraAt(0, 3, 14);
        const [handle, other] = field.plant('oak', [
          {x: 0, y: 0, z: 0},
          {x: 0, y: 0, z: 1},
        ]);
        field.update(view);
        expect(modelCount(field)).toBe(2);

        handle!.scale = scale;
        const spriteUpdate = vi.spyOn(SpriteField.prototype, 'update');
        const error = errorOf(() => field.update(view));
        expect(error).toBeInstanceOf(RangeError);
        expect(error.message).toBe(
          `ImpostorField#update(): an object of the species "oak" has a scale of ${quoted} — a scale is a finite number of 0 or more`,
        );
        // thrown after the frame's work: the sprite fields updated, the object kept out of the pick
        expect(spriteUpdate).toHaveBeenCalledTimes(1);
        expect(fieldNearOf(field, handle!)).toBe(0);
        expect(fieldNearOf(field, other!)).toBe(1);
        expect(modelCount(field)).toBe(1);
        expect(sprites!.extent).toBeCloseTo(7);

        expect(() => field.update(view)).not.toThrow();
        other!.dissolve = 0.5;
        expect(() => field.update(view)).not.toThrow();
        expect(modelCount(field)).toBe(1);

        // a later valid write brings it back
        handle!.scale = 1;
        field.update(view);
        expect(modelCount(field)).toBe(2);
        expect(fieldNearOf(field, handle!)).toBe(1);
      });
    }

    test('a NaN scale is refused once; a later write of another value reports the object written, not moved', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 14);
      const changes: ImpostorFieldChange[] = [];
      on(field, OnFieldChange, (change: ImpostorFieldChange) => changes.push(change));
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(view);
      changes.length = 0;

      handle!.scale = Number.NaN;
      expect(errorOf(() => field.update(view))).toBeInstanceOf(RangeError);
      // the report comes before the refusal is thrown, once the frame's work is done
      expect(changes).toHaveLength(1);
      expect(changes[0]!.moved).toEqual([handle]);

      changes.length = 0;
      handle!.dissolve = 0.5;
      expect(() => field.update(view)).not.toThrow();
      expect(changes).toHaveLength(1);
      expect(changes[0]!.moved).toEqual([]);
      expect(changes[0]!.written).toEqual(new Set(['oak']));
    });

    test('a NaN visible is reported hidden once', () => {
      const {field} = oakField();
      const view = cameraAt(0, 3, 14);
      const changes: ImpostorFieldChange[] = [];
      on(field, OnFieldChange, (change: ImpostorFieldChange) => changes.push(change));
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(view);
      changes.length = 0;

      handle!.visible = Number.NaN;
      field.update(view);
      expect(changes[0]!.hidden).toEqual([handle]);

      changes.length = 0;
      handle!.dissolve = 0.5;
      field.update(view);
      expect(changes[0]!.hidden).toEqual([]);
      expect(changes[0]!.written).toEqual(new Set(['oak']));
    });

    test('update() of a camera that is no three.js Camera, before a write is consumed', () => {
      const {field} = oakField();
      const [handle] = field.plant('oak', [{x: 0, y: 0, z: 0}]);
      field.update(camera);
      const changes: ImpostorFieldChange[] = [];
      on(field, OnFieldChange, (change: ImpostorFieldChange) => changes.push(change));

      handle!.setPosition(1, 0, 0);
      for (const [given, quoted] of [
        [undefined, 'undefined'],
        [{}, '{}'],
        [new Group(), 'Group'],
      ] as const) {
        const error = errorOf(() => field.update(given as never));
        expect(error).toBeInstanceOf(TypeError);
        expect(error.message).toBe(`ImpostorField#update(): the camera is no three.js Camera, got ${quoted}`);
      }
      expect(changes).toHaveLength(0);

      field.update(camera);
      expect(changes).toHaveLength(1);
      expect(changes[0]!.moved).toEqual([handle]);
    });
  });
});
