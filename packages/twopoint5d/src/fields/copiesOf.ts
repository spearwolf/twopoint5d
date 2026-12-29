import {Matrix4, Quaternion, Vector3} from 'three/webgpu';
import type {BatchedMesh, BufferGeometry, Material, Mesh, Object3D, SkinnedMesh} from 'three/webgpu';

import type {FeatureMeshesPart} from '../meshes/FeatureMeshes.js';
import {describeValue} from '../utils/describeValue.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';

// Blender writes a rotation in float degrees and a scale in float32, so an object drawn straight
// carries an up axis a hair off +Y and axis scales a hair apart; below these a copy stands straight
const TILT_DEGREES = 0.5;
const SCALE_SPREAD = 0.005;

const MIN_UP_Y = Math.cos((TILT_DEGREES * Math.PI) / 180);
const TWO_PI = 2 * Math.PI;
const IDENTITY = new Matrix4();

/** The copies of one object of a scene: the parts of one copy and the world matrix of each copy. @internal */
export interface FieldCopies {
  /** `object.name` */
  readonly name: string;
  /** the geometry and material of each mesh of a copy, in the order of the meshes; they stay the caller's */
  readonly parts: readonly FeatureMeshesPart[];
  /** the matrix each copy is drawn with, in world space, in the order of the copies */
  readonly matrices: readonly Matrix4[];
}

interface InstancedLike extends Mesh {
  readonly isInstancedMesh: true;
  readonly count: number;
  readonly instanceMatrix: {readonly array: ArrayLike<number>};
}

const isObject3D = (value: unknown): value is Object3D => (value as Object3D | undefined)?.isObject3D === true;
const isInstanced = (object: Object3D): object is InstancedLike => (object as Partial<InstancedLike>).isInstancedMesh === true;
const isUninstancedMesh = (object: Object3D): object is Mesh => (object as Partial<Mesh>).isMesh === true && !isInstanced(object);

const instanceMatrices = (mesh: InstancedLike, base: Matrix4, count: number): Matrix4[] => {
  const copies: Matrix4[] = [];
  const local = new Matrix4();
  for (let i = 0; i < count; i++) {
    local.fromArray(mesh.instanceMatrix.array, i * 16);
    copies.push(new Matrix4().multiplyMatrices(base, local));
  }
  return copies;
};

// the GLTFLoader hangs the child nodes of an instanced node into its InstancedMesh: no copy holds them, and
// they would leave the scene with it
const refuseChildrenOf = (mesh: InstancedLike, where: string): void => {
  const child = mesh.children[0];
  if (child === undefined) return;
  throw new TypeError(
    `${where}: the InstancedMesh ${describeValue(mesh.name)} has a child, ${describeThreeValue(child, 'isObject3D')} ${describeValue(child.name)}, which would leave the scene with it — move it to another parent first`,
  );
};

// a SkinnedMesh and a BatchedMesh are Meshes too, but neither draws its geometry as it stands: planted, they would
// come out wrong without a word
const refuseKindOf = (child: Object3D, i: number, name: string, where: string): void => {
  const {isSkinnedMesh, isBatchedMesh} = child as Partial<SkinnedMesh & BatchedMesh>;
  const the = `${where}: child ${i} of ${describeValue(name)} is a`;
  if (isSkinnedMesh === true) {
    throw new TypeError(
      `${the} SkinnedMesh, whose copies would all stand in its bind pose — bake its pose into a geometry first`,
    );
  }
  if (isBatchedMesh === true) {
    throw new TypeError(
      `${the} BatchedMesh, whose geometries cannot be planted as one part — make an InstancedMesh of each of them`,
    );
  }
};

