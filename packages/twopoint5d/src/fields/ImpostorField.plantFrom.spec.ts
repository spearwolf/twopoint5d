import {
  BoxGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  type Material,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RenderTarget,
  SkinnedMesh,
  Vector3,
} from 'three/webgpu';
import {afterEach, beforeEach, describe, expect, expectTypeOf, test, vi} from 'vitest';

import {FeatureMeshes} from '../meshes/FeatureMeshes.js';
import {bakeImpostor} from '../sprites/impostor/bakeImpostor.js';
import {Dissolve} from '../sprites/features/Dissolve.js';
import {wave} from '../sprites/features/Wave.js';
import {bendByWind} from '../wind/bendByWind.js';
import {Wind} from '../wind/Wind.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {ImpostorField, type PlantFromOptions} from './ImpostorField.js';
import type {ImpostorSpeciesOptions} from './ImpostorField.js';

vi.mock('../sprites/impostor/bakeImpostor.js', () => ({bakeImpostor: vi.fn()}));

afterEach(() => {
  vi.restoreAllMocks();
});

const TILTED = 'twopoint5d.ImpostorField.tilted';
const Y = new Vector3(0, 1, 0);

const makeSheet = () =>
  new ImpostorSheet({
    target: new RenderTarget(64, 64, {count: 2}),
    hull: new DataTexture(),
    views: 4,
    cellSize: 16,
    center: new Vector3(0, 3, 4),
    radius: 2,
  });

const bakeMock = vi.mocked(bakeImpostor);
beforeEach(() => {
  bakeMock.mockReset();
  bakeMock.mockImplementation(async () => makeSheet());
});

const treeGeometry = () => new BoxGeometry(1, 2, 1).translate(0, 1, 0);
const treePart = () => new Mesh(treeGeometry(), new MeshBasicNodeMaterial());

const cameraAt = (x: number, y: number, z: number) => {
  const at = new PerspectiveCamera();
  at.position.set(x, y, z);
  return at;
};

const copy = (x: number, y: number, z: number, yaw = 0, scale = 1) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(Y, yaw), new Vector3(scale, scale, scale));

const tiltedCopy = (x: number, z: number, degrees = 20) =>
  copy(x, 0, z).multiply(new Matrix4().makeRotationX((degrees * Math.PI) / 180));

const instancedOaks = (matrices: Matrix4[], name = 'oaks') => {
  const oaks = new InstancedMesh(treeGeometry(), new MeshBasicNodeMaterial(), matrices.length);
  oaks.name = name;
  matrices.forEach((matrix, i) => oaks.setMatrixAt(i, matrix));
  return oaks;
};

const oakField = (options: Partial<ConstructorParameters<typeof ImpostorField>[0]> = {}) => {
  const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9, ...options} as never);
  field.addSpecies('oak', {sheet: makeSheet(), parts: treePart()});
  return field;
};

const countOf = (field: ImpostorField<never>) => {
  let count = 0;
  field.forEach(() => count++);
  return count;
};
const tiltedMeshesOf = (field: Group) =>
  field.children.filter((child): child is InstancedMesh => (child as InstancedMesh).isInstancedMesh);
const modelCount = (field: Group) =>
  field.children.reduce((sum, child) => sum + (child instanceof FeatureMeshes ? child.instancePool!.usedCount : 0), 0);

const plantFrom = (field: ImpostorField<never>, object: unknown, options?: unknown) =>
  (field as unknown as {plantFrom(r: unknown, o: unknown, p?: unknown): Promise<{[key: string]: number | string}[]>}).plantFrom(
    undefined,
    object,
    options,
  );

