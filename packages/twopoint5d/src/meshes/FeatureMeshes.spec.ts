import {getEffectsCount, getSignalsCount} from '@spearwolf/signalize';
import {
  BatchedMesh,
  Box3,
  BufferAttribute,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Node,
  type NodeBuilder,
  type NodeMaterial,
  Object3D,
  Raycaster,
  ShaderMaterial,
  SkinnedMesh,
  Texture,
  Vector3,
  type Vector4,
} from 'three/webgpu';
import {setCurrentStack, stack, vec4} from 'three/tsl';
import {describe, expect, test, vi} from 'vitest';

import {attributeNamesOf} from '../testing/spriteGraph.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {InstanceScale} from '../sprites/features/InstanceScale.js';
import {Tint} from '../sprites/features/Tint.js';
import {Visible} from '../sprites/features/Visible.js';
import {Yaw} from '../sprites/features/Yaw.js';
import {defineFeature} from '../sprites/SpriteFeature.js';
import type {InstancedVOBufferGeometry} from '../vertex-objects/InstancedVOBufferGeometry.js';
import {defineMeshKind} from './defineMeshKind.js';
import {FeatureMeshes} from './FeatureMeshes.js';
import {deriveMeshMaterial} from './meshMaterial.js';

vi.mock('./meshMaterial.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./meshMaterial.js')>();
  return {...actual, deriveMeshMaterial: vi.fn(actual.deriveMeshMaterial)};
});

const Tree = defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Visible, Tint]});

const Lamp = defineFeature({name: 'lamp', uniforms: {lampColor: [1, 1, 1], glow: 0}, textures: {glowMap: {}}});
const LampKind = defineMeshKind({features: [InstancePosition, Lamp]});

const box = (x = 0, y = 0, z = 0, material: Material = new MeshStandardMaterial()) => {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.position.set(x, y, z);
  return mesh;
};

const threeParts = () => {
  const root = new Object3D();
  root.add(box(0, 0, 0), box(0, 1, 0), box(0, 2, 0));
  return root;
};

const colouredBox = () => {
  const geometry = new BoxGeometry(1, 1, 1);
  geometry.setAttribute('color', new Float32BufferAttribute(new Array(geometry.attributes['position']!.count * 3).fill(0.5), 3));
  return geometry;
};

// the colour graph as three meets it: setupOutput() handed the lit colour with the stack of the fragment open
const colorGraphOf = (material: NodeMaterial): Node => {
  setCurrentStack(stack());
  try {
    return material.setupOutput({fogNode: null} as unknown as NodeBuilder, vec4(1, 1, 1, 1) as unknown as Node);
  } finally {
    setCurrentStack(null);
  }
};

const partGeometry = <Api extends object>(fm: FeatureMeshes<Api>, i = 0) => fm.meshes[i]!.geometry as InstancedVOBufferGeometry;

