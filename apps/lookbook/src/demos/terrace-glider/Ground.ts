import {type PlantingBudget, Terrain, TerrainMesh} from '@spearwolf/twopoint5d';
import {float, positionWorld, vec4} from 'three/tsl';
import {
  type Camera,
  type Intersection,
  MeshBasicNodeMaterial,
  type Raycaster,
  type Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import type {Daylight, N} from './daylight';
import type {Land} from './lands';
import {ridgesOf} from './ridges';

/** What the brush of a land is handed: the place, and what the `Terrain` knows of it. */
export interface Spot {
  position: N;
  normal: N;
  /** the layer `face` of the land */
  face: N;
  /** the same layer at another place, `xz` */
  faceAt(xz: N): N;
}

/** The colour of the ground before any light. */
export type Brush = (spot: Spot) => N;

/**
 * The ground: a function goes into a `Terrain`, a `TerrainMesh` draws it. Three levels carry it from a sample every
 * two thirds of a metre at the wingtip to the haze four kilometres out, and a layer brings along what the paint asks for: three
 * values of the land and the shadow of the ridges.
 */
export class Ground {
  readonly terrain: Terrain;
  readonly #material = new MeshBasicNodeMaterial({fog: false});
  #mesh: TerrainMesh | undefined;

  constructor(land: Land, budget: PlantingBudget) {
    const ridgeAt = ridgesOf(land);
    this.terrain = new Terrain({
      heightAt: land.heightAt,
      budget,
      levels: [
        {tileSize: 64, view: 576, texels: 96},
        {tileSize: 256, view: 2816, texels: 128},
        {tileSize: 1024, view: 9216, texels: 128},
      ],
      layers: {
        face: {
          texels: 128,
          fill: (x, z, height, out) => {
            land.face(x, z, height, out);
            out[3] = ridgeAt(x, z);
          },
        },
      },
    });
  }

  /** The mesh, once it is known how the land is painted and what throws a shadow on it. */
  dress(brush: Brush, day: Daylight, shadeAt: (position: N) => N): TerrainMesh {
    const position: N = positionWorld;
    const normal: N = this.terrain.normalNode(position.xz);
    const faceAt = (xz: N): N => this.terrain.layerNode('face', xz);
    const albedo = brush({position, normal, face: faceAt(position.xz), faceAt});
    const sunlit = this.sunAt(position).mul(float(1).sub(shadeAt(position)));
    this.#material.colorNode = vec4(day.paint(albedo, normal, position, sunlit), 1);
    this.#mesh = new TerrainMesh(this.terrain, this.#material, {fineWithin: 480});
    return this.#mesh;
  }

  /** The place a ray meets the ground first. */
  hit(raycaster: Raycaster): Vector3 | undefined {
    const hits: Intersection[] = [];
    this.#mesh?.raycast(raycaster, hits);
    return hits[0]?.point;
  }

  /** How much sun the ridges let through to a place, for everything that stands on this ground. */
  sunAt = (position: N): N => (this.terrain.layerNode('face', position.xz) as N).a.smoothstep(0.53, 0.47);

  /** The new land around a place; `budget.update()` comes next. */
  follow(x: number, z: number): void {
    this.terrain.follow(x, z);
  }

  /** What was worked out becomes the ground, for the picture and for `height()` at once. */
  update(renderer: WebGPURenderer): void {
    this.terrain.update(renderer);
  }

  /** Picks the detail of the tiles for the camera, once it has moved. */
  look(camera: Camera): void {
    this.#mesh?.update(camera);
  }

  dispose(): void {
    this.#mesh?.dispose();
    this.terrain.dispose();
    this.#material.dispose();
  }
}