describe('ImpostorField#plantFrom() into a species added before', () => {
  test('an InstancedMesh plants a straight object per copy, in the order of the copies', async () => {
    const field = oakField();
    const handles = await plantFrom(
      field,
      instancedOaks([copy(1, 2, 3, 0.5, 1.5), copy(-4, 0, 8, -1, 2), copy(10, 1, -6, 2.5, 0.5)]),
      {
        species: 'oak',
      },
    );
    expect(handles).toHaveLength(3);
    const expected = [
      [1, 2, 3, 0.5, 1.5],
      [-4, 0, 8, -1, 2],
      [10, 1, -6, 2.5, 0.5],
    ];
    handles.forEach((handle, i) => {
      for (const [j, key] of ['x', 'y', 'z', 'yaw', 'scale'].entries()) expect(handle[key]).toBeCloseTo(expected[i]![j]!, 5);
      expect(handle['species']).toBe('oak');
    });
    expect(countOf(field)).toBe(3);
  });

  test('places are taken in the local space of the field, through the parents of the object', async () => {
    const field = oakField();
    field.position.set(100, 0, 0);
    field.rotation.y = 0.5;
    const parent = new Group();
    parent.position.set(110, 0, 0);
    const world = [copy(1, 0, 2, 0.3), copy(-3, 1, 5, 1)];
    const oaks = instancedOaks(world);
    parent.add(oaks);
    parent.updateMatrixWorld(true);

    const handles = await plantFrom(field, oaks, {species: 'oak'});
    handles.forEach((handle, i) => {
      const at = field.worldToLocal(new Vector3(110, 0, 0).add(new Vector3().setFromMatrixPosition(world[i]!)));
      expect(handle['x']).toBeCloseTo(at.x, 4);
      expect(handle['y']).toBeCloseTo(at.y, 4);
      expect(handle['z']).toBeCloseTo(at.z, 4);
    });
    expect(handles[0]!['yaw']).toBeCloseTo(0.3 - 0.5, 5);
    expect(handles[1]!['yaw']).toBeCloseTo(1 - 0.5, 5);
  });

  test('the object leaves its parent and is not disposed', async () => {
    const field = oakField();
    const parent = new Group();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    parent.add(oaks);
    const geometry = vi.spyOn(oaks.geometry, 'dispose');
    const material = vi.spyOn(oaks.material as MeshBasicNodeMaterial, 'dispose');
    await plantFrom(field, oaks, {species: 'oak'});
    expect(oaks.parent).toBeNull();
    expect(geometry).not.toHaveBeenCalled();
    expect(material).not.toHaveBeenCalled();
  });

  test('straighten left out: a tilted copy stays tilted in an InstancedMesh of the field, with one warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField();
    const tilted = tiltedCopy(20, 5);
    const oaks = instancedOaks([copy(0, 0, 0), tilted, copy(40, 0, 0)]);
    const handles = await plantFrom(field, oaks, {species: 'oak'});

    expect(handles).toHaveLength(2);
    const meshes = tiltedMeshesOf(field);
    expect(meshes).toHaveLength(1);
    const [mesh] = meshes as [InstancedMesh];
    expect(mesh.count).toBe(1);
    expect(mesh.name).toBe(TILTED);
    expect(mesh.geometry).toBe(oaks.geometry);
    expect(mesh.material).toBe(oaks.material);
    const stored = new Matrix4();
    mesh.getMatrixAt(0, stored);
    stored.elements.forEach((value, i) => expect(value).toBeCloseTo(tilted.elements[i]!, 5));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'ImpostorField: 1 copy of "oaks" is tilted and stays as it is — no dissolve, no handle; plantFrom(…, {straighten: true}) stands it upright in the field, {straighten: false} keeps it tilted without this warning',
    );
  });

  test("the warning lists the field's features, its shadow and the handle", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField({features: [wave({weight: 'height'}), Dissolve], shadow: true} as never);
    await plantFrom(field, instancedOaks([tiltedCopy(0, 0), tiltedCopy(5, 0), tiltedCopy(9, 0)]), {species: 'oak'});
    expect(warn).toHaveBeenCalledWith(
      'ImpostorField: 3 copies of "oaks" are tilted and stay as they are — no sway, no dissolve, no shadow, no handle; plantFrom(…, {straighten: true}) stands them upright in the field, {straighten: false} keeps them tilted without this warning',
    );
  });

  test('the warning says no sway for a field that bends in a wind', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField({features: [bendByWind(new Wind(), {weight: 'height'})]} as never);
    await plantFrom(field, instancedOaks([tiltedCopy(0, 0)]), {species: 'oak'});
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('is tilted and stays as it is — no sway, no handle;'));
  });

  test('the warning comes once per field', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField();
    await plantFrom(field, instancedOaks([tiltedCopy(0, 0)]), {species: 'oak'});
    await plantFrom(field, instancedOaks([tiltedCopy(9, 0)]), {species: 'oak'});
    expect(warn).toHaveBeenCalledTimes(1);
    await plantFrom(oakField(), instancedOaks([tiltedCopy(0, 0)]), {species: 'oak'});
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test('straighten: false keeps them tilted without a word', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField();
    const handles = await plantFrom(field, instancedOaks([tiltedCopy(0, 0), copy(9, 0, 0)]), {species: 'oak', straighten: false});
    expect(handles).toHaveLength(1);
    expect(tiltedMeshesOf(field)).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  test('straighten: true stands every copy upright, its scale the mean of its axes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField();
    const bent = new Matrix4().compose(
      new Vector3(5, 0, 6),
      new Quaternion().setFromAxisAngle(Y, 0.8).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.3)),
      new Vector3(1, 1.2, 1.1),
    );
    const handles = await plantFrom(field, instancedOaks([copy(0, 0, 0), bent, tiltedCopy(9, 0)]), {
      species: 'oak',
      straighten: true,
    });
    expect(handles).toHaveLength(3);
    expect(handles[1]!['yaw']).toBeCloseTo(0.8, 5);
    expect(handles[1]!['scale']).toBeCloseTo(1.1, 5);
    expect(tiltedMeshesOf(field)).toHaveLength(0);
    expect(warn).not.toHaveBeenCalled();
  });

  test("the tilted copies draw with the species' materials where it has them", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9});
    const materials = new MeshBasicNodeMaterial();
    field.addSpecies('oak', {sheet: makeSheet(), parts: treePart(), materials});
    await plantFrom(field as never, instancedOaks([tiltedCopy(0, 0)]), {species: 'oak'});
    expect(tiltedMeshesOf(field)[0]!.material).toBe(materials);
  });

  test('a Group of InstancedMeshes is one object per copy, each mesh a part', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9});
    const trunk = treeGeometry();
    const crown = new BoxGeometry(2, 2, 2);
    field.addSpecies('oak', {
      sheet: makeSheet(),
      parts: [
        {geometry: trunk.clone(), material: new MeshBasicNodeMaterial()},
        {geometry: crown.clone(), material: new MeshBasicNodeMaterial()},
      ],
    });
    const matrices = [copy(0, 0, 0), tiltedCopy(20, 0), copy(40, 0, 0)];
    const group = new Group();
    group.name = 'oaks';
    for (const geometry of [trunk, crown]) {
      const mesh = new InstancedMesh(geometry, new MeshBasicNodeMaterial(), 3);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      group.add(mesh);
    }
    const handles = await plantFrom(field as never, group, {species: 'oak'});
    expect(handles).toHaveLength(2);
    const meshes = tiltedMeshesOf(field);
    expect(meshes.map((mesh) => mesh.count)).toEqual([1, 1]);
    expect(meshes.map((mesh) => mesh.geometry)).toEqual([trunk, crown]);
  });

  test('linked duplicates plant a copy per child', async () => {
    const field = oakField();
    const geometry = treeGeometry();
    const material = new MeshBasicNodeMaterial();
    const oaks = new Group();
    oaks.name = 'oaks';
    for (const [x, z] of [
      [0, 0],
      [7, 3],
    ] as const) {
      const child = new Mesh(geometry, material);
      child.position.set(x, 0, z);
      oaks.add(child);
    }
    const handles = await plantFrom(field, oaks, {species: 'oak'});
    expect(handles.map((handle) => [handle['x'], handle['z']])).toEqual([
      [0, 0],
      [7, 3],
    ]);
  });

  test("the handles are the field's", async () => {
    const field = oakField();
    await plantFrom(field, instancedOaks([copy(0, 0, 0), copy(100, 0, 0), copy(200, 0, 0)]), {species: 'oak'});
    field.update(cameraAt(0, 0, 5));
    expect(modelCount(field)).toBe(1);
  });

  test("clear() and dispose() take the tilted copies away, the object's geometry and material stay", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const field = oakField();
    const oaks = instancedOaks([tiltedCopy(0, 0)]);
    const geometry = vi.spyOn(oaks.geometry, 'dispose');
    const material = vi.spyOn(oaks.material as MeshBasicNodeMaterial, 'dispose');
    await plantFrom(field, oaks, {species: 'oak'});
    const mesh = tiltedMeshesOf(field)[0]!;
    const meshDispose = vi.spyOn(mesh, 'dispose');
    field.clear();
    expect(tiltedMeshesOf(field)).toHaveLength(0);
    expect(meshDispose).toHaveBeenCalledTimes(1);

    const other = oakField();
    await plantFrom(other, instancedOaks([tiltedCopy(0, 0)]), {species: 'oak'});
    const second = tiltedMeshesOf(other)[0]!;
    const secondDispose = vi.spyOn(second, 'dispose');
    other.dispose();
    expect(secondDispose).toHaveBeenCalledTimes(1);
    expect(geometry).not.toHaveBeenCalled();
    expect(material).not.toHaveBeenCalled();
  });

  test('a disposed field answers [] and leaves the object in its parent', async () => {
    const field = oakField();
    field.dispose();
    const parent = new Group();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    parent.add(oaks);
    expect(await plantFrom(field, oaks, {species: 'oak'})).toEqual([]);
    expect(oaks.parent).toBe(parent);
  });
});

