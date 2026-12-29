import {
  BatchedMesh,
  Bone,
  BoxGeometry,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {describeValue} from '../utils/describeValue.js';
import {copiesOf, placeOfCopy} from './copiesOf.js';

const WHERE = 'ImpostorField#plantFrom()';
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const quat = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, 'XYZ'));
const matrix = (q: Quaternion, s: [number, number, number] = [1, 1, 1], p: [number, number, number] = [0, 0, 0]) =>
  new Matrix4().compose(new Vector3(...p), q, new Vector3(...s));
const aboutY = (a: number) => quat(0, a, 0);
const aboutX = (a: number) => quat(a, 0, 0);

const expectClose = (a: Matrix4, b: Matrix4) =>
  a.toArray().forEach((value, i) => expect(value).toBeCloseTo(b.elements[i] as number, 6));

describe('placeOfCopy', () => {
  test('a turn about +Y alone is straight, its yaw that turn', () => {
    const place = placeOfCopy(matrix(aboutY(1.2), [1.5, 1.5, 1.5], [3, 1, -2]));
    expect(place.x).toBeCloseTo(3, 6);
    expect(place.y).toBeCloseTo(1, 6);
    expect(place.z).toBeCloseTo(-2, 6);
    expect(place.yaw).toBeCloseTo(1.2, 6);
    expect(place.scale).toBeCloseTo(1.5, 6);
    expect(place.tilted).toBe(false);
  });

  test('the yaw lies in (−π, π]', () => {
    expect(placeOfCopy(matrix(aboutY(3))).yaw).toBeCloseTo(3, 6);
    expect(placeOfCopy(matrix(aboutY(-3))).yaw).toBeCloseTo(-3, 6);
    expect(placeOfCopy(matrix(aboutY(4))).yaw).toBeCloseTo(4 - 2 * Math.PI, 6);
  });

  test('within the tolerance a copy is straight', () => {
    const place = placeOfCopy(matrix(aboutX(rad(0.4)), [1, 1.004, 1]));
    expect(place.tilted).toBe(false);
    expect(place.scale).toBeCloseTo(3.004 / 3, 6);
  });

  test.each([
    ['0.6° about X', matrix(aboutX(rad(0.6)))],
    ['an axis 0.6 % longer', matrix(quat(0, 0, 0), [1, 1.006, 1])],
    ['30° about Z', matrix(quat(0, 0, rad(30)))],
  ])('beyond the tolerance a copy is tilted: %s', (_name, m) => {
    expect(placeOfCopy(m).tilted).toBe(true);
  });

  test('a mirrored copy is tilted', () => {
    expect(placeOfCopy(matrix(quat(0, 0, 0), [-1, 1, 1])).tilted).toBe(true);
  });

  test.each([
    ['Ry · Rx', aboutY(0.8).multiply(aboutX(0.3))],
    ['Rx · Ry', aboutX(0.3).multiply(aboutY(0.8))],
  ])('a tilted copy keeps its turn about +Y and the mean of its axes: %s', (_label, q) => {
    const place = placeOfCopy(matrix(q, [1, 1.2, 1.1]));
    expect(place.tilted).toBe(true);
    expect(place.scale).toBeCloseTo(1.1, 6);
    expect(place.yaw).toBeCloseTo(0.8, 6);
  });

  test('a copy squashed to 0 on one axis is tilted, its yaw and scale read off the columns', () => {
    const place = placeOfCopy(matrix(aboutY(1), [1, 0, 1]));
    expect(place.tilted).toBe(true);
    expect(place.scale).toBeCloseTo(2 / 3, 6);
    expect(place.yaw).toBeCloseTo(1, 6);
  });

  test('a copy squashed to 0 on two axes is tilted', () => {
    const onlyZ = placeOfCopy(matrix(aboutY(1), [0, 0, 2]));
    expect(onlyZ).toMatchObject({tilted: true});
    expect(onlyZ.scale).toBeCloseTo(2 / 3, 6);
    expect(onlyZ.yaw).toBeCloseTo(1, 6);
    const onlyX = placeOfCopy(matrix(aboutY(-2), [3, 0, 0]));
    expect(onlyX.yaw).toBeCloseTo(-2, 6);
    expect(onlyX.scale).toBeCloseTo(1, 6);
  });

  test('a copy scaled to 0 stands straight at scale 0', () => {
    const place = placeOfCopy(matrix(aboutY(1), [0, 0, 0], [1, 2, 3]));
    expect(place).toMatchObject({x: 1, y: 2, z: 3, scale: 0, yaw: 0, tilted: false});
  });
});