describe('FeatureMeshes', () => {
  test('builds one mesh per part over one pool', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 10});

    expect(fm.isFeatureMeshes).toBe(true);
    expect(fm).toBeInstanceOf(Group);
    expect(fm.kind).toBe(Tree);
    expect(fm.meshes).toHaveLength(3);
    for (const mesh of fm.meshes) {
      expect((mesh.geometry as InstancedVOBufferGeometry).instancedPool).toBe(fm.instancePool);
      expect(mesh.parent).toBe(fm);
      expect(mesh.frustumCulled).toBe(false);
      expect((mesh.material as Material & {isFeatureMeshMaterial?: boolean}).isFeatureMeshMaterial).toBe(true);
    }
    expect(fm.instancePool!.capacity).toBe(10);
    fm.dispose();
  });

  test('bakes the offset of a nested part into its copy', () => {
    const root = new Object3D();
    // the transform of the root itself does not count: the parts land relative to it
    root.position.set(50, 0, 0);
    const group = new Group();
    group.position.set(1, 0, 0);
    const child = box(0, 2, 0);
    group.add(child);
    root.add(group);

    const fm = new FeatureMeshes(Tree, {parts: root, capacity: 1});

    const center = new Box3().setFromBufferAttribute(partGeometry(fm).getAttribute('position') as never).getCenter(new Vector3());
    expect(center.toArray()).toEqual([1, 2, 0]);
    // the caller's geometry stays where it was
    child.geometry.computeBoundingBox();
    expect(child.geometry.boundingBox!.getCenter(new Vector3()).toArray()).toEqual([0, 0, 0]);
    fm.dispose();
  });

  describe('bakes the matrix of a part with quantized geometry into floats', () => {
    const FULL = 32767;
    const bakedFrom = (attributes: Record<string, BufferAttribute | InterleavedBufferAttribute>, place: (mesh: Mesh) => void) => {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
      const mesh = new Mesh(geometry, new MeshStandardMaterial());
      place(mesh);
      const root = new Object3D();
      root.add(mesh);
      const fm = new FeatureMeshes(Tree, {parts: root, capacity: 1});
      const baked = partGeometry(fm);
      fm.dispose();
      return {geometry, baked};
    };
    const valuesOf = (attribute: BufferAttribute | InterleavedBufferAttribute, i: number) =>
      Array.from({length: attribute.itemSize}, (_, c) => attribute.getComponent(i, c));
    const near = (...values: number[]) => values.map((value) => expect.closeTo(value, 6));

    test('a normalized position grows past the range of its integers', () => {
      const {baked} = bakedFrom(
        {position: new BufferAttribute(new Int16Array([FULL, 0, 0, 0, FULL, 0, 0, 0, -FULL]), 3, true)},
        (mesh) => mesh.scale.setScalar(10),
      );
      const position = baked.getAttribute('position');
      expect([0, 1, 2].map((i) => valuesOf(position, i))).toEqual([near(10, 0, 0), near(0, 10, 0), near(0, 0, -10)]);
    });

    test('a position of plain integers shrinks to fractions', () => {
      const {baked} = bakedFrom({position: new BufferAttribute(new Int16Array([100, 0, 0, 0, 100, 0, 0, 0, 100]), 3)}, (mesh) =>
        mesh.scale.setScalar(0.001),
      );
      const position = baked.getAttribute('position');
      expect([0, 1, 2].map((i) => valuesOf(position, i))).toEqual([near(0.1, 0, 0), near(0, 0.1, 0), near(0, 0, 0.1)]);
    });

    test.each([
      ['normalized', true, 10, FULL, 10],
      ['plain', false, 0.001, 100, 0.1],
    ] as const)('position and normal of one interleaved buffer: %s', (_label, normalized, scale, stored, expected) => {
      // position and normal, each padded to four components
      const buffer = new InterleavedBuffer(
        new Int16Array([stored, 0, 0, 0, 0, FULL, 0, 0, 0, stored, 0, 0, 0, FULL, 0, 0, 0, 0, stored, 0, 0, FULL, 0, 0]),
        8,
      );
      const {baked} = bakedFrom(
        {
          position: new InterleavedBufferAttribute(buffer, 3, 0, normalized),
          normal: new InterleavedBufferAttribute(buffer, 3, 4, true),
        },
        (mesh) => mesh.scale.setScalar(scale),
      );
      const [position, normal] = [baked.getAttribute('position'), baked.getAttribute('normal')];
      expect([0, 1, 2].map((i) => valuesOf(position, i))).toEqual([
        near(expected, 0, 0),
        near(0, expected, 0),
        near(0, 0, expected),
      ]);
      for (let i = 0; i < 3; i++) expect(valuesOf(normal, i)).toEqual(near(0, 1, 0));
    });

    test('a normal and a tangent of bytes turn, and the tangent keeps its w', () => {
      // off the axes, where a direction written back into bytes is rounded
      const length = Math.hypot(100, 50, 25);
      const {baked} = bakedFrom(
        {
          position: new BufferAttribute(new Float32Array(9), 3),
          normal: new BufferAttribute(new Int8Array([100, 50, 25, 100, 50, 25, 100, 50, 25]), 3, true),
          tangent: new BufferAttribute(new Int8Array([100, 50, 25, -127, 100, 50, 25, 127, 100, 50, 25, -127]), 4, true),
        },
        (mesh) => {
          mesh.rotation.y = Math.PI / 2;
        },
      );
      const turned = near(25 / length, 50 / length, -100 / length);
      for (let i = 0; i < 3; i++) {
        expect(valuesOf(baked.getAttribute('normal'), i)).toEqual(turned);
        expect(valuesOf(baked.getAttribute('tangent'), i)).toEqual([...turned, i === 1 ? 1 : -1]);
      }
    });

    test('the geometry of the caller and what no matrix changes stay as they are', () => {
      const {geometry, baked} = bakedFrom(
        {
          position: new BufferAttribute(new Int16Array([FULL, 0, 0, 0, FULL, 0, 0, 0, FULL]), 3, true),
          uv: new BufferAttribute(new Uint16Array([0, 0, 65535, 0, 0, 65535]), 2, true),
        },
        (mesh) => mesh.scale.setScalar(10),
      );
      const position = geometry.getAttribute('position');
      expect(position.array).toEqual(new Int16Array([FULL, 0, 0, 0, FULL, 0, 0, 0, FULL]));
      expect(position.normalized).toBe(true);
      const uv = baked.getAttribute('uv');
      expect(uv.array).toEqual(new Uint16Array([0, 0, 65535, 0, 0, 65535]));
      expect(uv.normalized).toBe(true);
    });
  });

  test('keeps the winding of a mirrored part', () => {
    const root = new Object3D();
    const indexed = box();
    indexed.scale.set(-1, 1, 1);
    const flat = new Mesh(new BoxGeometry(1, 1, 1).toNonIndexed(), new MeshStandardMaterial());
    flat.scale.set(1, 1, -1);
    root.add(indexed, flat);

    const fm = new FeatureMeshes(Tree, {parts: root, capacity: 1});

    const source = indexed.geometry.index!;
    const copy = partGeometry(fm, 0).index!;
    expect([copy.getX(0), copy.getX(1), copy.getX(2)]).toEqual([source.getX(0), source.getX(2), source.getX(1)]);
    // without an index the second and the third corner of every triangle swap their places
    const from = flat.geometry.getAttribute('position');
    const to = partGeometry(fm, 1).getAttribute('position');
    expect([to.getX(1), to.getY(1), to.getZ(1)]).toEqual([from.getX(2), from.getY(2), -from.getZ(2)]);
    expect([to.getX(2), to.getY(2), to.getZ(2)]).toEqual([from.getX(1), from.getY(1), -from.getZ(1)]);
    fm.dispose();
  });

  test('takes the visible meshes alone', () => {
    const root = new Object3D();
    const hidden = box();
    hidden.visible = false;
    const hiddenGroup = new Group();
    hiddenGroup.visible = false;
    hiddenGroup.add(box());
    root.add(box(), hidden, hiddenGroup);

    const fm = new FeatureMeshes(Tree, {parts: root, capacity: 1});

    expect(fm.meshes).toHaveLength(1);
    fm.dispose();
  });

  test('says so when the root itself is invisible', () => {
    const root = threeParts();
    root.visible = false;
    expect(() => new FeatureMeshes(Tree, {parts: root, capacity: 1})).toThrow(
      new Error('FeatureMeshes: the root object is invisible — traverseVisible() finds no part; set its visible to true'),
    );
  });

  test('refuses a part with morph targets, in either form', () => {
    const morphed = () => {
      const geometry = new BoxGeometry();
      geometry.morphAttributes['position'] = [geometry.getAttribute('position').clone()];
      return geometry;
    };
    const root = new Object3D();
    root.add(box(), new Mesh(morphed(), new MeshStandardMaterial()));
    const refusal =
      'FeatureMeshes: part 1 has morph targets, whose instances would all stand in its base pose — bake the pose into a geometry first';

    expect(() => new FeatureMeshes(Tree, {parts: root, capacity: 1})).toThrow(new TypeError(refusal));
    expect(
      () =>
        new FeatureMeshes(Tree, {
          parts: [
            {geometry: new BoxGeometry(), material: new MeshStandardMaterial()},
            {geometry: morphed(), material: new MeshStandardMaterial()},
          ],
          capacity: 1,
        }),
    ).toThrow(new TypeError(refusal));
  });

  test('the parts are no raycast targets: an instance is not where three sees the model', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1});
    // the model at the origin, straight in the ray
    const hits = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1)).intersectObject(fm, true);
    expect(hits).toEqual([]);
    fm.dispose();
  });

  test('refuses a SkinnedMesh, an InstancedMesh and a BatchedMesh as a part', () => {
    const under = (mesh: Mesh) => {
      const root = new Object3D();
      root.add(box(), mesh);
      return root;
    };

    expect(
      () => new FeatureMeshes(Tree, {parts: under(new SkinnedMesh(new BoxGeometry(), new MeshStandardMaterial())), capacity: 1}),
    ).toThrow(
      'FeatureMeshes: part 1 is a SkinnedMesh, whose instances would all stand in its bind pose — bake its pose into a geometry first',
    );
    expect(
      () =>
        new FeatureMeshes(Tree, {parts: under(new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 4)), capacity: 1}),
    ).toThrow(
      'FeatureMeshes: part 1 is an InstancedMesh, whose copies would be drawn as one — hand in its geometry and make each copy an instance',
    );
    expect(
      () => new FeatureMeshes(Tree, {parts: under(new BatchedMesh(1, 24, 36, new MeshStandardMaterial())), capacity: 1}),
    ).toThrow('FeatureMeshes: part 1 is a BatchedMesh, whose geometries cannot be drawn as one part — hand in meshes');
  });

  test('writes an instance once and every part sees it', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 4});
    const instance = fm.createInstance()!;

    instance.setPosition(3, 0, 4);
    fm.update();

    for (let i = 0; i < 3; i++) {
      const attribute = partGeometry(fm, i).getAttribute('instancePosition');
      expect([attribute.getX(0), attribute.getY(0), attribute.getZ(0)]).toEqual([3, 0, 4]);
      expect(partGeometry(fm, i).instanceCount).toBe(1);
    }
    fm.dispose();
  });

  test('uploads the written instances on every part', () => {
    // the parts read one pool, each through three.js buffers of its own: every part marks the same ranges
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 4});
    for (let i = 0; i < 4; i++) fm.createInstance();
    fm.update();
    const buffers = fm.meshes.map((mesh) => {
      const attribute = (mesh.geometry as InstancedVOBufferGeometry).getAttribute('instancePosition');
      return 'isInterleavedBufferAttribute' in attribute ? attribute.data : attribute;
    });
    const versions = buffers.map((buffer) => buffer.version);

    fm.update();

    expect(new Set(buffers).size).toBe(3);
    expect(new Set(buffers.map((buffer) => buffer.array)).size).toBe(1);
    for (let i = 0; i < 3; i++) {
      expect(buffers[i]!.version).toBe(versions[i]! + 1);
      expect(buffers[i]!.updateRanges).toEqual(buffers[0]!.updateRanges);
    }
    fm.dispose();
  });

  test('keeps the vertex colours of a part under Tint', () => {
    const fm = new FeatureMeshes(Tree, {
      parts: [{geometry: colouredBox(), material: new MeshStandardMaterial({vertexColors: true})}],
      capacity: 2,
    });
    const geometry = partGeometry(fm);

    expect(geometry.getAttribute('color').itemSize).toBe(3);
    expect(geometry.getAttribute('color').getX(0)).toBe(0.5);

    const instance = fm.createInstance()!;
    instance.setColorValues([1, 0, 0, 1]);
    fm.update();

    const tint = geometry.getAttribute('instance_color');
    expect([tint.getX(0), tint.getY(0), tint.getZ(0), tint.getW(0)]).toEqual([1, 0, 0, 1]);
    expect(geometry.getAttribute('color').getX(0)).toBe(0.5);
    expect([instance.r, instance.g, instance.b, instance.a]).toEqual([1, 0, 0, 1]);
    // the tint stage of the derived material reads the instance colour under its geometry name
    expect(attributeNamesOf(colorGraphOf(fm.meshes[0]!.material as NodeMaterial))).toContain('instance_color');
    fm.dispose();
  });

  test('touches a renamed attribute by its feature name', () => {
    const fm = new FeatureMeshes(Tree, {
      parts: [{geometry: colouredBox(), material: new MeshStandardMaterial({vertexColors: true})}],
      capacity: 2,
    });
    const instance = fm.createInstance()!;
    fm.update();
    const tint = partGeometry(fm).getAttribute('instance_color') as InterleavedBufferAttribute | BufferAttribute;
    const buffer = 'isInterleavedBufferAttribute' in tint ? tint.data : tint;
    // what three does as it uploads: the ranges of the first update() are gone
    buffer.clearUpdateRanges();
    const version = buffer.version;

    // a static attribute: a write alone reaches no gpu
    instance.setColorValues([1, 0, 0, 1]);
    fm.update();
    expect(buffer.version).toBe(version);

    fm.instancePool!.touchVO(instance, 'color');
    fm.update();
    expect(buffer.version).toBe(version + 1);
    expect(buffer.updateRanges).toHaveLength(1);
    fm.dispose();
  });

  test('refuses a clash that would rename the properties of an instance', () => {
    const Probe = defineFeature({name: 'probe', attributes: {color: {size: 4}}});
    const ProbeKind = defineMeshKind({features: [InstancePosition, Probe]});

    expect(
      () => new FeatureMeshes(ProbeKind, {parts: [{geometry: colouredBox(), material: new MeshStandardMaterial()}], capacity: 1}),
    ).toThrow(
      'FeatureMeshes: feature "probe" names its attribute "color" as the base geometry names one, and renaming it would change the properties of the instance — rename the attribute of the feature',
    );
  });

  test('warns once when full and answers undefined', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 2});

    expect(fm.createInstance()).toBeDefined();
    expect(fm.createInstance()).toBeDefined();
    expect(fm.createInstance()).toBeUndefined();
    expect(fm.createInstance()).toBeUndefined();

    expect(warn).toHaveBeenCalledExactlyOnceWith('FeatureMeshes: all 2 instances are in use — raise capacity');
    fm.dispose();
  });

  test('freeInstance() gives a slot back', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 2});
    const first = fm.createInstance()!;
    fm.createInstance();

    fm.freeInstance(first);

    expect(fm.instancePool!.usedCount).toBe(1);
    fm.dispose();
  });

  test('setMaterials() back and forth derives each source once', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 2});
    const instance = fm.createInstance()!;
    instance.setPosition(1, 2, 3);
    const derive = vi.mocked(deriveMeshMaterial);
    derive.mockClear();
    const a = new MeshStandardMaterial();
    const b = new MeshBasicMaterial();

    fm.setMaterials(a);
    fm.setMaterials(b);
    const derivedOfB = fm.meshes.map((mesh) => mesh.material);
    fm.setMaterials(a);
    fm.setMaterials(b);

    expect(derive).toHaveBeenCalledTimes(6);
    fm.meshes.forEach((mesh, i) => expect(mesh.material).toBe(derivedOfB[i]));
    expect(fm.instancePool!.usedCount).toBe(1);
    expect([instance.x, instance.y, instance.z]).toEqual([1, 2, 3]);
    fm.dispose();
  });

  test('setMaterials() takes one material per part', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1});
    const sources = [new MeshStandardMaterial(), new MeshBasicMaterial(), new MeshStandardMaterial()];

    const derive = vi.mocked(deriveMeshMaterial);
    derive.mockClear();
    fm.setMaterials(sources);

    // part i derives from source i
    expect(derive.mock.calls.map(([, source]) => source)).toEqual(sources);
    expect(new Set(fm.meshes.map((mesh) => mesh.material)).size).toBe(3);
    fm.dispose();
  });

  test('setMaterials() refuses a list of another length and a material it cannot draw, and keeps what it held', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1});
    const before = fm.meshes.map((mesh) => mesh.material);

    expect(() => fm.setMaterials([new MeshStandardMaterial()])).toThrow(
      'FeatureMeshes#setMaterials(): takes one material, or a list of 3 — one per part —, got a list of 1',
    );
    expect(() => fm.setMaterials([new MeshStandardMaterial(), new MeshStandardMaterial(), null as never])).toThrow(
      'FeatureMeshes#setMaterials(): material 2 must be a three.js Material, got null',
    );

    fm.meshes.forEach((mesh, i) => expect(mesh.material).toBe(before[i]));
    fm.dispose();
  });

  test('a derive that throws in setMaterials() releases what it derived and keeps what it held', () => {
    const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1});
    const before = fm.meshes.map((mesh) => mesh.material);
    const effects = getEffectsCount();
    const fresh = new MeshStandardMaterial();

    // the first part derives a material for `fresh`, the second cannot draw a ShaderMaterial
    expect(() => fm.setMaterials([fresh, new ShaderMaterial(), fresh])).toThrow(/cannot draw a ShaderMaterial/);

    expect(getEffectsCount()).toBe(effects);
    fm.meshes.forEach((mesh, i) => expect(mesh.material).toBe(before[i]));
    // the material derived in the call that threw is not kept: a later call derives anew
    vi.mocked(deriveMeshMaterial).mockClear();
    fm.setMaterials(fresh);
    expect(deriveMeshMaterial).toHaveBeenCalledTimes(3);
    fm.dispose();
  });

  test('refuses parts without a Mesh, a part without position, a list of materials and a bad capacity', () => {
    expect(() => new FeatureMeshes(Tree, {parts: new Object3D(), capacity: 1})).toThrow('FeatureMeshes: the parts hold no Mesh');
    expect(() => new FeatureMeshes(Tree, {parts: [], capacity: 1})).toThrow('FeatureMeshes: the parts hold no Mesh');
    expect(
      () =>
        new FeatureMeshes(Tree, {
          parts: [
            {geometry: new BoxGeometry(), material: new MeshStandardMaterial()},
            {geometry: new BufferGeometry(), material: new MeshStandardMaterial()},
          ],
          capacity: 1,
        }),
    ).toThrow('FeatureMeshes: part 1 has no position attribute');
    expect(
      () => new FeatureMeshes(Tree, {parts: [{geometry: {} as never, material: new MeshStandardMaterial()}], capacity: 1}),
    ).toThrow('FeatureMeshes: part 0 must have a BufferGeometry, got {}');
    const multi = new Mesh(new BoxGeometry(), [new MeshStandardMaterial(), new MeshStandardMaterial()]);
    expect(() => new FeatureMeshes(Tree, {parts: multi, capacity: 1})).toThrow(
      'FeatureMeshes: part 0 must have a three.js Material, got [MeshStandardMaterial, MeshStandardMaterial]',
    );
    expect(() => new FeatureMeshes(Tree, {parts: threeParts(), capacity: 0})).toThrow(
      'FeatureMeshes: capacity must be a whole number of 1 or more, got 0',
    );
    expect(() => new FeatureMeshes(Tree, null as never)).toThrow('FeatureMeshes: the options must be an object, got null');
    expect(() => new FeatureMeshes({} as never, {parts: threeParts(), capacity: 1})).toThrow(
      'FeatureMeshes: the kind must be a mesh kind from defineMeshKind(), got {}',
    );
  });

  test('a constructor that throws after the derive leaves no effect and no signal behind', () => {
    const effects = getEffectsCount();
    const signals = getSignalsCount();

    // no typed array holds a pool of so many instances
    expect(() => new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1e20})).toThrow(RangeError);

    expect(getEffectsCount()).toBe(effects);
    expect(getSignalsCount()).toBe(signals);
  });

  test('a constructor that throws leaves no effect and no signal behind', () => {
    const effects = getEffectsCount();
    const signals = getSignalsCount();

    expect(
      () =>
        new FeatureMeshes(Tree, {
          parts: [
            {geometry: new BoxGeometry(), material: new MeshStandardMaterial()},
            {geometry: new BoxGeometry(), material: new ShaderMaterial()},
          ],
          capacity: 1,
        }),
    ).toThrow(/cannot draw a ShaderMaterial/);

    expect(getEffectsCount()).toBe(effects);
    expect(getSignalsCount()).toBe(signals);
  });

  describe('attributeUsage', () => {
    test('takes the names of the features, also for a renamed attribute', () => {
      const fm = new FeatureMeshes(Tree, {
        parts: [{geometry: colouredBox(), material: new MeshStandardMaterial()}],
        capacity: 1,
        attributeUsage: {dynamic: ['color', 'yaw']},
      });

      expect(fm.instancePool!.descriptor.attributes.get('instance_color')!.usageType).toBe('dynamic');
      expect(fm.instancePool!.descriptor.attributes.get('yaw')!.usageType).toBe('dynamic');
      fm.dispose();
    });

    test('refuses a name the kind does not know and a list that is no list', () => {
      expect(() => new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1, attributeUsage: {dynamic: ['size']}})).toThrow(
        'FeatureMeshes: attributeUsage names "size", which is neither an attribute nor a usage word of the mesh kind; it knows "instancePosition", "yaw", "scale", "visible", "color"',
      );
      expect(() => new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1, attributeUsage: {stream: 'yaw' as never}})).toThrow(
        'FeatureMeshes: attributeUsage.stream is a list of names, got "yaw"',
      );
      expect(() => new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1, attributeUsage: 1 as never})).toThrow(
        'FeatureMeshes: attributeUsage must be an object, got 1',
      );
    });
  });

  describe('uniforms and textures', () => {
    test('one set of resources for every part, started from the options', () => {
      const glowMap = new Texture();
      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1, uniforms: {glow: 0.5}, textures: {glowMap}});

      expect(fm.uniforms!['glow']!.value).toBe(0.5);
      expect(fm.getTexture('glowMap')).toBe(glowMap);

      fm.setUniform('lampColor', 1, 0.5, 0.25);
      expect((fm.uniforms!['lampColor']!.value as Vector3).toArray()).toEqual([1, 0.5, 0.25]);

      const other = new Texture();
      fm.setTexture('glowMap', other);
      expect(fm.getTexture('glowMap')).toBe(other);
      expect(() => fm.touchTexture('glowMap')).not.toThrow();
      fm.dispose();
    });

    test('bindUniform() writes the uniform with every update(), in the local space of the group', () => {
      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1});
      fm.position.set(10, 0, 0);
      const write = vi.fn((out: Vector3, worldToLocal) => out.set(20, 0, 0).applyMatrix4(worldToLocal));

      fm.bindUniform('lampColor', {type: 'vec3', write});
      fm.update();

      expect((fm.uniforms!['lampColor']!.value as Vector3).toArray()).toEqual([10, 0, 0]);

      fm.unbindUniform('lampColor');
      fm.unbindUniform('lampColor');
      fm.update();
      expect(write).toHaveBeenCalledOnce();
      fm.dispose();
    });

    test('bindUniform() replaces a binding of the same name', () => {
      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1});
      const first = vi.fn();
      const second = vi.fn((out: Vector3) => out.set(1, 2, 3));

      fm.bindUniform('lampColor', {type: 'vec3', write: first});
      fm.bindUniform('lampColor', {type: 'vec3', write: second});
      fm.update();

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledOnce();
      fm.dispose();
    });

    test('bindUniform() refuses an unknown name, a source of another type and something that is no source', () => {
      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1});

      expect(() => fm.bindUniform('nope', {type: 'vec3', write: () => {}})).toThrow(
        'FeatureMeshes: no feature of these meshes declares the uniform "nope"',
      );
      expect(() => fm.bindUniform('glow', {type: 'vec3', write: () => {}})).toThrow(
        'FeatureMeshes: the uniform "glow" is a float, and the source bound to it writes a vec3',
      );
      expect(() => fm.bindUniform('lampColor', {type: 'vec4', write: (_out: Vector4) => {}})).toThrow(
        'FeatureMeshes: the uniform "lampColor" is a vec3, and the source bound to it writes a vec4',
      );
      expect(() => fm.bindUniform('lampColor', {} as never)).toThrow(
        'FeatureMeshes: bindUniform("lampColor") takes a source with a type of vec3 or vec4 and a write(), got {}',
      );
      fm.dispose();
    });

    test('a source that throws stops no upload and is thrown after it', () => {
      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1});
      fm.createInstance()!.setPosition(1, 2, 3);
      fm.bindUniform('lampColor', {
        type: 'vec3',
        write: () => {
          throw new Error('boom');
        },
      });

      expect(() => fm.update()).toThrow('FeatureMeshes: the source bound to the uniform "lampColor" threw: boom');
      expect(partGeometry(fm, 2).instanceCount).toBe(1);
      fm.dispose();
    });
  });

  describe('dispose()', () => {
    test('dispose() leaves geometries and source materials of the caller alive', () => {
      const geometry = new BoxGeometry();
      const source = new MeshStandardMaterial();
      const other = new MeshBasicMaterial();
      const geometryDispose = vi.spyOn(geometry, 'dispose');
      const sourceDispose = vi.spyOn(source, 'dispose');
      const otherDispose = vi.spyOn(other, 'dispose');
      const scene = new Object3D();
      const fm = new FeatureMeshes(Tree, {parts: [{geometry, material: source}], capacity: 1});
      scene.add(fm);
      const derivedOfSource = fm.meshes[0]!.material as Material;
      fm.setMaterials(other);
      const derivedOfOther = fm.meshes[0]!.material as Material;
      const derivedDisposes = [vi.spyOn(derivedOfSource, 'dispose'), vi.spyOn(derivedOfOther, 'dispose')];
      const partDispose = vi.spyOn(partGeometry(fm), 'dispose');
      const poolDispose = vi.spyOn(fm.instancePool!, 'dispose');

      fm.dispose();

      expect(geometryDispose).not.toHaveBeenCalled();
      expect(sourceDispose).not.toHaveBeenCalled();
      expect(otherDispose).not.toHaveBeenCalled();
      for (const dispose of derivedDisposes) expect(dispose).toHaveBeenCalledOnce();
      expect(partDispose).toHaveBeenCalledOnce();
      expect(poolDispose).toHaveBeenCalledOnce();
      expect(fm.parent).toBeNull();
      expect(fm.children).toHaveLength(0);
    });

    test('behaves as documented after dispose(), and a second call does nothing', () => {
      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1});
      const instance = fm.createInstance()!;

      fm.dispose();
      fm.dispose();

      expect(fm.meshes).toHaveLength(0);
      expect(fm.instancePool).toBeUndefined();
      expect(fm.createInstance()).toBeUndefined();
      expect(fm.uniforms).toBeUndefined();
      expect(fm.getTexture('glowMap')).toBeUndefined();
      expect(() => {
        fm.freeInstance(instance);
        fm.update();
        fm.setUniform('glow', 1);
        fm.setTexture('glowMap', new Texture());
        fm.touchTexture('glowMap');
        fm.bindUniform('glow', {type: 'vec3', write: () => {}});
        fm.unbindUniform('glow');
        fm.setMaterials(new MeshStandardMaterial());
      }).not.toThrow();
      expect(() => fm.bindUniform('glow', {} as never)).toThrow(/takes a source/);
      expect(() => fm.setMaterials([new MeshStandardMaterial()])).toThrow(/a list of 3/);
    });

    test('fires the dispose event of the group once', () => {
      const fm = new FeatureMeshes(Tree, {parts: threeParts(), capacity: 1});
      const disposed = vi.fn();
      fm.addEventListener('dispose', disposed);

      fm.dispose();
      fm.dispose();

      expect(disposed).toHaveBeenCalledOnce();
    });

    test('does not leak signals or effects', () => {
      const signals = getSignalsCount();
      const effects = getEffectsCount();

      const fm = new FeatureMeshes(LampKind, {parts: threeParts(), capacity: 1});
      fm.setMaterials(new MeshBasicMaterial());

      expect(getSignalsCount()).toBeGreaterThan(signals);
      expect(getEffectsCount()).toBeGreaterThan(effects);

      fm.dispose();

      expect(getSignalsCount()).toBe(signals);
      expect(getEffectsCount()).toBe(effects);
    });
  });
});
