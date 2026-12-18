import {type BufferGeometry, type Material, Matrix4, type Mesh, type Object3D} from 'three/webgpu';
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
 * The parts of a model as `FeatureMeshes` draws them, checked: from an `Object3D`, every `Mesh` its
 * `traverse()` finds — the root included —, each with a copy of its geometry that its matrix relative
 * to the root is baked into; a list of parts as it is. A geometry handed in is never changed. @internal
 *
 * @throws a `TypeError` in the words of `where` for parts that are neither an `Object3D` nor a list,
 *   for a part whose geometry is no `BufferGeometry` and for one whose material is no single three.js
 *   material; an `Error` for parts without a single mesh and for a part without a `position` attribute
 */
export function resolveParts(parts: Object3D | readonly FeatureMeshesPart[], where: string): FeatureMeshesPart[] {
  let resolved: FeatureMeshesPart[];
  if (Array.isArray(parts)) {
    resolved = [...parts];
  } else if (isObject(parts) && parts['isObject3D'] === true) {
    const root = parts as Object3D;
    // the world matrices as they stand now, the parents of the root included
    root.updateWorldMatrix(true, true);
    const rootInverse = new Matrix4().copy(root.matrixWorld).invert();
    const meshes: Mesh[] = [];
    root.traverse((object) => {
      if (isMesh(object)) meshes.push(object);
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

  if (resolved.length === 0) throw new Error(`${where}: the parts hold no Mesh`);
  resolved.forEach((part, i) => {
    if (!isObject(part)) throw new TypeError(`${where}: part ${i} must be {geometry, material}, got ${describeValue(part)}`);
    const {geometry, material} = part;
    if (!isObject(geometry) || geometry['isBufferGeometry'] !== true) {
      throw new TypeError(
        `${where}: part ${i} must have a BufferGeometry, got ${describeThreeValue(geometry, 'isBufferGeometry')}`,
      );
    }
    if (!(geometry as BufferGeometry).hasAttribute('position')) throw new Error(`${where}: part ${i} has no position attribute`);
    checkMaterial(material, `${where}: part ${i} must have`);
  });
  return resolved;
}

// a copy of the geometry of `mesh`, moved, turned and scaled to where the mesh stands relative to the root
function bakedCopy(mesh: Mesh, rootInverse: Matrix4): BufferGeometry {
  return mesh.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(rootInverse, mesh.matrixWorld));
}