describe('ImpostorField#plantFrom() refusals', () => {
  const refused = async (options: unknown, object: unknown, error: ErrorConstructor | TypeErrorConstructor, message: RegExp) => {
    const field = oakField();
    const parent = new Group();
    if ((object as Object3D | undefined)?.isObject3D) parent.add(object as Object3D);
    await expect(plantFrom(field, object, options)).rejects.toThrow(error);
    await expect(plantFrom(field, object, options)).rejects.toThrow(message);
    expect(countOf(field)).toBe(0);
    expect(tiltedMeshesOf(field)).toHaveLength(0);
    if (parent.children.length > 0) expect((object as Object3D).parent).toBe(parent);
  };

  test.each([
    ['null', null],
    ['a string', 'oak'],
  ])('options that are %s', async (_name, options) => {
    await refused(
      options,
      instancedOaks([copy(0, 0, 0)]),
      TypeError,
      /^ImpostorField#plantFrom\(\): the options must be an object/,
    );
  });

  test('a group of SkinnedMeshes', async () => {
    const geometry = treeGeometry();
    const material = new MeshBasicNodeMaterial();
    const statues = new Group().add(new SkinnedMesh(geometry, material), new SkinnedMesh(geometry, material));
    statues.name = 'statues';
    await refused({species: 'oak'}, statues, TypeError, /child 0 of "statues" is a SkinnedMesh/);
  });

  test('a species that is no string', async () => {
    await refused({species: 5}, instancedOaks([copy(0, 0, 0)]), TypeError, /species must be a string/);
  });

  test('a straighten that is no boolean', async () => {
    await refused(
      {species: 'oak', straighten: 'yes'},
      instancedOaks([copy(0, 0, 0)]),
      TypeError,
      /straighten must be true or false/,
    );
  });

  test('what copiesOf() refuses', async () => {
    await refused(
      {species: 'oak'},
      new Mesh(treeGeometry(), new MeshBasicNodeMaterial()),
      TypeError,
      /^ImpostorField#plantFrom\(\): the object holds no copies/,
    );
  });

  test('a species not added', async () => {
    await refused(
      {species: 'ash'},
      instancedOaks([copy(0, 0, 0)]),
      Error,
      /^ImpostorField#plantFrom\(\): no species "ash" — the species are: "oak"/,
    );
  });

  test('parts that differ in their count', async () => {
    const group = new Group();
    group.name = 'oaks';
    for (const geometry of [treeGeometry(), treeGeometry()])
      group.add(new InstancedMesh(geometry, new MeshBasicNodeMaterial(), 1));
    await refused(
      {species: 'oak'},
      group,
      Error,
      /^ImpostorField#plantFrom\(\): the parts of "oaks" differ from the parts of the species "oak": 2 parts against 1/,
    );
  });

  test('parts that differ in their vertices', async () => {
    const field = new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9});
    field.addSpecies('oak', {sheet: makeSheet(), parts: new Mesh(new PlaneGeometry(1, 1), new MeshBasicNodeMaterial())});
    const oaks = instancedOaks([copy(0, 0, 0)]);
    const parent = new Group().add(oaks);
    await expect(plantFrom(field as never, oaks, {species: 'oak'})).rejects.toThrow(
      /the parts of "oaks" differ from the parts of the species "oak": part 0 holds 24 vertices against 4/,
    );
    expect(countOf(field as never)).toBe(0);
    expect(oaks.parent).toBe(parent);
  });

  test('parts that differ in their indices', async () => {
    const field = oakField();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    oaks.geometry.setIndex(Array.from(oaks.geometry.index!.array).slice(0, 30));
    const parent = new Group().add(oaks);
    await expect(plantFrom(field, oaks, {species: 'oak'})).rejects.toThrow(/part 0 holds 30 indices against 36/);
    expect(oaks.parent).toBe(parent);
  });

  test('a geometry without position is a difference, not a crash', async () => {
    const field = oakField();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    oaks.geometry.deleteAttribute('position');
    const parent = new Group().add(oaks);
    await expect(plantFrom(field, oaks, {species: 'oak'})).rejects.toThrow(/part 0 holds no position/);
    expect(oaks.parent).toBe(parent);
  });
});

