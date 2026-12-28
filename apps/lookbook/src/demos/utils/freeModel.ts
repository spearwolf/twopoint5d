import {Mesh, type MeshStandardMaterial, type Object3D} from 'three/webgpu';
import {disposeMaterial} from './disposeMaterial';

/** Lets go of the geometries, materials and pictures of a model. */
export function freeModel(model: Object3D): void {
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as MeshStandardMaterial[]) material.map?.dispose();
    disposeMaterial(part.material);
  });
}
