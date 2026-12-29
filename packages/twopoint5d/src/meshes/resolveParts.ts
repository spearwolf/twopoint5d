import {
  type BatchedMesh,
  BufferAttribute,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  Matrix4,
  type Mesh,
  type Object3D,
  type SkinnedMesh,
} from 'three/webgpu';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isObject} from '../utils/isObject.js';
import type {FeatureMeshesPart} from './FeatureMeshes.js';

const isMesh = (object: Object3D): object is Mesh => (object as Partial<Mesh>).isMesh === true;

/**
 * Throws a `TypeError` unless `material` is a three.js material; `refusal` opens the message —
 * `FeatureMeshes: part 1 must have`. @internal
 */
export function checkMaterial(material: unknown, refusal: string): asserts material is Material {
  if (!isObject(material) || material['isMaterial'] !== true) {
    // a list of materials is quoted by their types, as a mesh with groups holds them
    const got = Array.isArray(material)
      ? `[${material.map((entry) => describeThreeValue(entry, 'isMaterial')).join(', ')}]`
      : describeThreeValue(material, 'isMaterial');
    throw new TypeError(`${refusal} a three.js Material, got ${got}`);
  }
}

/**
 * The parts of a model as `FeatureMeshes` draws them, checked: from an `Object3D`, every visible
 * `Mesh` its `traverseVisible()` finds — the root included; an invisible object and what lies under it
 * is no part —, each with a copy of its geometry that its matrix relative to the root is baked into,
 * the winding of its triangles kept where that matrix mirrors, its quantized positions, normals and
 * tangents (`KHR_mesh_quantization`) turned into floats; a list of parts as it is. A geometry handed in is
 * never changed. @internal
 *
 * @throws a `TypeError` in the words of `where` for parts that are neither an `Object3D` nor a list,
 *   for a `SkinnedMesh`, an `InstancedMesh` or a `BatchedMesh` under the `Object3D`, for a part whose
 *   geometry is no `BufferGeometry`, for one with morph targets and for one whose material is no single
 *   three.js material; an `Error` for parts without a single mesh — naming an invisible root — and for a
 *   part without a `position` attribute
 */
export function resolveParts(parts: Object3D | readonly FeatureMeshesPart[], where: string): FeatureMeshesPart[] {
  let resolved: FeatureMeshesPart[];
  let invisibleRoot = false;
  if (Array.isArray(parts)) {
    resolved = [...parts];
  } else if (isObject(parts) && parts['isObject3D'] === true) {
    const root = parts as Object3D;
    invisibleRoot = !root.visible;
    // the world matrices as they stand now, the parents of the root included
    root.updateWorldMatrix(true, true);
    const rootInverse = new Matrix4().copy(root.matrixWorld).invert();
    const meshes: Mesh[] = [];
    root.traverseVisible((object) => {
      if (isMesh(object)) meshes.push(refuseMesh(object, meshes.length, where));
    });
    resolved = meshes.map((mesh) => ({
      geometry:
        isObject(mesh.geometry) && mesh.geometry['isBufferGeometry'] === true ? bakedCopy(mesh, rootInverse) : mesh.geometry,
      // checked below with every other part: a mesh with groups holds a list
      material: mesh.material as Material,
    }));
  } else {
    throw new TypeError(`${where}: parts is an Object3D or a list of {geometry, material}, got ${describeValue(parts)}`);
  }

  if (resolved.length === 0) {
    throw new Error(
      invisibleRoot
        ? `${where}: the root object is invisible — traverseVisible() finds no part; set its visible to true`
        : `${where}: the parts hold no Mesh`,
    );
  }
  resolved.forEach((part, i) => {
    if (!isObject(part)) throw new TypeError(`${where}: part ${i} must be {geometry, material}, got ${describeValue(part)}`);
    const {geometry, material} = part;
    if (!isObject(geometry) || geometry['isBufferGeometry'] !== true) {
      throw new TypeError(
        `${where}: part ${i} must have a BufferGeometry, got ${describeThreeValue(geometry, 'isBufferGeometry')}`,
      );
    }
    if (!(geometry as BufferGeometry).hasAttribute('position')) throw new Error(`${where}: part ${i} has no position attribute`);
    // the mesh of a part morphs nothing: every instance would stand in the base pose without a word
    if (Object.values((geometry as BufferGeometry).morphAttributes).some((targets) => targets.length > 0)) {
      throw new TypeError(
        `${where}: part ${i} has morph targets, whose instances would all stand in its base pose — bake the pose into a geometry first`,
      );
    }
    checkMaterial(material, `${where}: part ${i} must have`);
  });
  return resolved;
}

// a mesh that draws its geometry other than once and where it stands cannot be a part: drawn as one,
// it would be wrong without a word
function refuseMesh(mesh: Mesh, i: number, where: string): Mesh {
  if ((mesh as Partial<SkinnedMesh>).isSkinnedMesh === true) {
    throw new TypeError(
      `${where}: part ${i} is a SkinnedMesh, whose instances would all stand in its bind pose — bake its pose into a geometry first`,
    );
  }
  if ((mesh as Partial<InstancedMesh>).isInstancedMesh === true) {
    throw new TypeError(
      `${where}: part ${i} is an InstancedMesh, whose copies would be drawn as one — hand in its geometry and make each copy an instance`,
    );
  }
  if ((mesh as Partial<BatchedMesh>).isBatchedMesh === true) {
    throw new TypeError(`${where}: part ${i} is a BatchedMesh, whose geometries cannot be drawn as one part — hand in meshes`);
  }
  return mesh;
}

// a copy of the geometry of `mesh`, moved, turned and scaled to where the mesh stands relative to the root
function bakedCopy(mesh: Mesh, rootInverse: Matrix4): BufferGeometry {
  const matrix = new Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld);
  const copy = mesh.geometry.clone();
  toFloats(copy);
  copy.applyMatrix4(matrix);
  // three turns a mirrored mesh's front face as it draws it; baked into the vertices, the mirror would
  // turn every triangle inside out, so the copy takes their other winding
  if (matrix.determinant() < 0) flipWinding(copy);
  return copy;
}

// turns the attributes a matrix changes into floats. three writes what the matrix makes of them back into
// their array, and in one of integers, as KHR_mesh_quantization brings it, that runs over or is cut off
function toFloats(geometry: BufferGeometry): void {
  for (const name of ['position', 'normal', 'tangent']) {
    const attribute = geometry.attributes[name];
    if (attribute === undefined || attribute.array instanceof Float32Array) continue;
    const {count, itemSize} = attribute;
    const floats = new BufferAttribute(new Float32Array(count * itemSize), itemSize);
    // getComponent() decodes a normalized value and reads an interleaved one
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < itemSize; c++) floats.setComponent(i, c, attribute.getComponent(i, c));
    }
    geometry.setAttribute(name, floats);
  }
}

// swaps the second and the third corner of every triangle: in the index, or in every attribute of a
// geometry without one
function flipWinding(geometry: BufferGeometry): void {
  const {index} = geometry;
  if (index !== null) {
    for (let i = 0; i + 2 < index.count; i += 3) {
      const b = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, b);
    }
    return;
  }
  for (const attribute of Object.values(geometry.attributes)) {
    for (let i = 0; i + 2 < attribute.count; i += 3) {
      for (let c = 0; c < attribute.itemSize; c++) {
        const b = attribute.getComponent(i + 1, c);
        attribute.setComponent(i + 1, c, attribute.getComponent(i + 2, c));
        attribute.setComponent(i + 2, c, b);
      }
    }
  }
}