describe('ImpostorField#plantFrom() adds a species and bakes it', () => {
  const renderer = {isWebGPURenderer: true};
  const bakeInto = (field: ImpostorField<never>, object: unknown, options?: unknown) =>
    (field as unknown as {plantFrom(r: unknown, o: unknown, p?: unknown): Promise<{[key: string]: number | string}[]>}).plantFrom(
      renderer,
      object,
      options,
    );
  const emptyField = () => new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9} as never);

  test('without species, plantFrom() adds one under the name of the object, its sheet baked with options.bake', async () => {
    const sheet = makeSheet();
    bakeMock.mockResolvedValueOnce(sheet);
    const field = emptyField();
    const oaks = instancedOaks([copy(1, 0, 2), copy(3, 0, 4)]);
    const handles = await bakeInto(field, oaks, {bake: {views: 8}});

    expect(bakeMock).toHaveBeenCalledTimes(1);
    const [rendererArg, model, bakeOptions] = bakeMock.mock.calls[0]!;
    expect(rendererArg).toBe(renderer);
    expect(bakeOptions).toEqual({views: 8});
    const meshes = (model as Group).children as Mesh[];
    expect(meshes).toHaveLength(1);
    expect(meshes[0]!.geometry).toBe(oaks.geometry);
    expect(meshes[0]!.material).toBe(oaks.material);
    expect(meshes[0]!.position.lengthSq()).toBe(0);

    const species = field.species('oaks');
    expect(species.sheet).toBe(sheet);
    expect(species.parts).toEqual([{geometry: oaks.geometry, material: oaks.material}]);
    expect(handles).toHaveLength(2);
    expect(handles[0]!['species']).toBe('oaks');
    expect(countOf(field as never)).toBe(2);
  });

  test('the field disposes the sheet it baked, never one handed in', async () => {
    const field = emptyField();
    const handedIn = makeSheet();
    const handedInDispose = vi.spyOn(handedIn, 'dispose');
    field.addSpecies('oak', {sheet: handedIn, parts: treePart()});
    const baked = makeSheet();
    const bakedDispose = vi.spyOn(baked, 'dispose');
    bakeMock.mockResolvedValueOnce(baked);
    await bakeInto(field as never, instancedOaks([copy(0, 0, 0)]));
    expect(bakedDispose).not.toHaveBeenCalled();
    field.dispose();
    expect(bakedDispose).toHaveBeenCalledTimes(1);
    expect(handedInDispose).not.toHaveBeenCalled();
  });

  test.each([
    [
      'bake beside species',
      {species: 'oak', bake: {views: 8}},
      'oaks',
      TypeError,
      /^ImpostorField#plantFrom\(\): bake bakes the sheet of a species plantFrom\(\) adds — leave it out beside species/,
    ],
    [
      'an object without a name',
      {},
      '',
      Error,
      /^ImpostorField#plantFrom\(\): the object has no name to name its species after — name it, or give options.species/,
    ],
    [
      'a name taken',
      {},
      'oak',
      Error,
      /^ImpostorField#plantFrom\(\): the species "oak" is added already — give species: "oak" to plant into it/,
    ],
  ])('the refusals before the bake bake nothing: %s', async (_name, options, name, error, message) => {
    const field = oakField();
    const oaks = instancedOaks([copy(0, 0, 0)], name);
    const parent = new Group().add(oaks);
    await expect(bakeInto(field as never, oaks, options)).rejects.toThrow(error);
    await expect(bakeInto(field as never, oaks, options)).rejects.toThrow(message);
    expect(bakeMock).not.toHaveBeenCalled();
    expect(oaks.parent).toBe(parent);
    expect(countOf(field as never)).toBe(0);
  });

  test('what bakeImpostor rejects comes through; nothing is added or planted', async () => {
    bakeMock.mockRejectedValueOnce(new TypeError('renderer must be a WebGPURenderer'));
    const field = emptyField();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    const parent = new Group().add(oaks);
    await expect(bakeInto(field as never, oaks)).rejects.toThrow(new TypeError('renderer must be a WebGPURenderer'));
    expect(() => field.species('oaks')).toThrow();
    expect(oaks.parent).toBe(parent);
    expect(countOf(field as never)).toBe(0);
  });

  test('a refusal of addSpecies() after the bake disposes the sheet', async () => {
    const sheet = makeSheet();
    const sheetDispose = vi.spyOn(sheet, 'dispose');
    bakeMock.mockResolvedValueOnce(sheet);
    const field = emptyField();
    const oaks = new InstancedMesh(treeGeometry(), [new MeshBasicNodeMaterial(), new MeshBasicNodeMaterial()], 2);
    oaks.name = 'oaks';
    oaks.setMatrixAt(0, copy(0, 0, 0));
    // a tilted copy too: it would be built as a tilted mesh, were it not for the refusal
    oaks.setMatrixAt(1, tiltedCopy(9, 0));
    const parent = new Group().add(oaks);
    await expect(bakeInto(field as never, oaks)).rejects.toThrow(
      /^FeatureMeshes: part 0 must have a three\.js Material, got \[MeshBasicNodeMaterial, MeshBasicNodeMaterial\]/,
    );
    expect(sheetDispose).toHaveBeenCalledTimes(1);
    expect(() => field.species('oaks')).toThrow();
    expect(oaks.parent).toBe(parent);
    expect(countOf(field as never)).toBe(0);
    expect(tiltedMeshesOf(field)).toHaveLength(0);
  });

  test('a field disposed during the bake answers [] and disposes the sheet', async () => {
    const sheet = makeSheet();
    const sheetDispose = vi.spyOn(sheet, 'dispose');
    let resolve!: (sheet: ImpostorSheet) => void;
    bakeMock.mockReturnValueOnce(new Promise<ImpostorSheet>((r) => (resolve = r)));
    const field = emptyField();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    const parent = new Group().add(oaks);
    const planting = bakeInto(field as never, oaks);
    field.dispose();
    resolve(sheet);
    await expect(planting).resolves.toEqual([]);
    expect(sheetDispose).toHaveBeenCalledTimes(1);
    expect(oaks.parent).toBe(parent);
  });

  test('a species of the same name added during the bake is refused, the sheet disposed', async () => {
    const sheet = makeSheet();
    const sheetDispose = vi.spyOn(sheet, 'dispose');
    let resolve!: (sheet: ImpostorSheet) => void;
    bakeMock.mockReturnValueOnce(new Promise<ImpostorSheet>((r) => (resolve = r)));
    const field = emptyField();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    const parent = new Group().add(oaks);
    const planting = bakeInto(field as never, oaks);
    field.addSpecies('oaks', {sheet: makeSheet(), parts: treePart()});
    resolve(sheet);
    await expect(planting).rejects.toThrow(/the species "oaks" is added already/);
    expect(sheetDispose).toHaveBeenCalledTimes(1);
    expect(oaks.parent).toBe(parent);
    expect(countOf(field as never)).toBe(0);
  });
});

