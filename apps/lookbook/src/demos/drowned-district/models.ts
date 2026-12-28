import {faceDirection, float, mix, normalWorld, positionWorld, texture, uniform, uv, vec3, vec4} from 'three/tsl';
import {
  type BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  type Texture,
} from 'three/webgpu';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import type {CityLight} from './CityLight';
import type {N, TimeSweep} from './TimeSweep';

export interface Painted {
  readonly geometry: BufferGeometry;
  readonly map: Texture;
}

/** The one mesh a model of the demo is made of. Its own material goes: the light of the district paints it. */
export function readModel(gltf: GLTF, name: string): Painted {
  let found: Mesh | undefined;
  gltf.scene.traverse((object) => {
    if (object instanceof Mesh) found = object as Mesh;
  });
  const source = found?.material as MeshStandardMaterial | undefined;
  const map = source?.map;
  if (found === undefined || map == null) throw new Error(`${name}: the model must hold a mesh with a picture`);
  source!.dispose();
  return {geometry: found.geometry as BufferGeometry, map};
}

/** The material of a model that moves about: the neon around it is told by the page, which knows where it is. */
export class ModelMaterial {
  readonly material = new MeshBasicNodeMaterial({side: DoubleSide});
  /** The neon that falls on the model from around, as the sum of the signs near it. */
  readonly neon = uniform(new Color(0, 0, 0));

  /** @param glow how much of its colour a pixel gives as light of its own, from its paint and the weights of the ages */
  constructor(map: Texture, sweep: TimeSweep, light: CityLight, glow?: (paint: N, ages: N) => N, wet = false) {
    const ages: N = sweep.weights(positionWorld).toVar();
    const paint: N = (texture(map, uv()) as N).rgb.toVar();
    const normal: N = (normalWorld as N).mul(faceDirection);
    // the neon comes from the walls on both sides, and from above rather than from below
    const around = (this.neon as N).mul(mix(0.45, 1.25, normal.x.abs().max(normal.y)));
    this.material.colorNode = vec4(light.shade({albedo: paint, normal, neon: around, ages, wet}), 1);
    const own = glow?.(paint, ages) ?? vec3(0);
    (this.material as {emissiveNode?: N}).emissiveNode = own.mul(float(1)).add(light.seam());
  }
}