/** @throws TypeError for an object in none of the three forms, for an `InstancedMesh` with children of its own and for a `SkinnedMesh` or a `BatchedMesh` among the children, Error for a group mesh not at the group's origin, RangeError for a matrix that is not finite @internal */
export function copiesOf(object: unknown, where: string): FieldCopies {
  const refuse = (): never => {
    throw new TypeError(
      `${where}: the object holds no copies — plantFrom() takes an InstancedMesh, a Group of InstancedMeshes of one count, or an Object3D whose children are Meshes of one geometry and one material, got ${describeThreeValue(object, 'isObject3D')}`,
    );
  };
  if (!isObject3D(object)) return refuse();
  object.updateWorldMatrix(true, true);

  let parts: FeatureMeshesPart[];
  let matrices: Matrix4[];
  const children = object.children;

  if (isInstanced(object)) {
    if (object.count < 1) return refuse();
    refuseChildrenOf(object, where);
    parts = [{geometry: object.geometry as BufferGeometry, material: object.material as Material}];
    matrices = instanceMatrices(object, object.matrixWorld, object.count);
  } else if (isUninstancedMesh(object) || children.length === 0) {
    return refuse();
  } else if (children.every(isInstanced)) {
    const meshes = children as InstancedLike[];
    const first = meshes[0] as InstancedLike;
    const count = first.count;
    if (count < 1 || meshes.some((mesh) => mesh.count !== count)) return refuse();
    for (const mesh of meshes) refuseChildrenOf(mesh, where);
    meshes.forEach((mesh, i) => {
      if (!mesh.matrix.equals(IDENTITY)) {
        throw new Error(
          `${where}: mesh ${i} of the group ${describeValue(object.name)} is moved, turned or scaled within it — the meshes of an instanced node stand at its origin`,
        );
      }
    });
    parts = meshes.map((mesh) => ({geometry: mesh.geometry as BufferGeometry, material: mesh.material as Material}));
    matrices = instanceMatrices(first, object.matrixWorld, count);
  } else {
    children.forEach((child, i) => refuseKindOf(child, i, object.name, where));
    if (!children.every((child) => isUninstancedMesh(child) && child.children.length === 0)) return refuse();
    const meshes = children as Mesh[];
    const {geometry, material} = meshes[0] as Mesh;
    if (meshes.some((mesh) => mesh.geometry !== geometry || mesh.material !== material)) return refuse();
    parts = [{geometry, material: material as Material}];
    matrices = meshes.map((mesh) => mesh.matrixWorld.clone());
  }

  matrices.forEach((matrix, i) => {
    if (!matrix.elements.every(Number.isFinite)) {
      throw new RangeError(`${where}: copy ${i} of ${describeValue(object.name)} has a matrix that is not finite`);
    }
  });
  return {name: object.name, parts, matrices};
}

/** One copy's matrix in the local space of a field, taken apart by the tilt rule. @internal */
export interface CopyPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** in (−π, π] */
  readonly yaw: number;
  /** the mean of the absolute axis scales */
  readonly scale: number;
  readonly tilted: boolean;
}

const position = new Vector3();
const quaternion = new Quaternion();
const axes = new Vector3();

/**
 * The place of a copy: its position, the twist of its turn about +Y as `yaw`, the mean of its
 * absolute axis scales as `scale`. It is `tilted` when the determinant is below 0 (a mirror), when
 * its up axis leans from +Y by more than {@link TILT_DEGREES}, or when its largest axis scale
 * exceeds its smallest by more than {@link SCALE_SPREAD}. A copy scaled to 0 on every axis stands straight; one squashed on one or two axes is tilted.
 * @internal
 */
export function placeOfCopy(matrix: Matrix4): CopyPlace {
  // decompose() answers a singular matrix with scale 1 and a turn of nothing, so a copy squashed
  // flat on an axis is read off the columns: tilted unless all three are 0, its yaw from the X
  // column (turned about +Y it is (cos, 0, −sin)), else from the Z column ((sin, 0, cos))
  const e = matrix.elements as unknown as number[];
  const lx = Math.hypot(e[0] as number, e[1] as number, e[2] as number);
  const ly = Math.hypot(e[4] as number, e[5] as number, e[6] as number);
  const lz = Math.hypot(e[8] as number, e[9] as number, e[10] as number);
  if (lx === 0 || ly === 0 || lz === 0) {
    const yaw = lx > 0 ? Math.atan2(-(e[2] as number), e[0] as number) : lz > 0 ? Math.atan2(e[8] as number, e[10] as number) : 0;
    return {x: e[12] as number, y: e[13] as number, z: e[14] as number, yaw, scale: (lx + ly + lz) / 3, tilted: lx + ly + lz > 0};
  }
  matrix.decompose(position, quaternion, axes);
  const {x, y, z} = position;
  const sx = Math.abs(axes.x);
  const sy = Math.abs(axes.y);
  const sz = Math.abs(axes.z);
  const largest = Math.max(sx, sy, sz);

  const {x: qx, y: qy, z: qz, w: qw} = quaternion;
  let yaw = 2 * Math.atan2(qy, qw);
  if (yaw > Math.PI) yaw -= TWO_PI;
  else if (yaw <= -Math.PI) yaw += TWO_PI;

  const tilted =
    matrix.determinant() < 0 || 1 - 2 * (qx * qx + qz * qz) < MIN_UP_Y || largest > (1 + SCALE_SPREAD) * Math.min(sx, sy, sz);
  return {x, y, z, yaw, scale: (sx + sy + sz) / 3, tilted};
}