describe('ImpostorField#plantFrom() takes the materials of the species it adds', () => {
  const renderer = {isWebGPURenderer: true};
  const bakeInto = (field: ImpostorField<never>, object: unknown, options?: unknown) =>
    (field as unknown as {plantFrom(r: unknown, o: unknown, p?: unknown): Promise<{[key: string]: number | string}[]>}).plantFrom(
      renderer,
      object,
      options,
    );
  const emptyField = () => new ImpostorField({features: [Dissolve], chunkSize: 50, nearLimit: 4, reach: 9} as never);
  const litBy = (colorNode: unknown) => {
    const material = new MeshBasicNodeMaterial();
    material.colorNode = colorNode as never;
    return material;
  };
  const modelsOf = (field: Group) => field.children.find((child): child is FeatureMeshes => child instanceof FeatureMeshes)!;
  const twoParts = (name: string) => {
    const group = new Group();
    group.name = name;
    for (const geometry of [treeGeometry(), new BoxGeometry(2, 2, 2)]) {
      const mesh = new InstancedMesh(geometry, new MeshBasicNodeMaterial(), 1);
      mesh.setMatrixAt(0, copy(0, 0, 0));
      group.add(mesh);
    }
    return group;
  };
  // a three.js node stands for a colour; any distinct object does for what the material only carries
  const [red, green] = [{name: 'red'}, {name: 'green'}];

  test('adds its species with the materials given: one for all, one per part', async () => {
    const one = emptyField();
    await bakeInto(one as never, twoParts('maskwood'), {materials: litBy(red)});
    const lit = modelsOf(one).meshes.map((mesh) => (mesh.material as MeshBasicNodeMaterial).colorNode);
    expect(lit).toEqual([red, red]);

    const each = emptyField();
    await bakeInto(each as never, twoParts('maskwood'), {materials: [litBy(red), litBy(green)]});
    const own = modelsOf(each).meshes.map((mesh) => (mesh.material as MeshBasicNodeMaterial).colorNode);
    expect(own).toEqual([red, green]);
  });

  test('the sheet is baked of the object as it is, not of the materials given', async () => {
    const field = emptyField();
    const oaks = instancedOaks([copy(0, 0, 0)]);
    await bakeInto(field as never, oaks, {materials: litBy(red)});
    const [, model] = bakeMock.mock.calls[0]!;
    expect(((model as Group).children[0] as Mesh).material).toBe(oaks.material);
  });

  test('the tilted copies draw with the materials given', async () => {
    const field = emptyField();
    const lit = litBy(red);
    await bakeInto(field as never, instancedOaks([copy(0, 0, 0), tiltedCopy(9, 0)], 'maskwood'), {
      straighten: false,
      materials: lit,
    });
    expect(tiltedMeshesOf(field)[0]!.material).toBe(lit);
    expect(tiltedMeshesOf(field)[0]!.name).toBe(TILTED);
  });

  describe('refuses', () => {
    const refused = async (options: unknown, object: Object3D, error: ErrorConstructor, message: string) => {
      const field = emptyField();
      const parent = new Group().add(object);
      await expect(bakeInto(field as never, object, options)).rejects.toThrow(error);
      await expect(bakeInto(field as never, object, options)).rejects.toThrow(message);
      expect(bakeMock).not.toHaveBeenCalled();
      expect(object.parent).toBe(parent);
      expect(() => field.species(object.name)).toThrow();
    };

    test('materials beside species', async () => {
      const field = oakField();
      const oaks = instancedOaks([copy(0, 0, 0)]);
      const parent = new Group().add(oaks);
      const options = {species: 'oak', materials: new MeshBasicNodeMaterial()};
      await expect(bakeInto(field as never, oaks, options)).rejects.toThrow(TypeError);
      await expect(bakeInto(field as never, oaks, options)).rejects.toThrow(
        'ImpostorField#plantFrom(): materials are those of a species plantFrom() adds — leave them out beside species',
      );
      expect(bakeMock).not.toHaveBeenCalled();
      expect(oaks.parent).toBe(parent);
    });

    test('a material that is none', async () => {
      await refused(
        {materials: 'red'},
        instancedOaks([copy(0, 0, 0)]),
        TypeError,
        'ImpostorField#plantFrom(): materials must be a material or a list of one per part, got "red"',
      );
      await refused(
        {materials: 5},
        instancedOaks([copy(0, 0, 0)]),
        TypeError,
        'ImpostorField#plantFrom(): materials must be a material or a list of one per part, got 5',
      );
    });

    test('a list entry that is none, named by its place', async () => {
      await refused(
        {materials: [new MeshBasicNodeMaterial(), 5]},
        twoParts('maskwood'),
        TypeError,
        'ImpostorField#plantFrom(): materials[1] must be a material, got 5',
      );
    });

    test('a list of another length than the parts', async () => {
      await refused(
        {materials: [new MeshBasicNodeMaterial(), new MeshBasicNodeMaterial()]},
        instancedOaks([copy(0, 0, 0)], 'maskwood'),
        RangeError,
        'ImpostorField#plantFrom(): materials lists 2 materials for the 1 part of "maskwood"',
      );
      await refused(
        {materials: [new MeshBasicNodeMaterial()]},
        twoParts('maskwood'),
        RangeError,
        'ImpostorField#plantFrom(): materials lists 1 material for the 2 parts of "maskwood"',
      );
    });
  });

  test('types materials as addSpecies does', () => {
    expectTypeOf<PlantFromOptions['materials']>().toEqualTypeOf<ImpostorSpeciesOptions['materials']>();
    expectTypeOf<PlantFromOptions['materials']>().toEqualTypeOf<Material | readonly Material[] | undefined>();
  });
});