describe('copiesOf', () => {
  const box = new BoxGeometry();
  const material = new MeshBasicMaterial();
  const instanced = (count: number, x = 0) => {
    const mesh = new InstancedMesh(box, material, count);
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, new Matrix4().makeTranslation(x + i, i * 2, 0));
    return mesh;
  };
  const instanceMatrix = (mesh: InstancedMesh, i: number) => {
    const m = new Matrix4();
    mesh.getMatrixAt(i, m);
    return m;
  };

  test('an InstancedMesh: one part, a copy per instance, after the world matrix of the mesh', () => {
    const mesh = new InstancedMesh(box, material, 3);
    mesh.position.set(10, 0, 0);
    for (let i = 0; i < 3; i++) mesh.setMatrixAt(i, new Matrix4().makeTranslation(0, i + 1, 0));
    mesh.count = 2;
    const copies = copiesOf(mesh, WHERE);
    expect(copies.parts).toEqual([{geometry: box, material}]);
    expect(copies.matrices).toHaveLength(2);
    mesh.updateMatrixWorld(true);
    copies.matrices.forEach((m, i) => expectClose(m, mesh.matrixWorld.clone().multiply(instanceMatrix(mesh, i))));
  });

  test('a Group of InstancedMeshes of one count: each mesh a part, the copies of the first', () => {
    const group = new Group();
    group.name = 'oaks';
    group.position.set(0, 0, 5);
    const a = instanced(3);
    const b = new InstancedMesh(new BoxGeometry(2, 2, 2), material, 3);
    group.add(a, b);
    const copies = copiesOf(group, WHERE);
    expect(copies.name).toBe('oaks');
    expect(copies.parts.map((part) => part.geometry)).toEqual([a.geometry, b.geometry]);
    expect(copies.matrices).toHaveLength(3);
    group.updateMatrixWorld(true);
    copies.matrices.forEach((m, i) => expectClose(m, group.matrixWorld.clone().multiply(instanceMatrix(a, i))));
  });

  const linked = () => {
    const oaks = new Object3D();
    oaks.name = 'oaks';
    for (let i = 0; i < 3; i++) {
      const child = new Mesh(box, material);
      child.position.set(i, 0, 0);
      oaks.add(child);
    }
    return oaks;
  };

  test('linked duplicates: each child a copy, one part', () => {
    const oaks = linked();
    const copies = copiesOf(oaks, WHERE);
    expect(copies.name).toBe('oaks');
    expect(copies.parts).toEqual([{geometry: box, material}]);
    oaks.updateMatrixWorld(true);
    copies.matrices.forEach((m, i) => expectClose(m, (oaks.children[i] as Object3D).matrixWorld));
  });

  test('the parents of the object count', () => {
    const parent = new Object3D();
    parent.position.set(0, 0, -7);
    const oaks = linked();
    parent.add(oaks);
    const copies = copiesOf(oaks, WHERE);
    copies.matrices.forEach((m) => expect(m.elements[14]).toBeCloseTo(-7, 6));
  });

  describe('refusals', () => {
    const noCopies = /^ImpostorField#plantFrom\(\): the object holds no copies — plantFrom\(\) takes an InstancedMesh/;
    test.each([
      ['not an Object3D', () => ({})],
      ['a plain Mesh', () => new Mesh(box, material)],
      ['an empty Object3D', () => new Object3D()],
      ['an InstancedMesh of count 0', () => new InstancedMesh(box, material, 0)],
      ['a group of different counts', () => new Group().add(instanced(2), instanced(3))],
      ['a group mixed with another child', () => new Group().add(instanced(2), new Mesh(box, material))],
      ['children of two geometries', () => new Object3D().add(new Mesh(box, material), new Mesh(new BoxGeometry(), material))],
      ['children of two materials', () => new Object3D().add(new Mesh(box, material), new Mesh(box, new MeshBasicMaterial()))],
      ['a child with children', () => new Object3D().add(new Mesh(box, material).add(new Object3D()))],
      [
        'a SkinnedMesh with Mesh children',
        () => new SkinnedMesh(box, material).add(new Mesh(box, material), new Mesh(box, material)),
      ],
    ])('%s is refused with a TypeError', (_name, make) => {
      expect(() => copiesOf(make(), WHERE)).toThrow(TypeError);
      expect(() => copiesOf(make(), WHERE)).toThrow(noCopies);
    });

    const skinned = () => new SkinnedMesh(box, material);
    const posed = 'a SkinnedMesh, whose copies would all stand in its bind pose — bake its pose into a geometry first';

    test.each([
      ['two SkinnedMeshes', () => [skinned(), skinned()], `child 0 of "statues" is ${posed}`],
      ['a SkinnedMesh with its Bone as its child', () => [skinned().add(new Bone())], `child 0 of "statues" is ${posed}`],
      ['a Bone beside a SkinnedMesh', () => [new Bone(), skinned()], `child 1 of "statues" is ${posed}`],
      ['an InstancedMesh beside a SkinnedMesh', () => [instanced(2), skinned()], `child 1 of "statues" is ${posed}`],
      [
        'a BatchedMesh',
        () => [new BatchedMesh(2, 100, 100, material)],
        'child 0 of "statues" is a BatchedMesh, whose geometries cannot be planted as one part — make an InstancedMesh of each of them',
      ],
    ])('a mesh whose geometry is not what it draws is refused: %s', (_label, children, message) => {
      const statues = new Group();
      statues.name = 'statues';
      statues.add(...children());
      expect(() => copiesOf(statues, WHERE)).toThrow(new TypeError(`${WHERE}: ${message}`));
    });

    test.each([
      ['alone', (lamps: InstancedMesh) => lamps],
      ['as a mesh of a group', (lamps: InstancedMesh) => new Group().add(instanced(2), lamps)],
    ])('an InstancedMesh with a child of its own is refused: %s', (_label, make) => {
      const lamps = instanced(2);
      lamps.name = 'lamps';
      const lantern = new Mesh(box, material);
      lantern.name = 'lantern';
      lamps.add(lantern);
      expect(() => copiesOf(make(lamps), WHERE)).toThrow(
        new TypeError(
          'ImpostorField#plantFrom(): the InstancedMesh "lamps" has a child, Mesh "lantern", which would leave the scene with it — move it to another parent first',
        ),
      );
    });

    test('a mesh of a group not at its origin is refused', () => {
      const group = new Group();
      group.name = 'oaks';
      const moved = instanced(2);
      moved.position.set(1, 0, 0);
      group.add(instanced(2), moved);
      expect(() => copiesOf(group, WHERE)).toThrow(
        'ImpostorField#plantFrom(): mesh 1 of the group "oaks" is moved, turned or scaled within it — the meshes of an instanced node stand at its origin',
      );
    });

    test('a name with a quote comes out as describeValue gives it', () => {
      const mesh = instanced(1);
      mesh.name = 'the "old" oak';
      mesh.setMatrixAt(0, new Matrix4().makeTranslation(NaN, 0, 0));
      expect(() => copiesOf(mesh, WHERE)).toThrow(`copy 0 of ${describeValue(mesh.name)} has a matrix`);
      expect(describeValue(mesh.name)).not.toBe(`"${mesh.name}"`);
    });

    test('a matrix that is not finite is refused with a RangeError', () => {
      const mesh = instanced(4);
      mesh.name = 'oaks';
      mesh.setMatrixAt(3, new Matrix4().makeTranslation(NaN, 0, 0));
      expect(() => copiesOf(mesh, WHERE)).toThrow(RangeError);
      expect(() => copiesOf(mesh, WHERE)).toThrow('ImpostorField#plantFrom(): copy 3 of "oaks" has a matrix that is not finite');
    });
  });
});
