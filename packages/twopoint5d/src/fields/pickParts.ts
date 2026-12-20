import {
  BufferGeometry,
  type Material,
  MeshBasicMaterial,
  type Matrix4,
  Mesh,
  Raycaster,
  type Ray,
  type Vector3,
} from 'three/webgpu';

/** @internal One part of a model as a pick tests it: its geometry and the material it is drawn with. */
export interface PickPart {
  readonly geometry: BufferGeometry;
  readonly material: Material;
}

/**
 * @internal The parts of `meshes` for {@link raycastParts}: per mesh a geometry that shares its position,
 * index and draw range — nothing is copied — and keeps bounds of its own, since the field sets the bounds
 * of the meshes themselves around the near objects; and the material the mesh draws with.
 */
export function pickPartsOf(meshes: readonly Mesh[]): PickPart[] {
  return meshes.map(({geometry, material}) => {
    const shared = new BufferGeometry();
    shared.setAttribute('position', geometry.getAttribute('position'));
    shared.setIndex(geometry.index);
    shared.drawRange.start = geometry.drawRange.start;
    shared.drawRange.count = geometry.drawRange.count;
    return {geometry: shared, material: material as Material};
  });
}

let scratch: Mesh | undefined;
// what the scratch mesh holds between calls: nothing of a field
let nothing: {geometry: BufferGeometry; material: Material} | undefined;
let raycaster: Raycaster | undefined;

/**
 * @internal The nearest hit of the world-space `ray` on `parts` drawn with `matrixWorld`, through three's
 * `Mesh#raycast()` — the side of each material counts.
 *
 * @returns the point in world space and its distance from the origin of the ray; `undefined` for none
 */
export function raycastParts(
  parts: readonly PickPart[],
  matrixWorld: Matrix4,
  ray: Ray,
): {point: Vector3; distance: number} | undefined {
  nothing ??= {geometry: new BufferGeometry(), material: new MeshBasicMaterial()};
  scratch ??= new Mesh(nothing.geometry, nothing.material);
  raycaster ??= new Raycaster();
  scratch.matrixWorld.copy(matrixWorld);
  raycaster.ray.copy(ray);
  let best: {point: Vector3; distance: number} | undefined;
  try {
    for (const {geometry, material} of parts) {
      scratch.geometry = geometry;
      scratch.material = material;
      const hits: {point: Vector3; distance: number}[] = [];
      scratch.raycast(raycaster, hits as never);
      for (const hit of hits)
        if (best === undefined || hit.distance < best.distance) best = {point: hit.point, distance: hit.distance};
    }
  } finally {
    scratch.geometry = nothing.geometry;
    scratch.material = nothing.material;
  }
  return best;
}
