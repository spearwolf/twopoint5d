import {
  type Display,
  Glitch,
  ImpostorField,
  type ImpostorFieldApiOf,
  type ImpostorFieldHandle,
  impostorLight,
} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {
  type Camera,
  InstancedMesh,
  Matrix4,
  type MeshBasicNodeMaterial,
  type Object3D,
  type Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import type {Neighbour} from './freeSpot';
import {hackerShade, litMaterial, MOON} from './hackerShade';
import {NeonWash} from './NeonWash';

/** the species of `hacker-wood.glb`, each a node of GPU instances (`## hacker-wood` in `assets-src/README.md`) */
export const SPECIES = ['maskwood', 'bulbtree', 'lampstalks', 'paleferns'] as const;
export type Species = (typeof SPECIES)[number];

/** the copies the file keeps tilted: two maskwoods, a bulbtree and two lampstalks (`## hacker-wood` in `assets-src/README.md`) */
const TILTED_COPIES = 5;

const FEATURES = [Glitch, NeonWash] as const;

/** the sheets of the trees: 12 × 12 views of 128 texels */
const BAKE = {views: 12, cellSize: 128} as const;

/** the shadow of a tree on the floor: a violet black, 60 %, darker than the floor so it reads on it and dims the grid */
const SHADOW_COLOR = [0.002, 0, 0.006, 0.6] as const;

type WoodField = ImpostorField<typeof FEATURES>;

/** a tree of the wood: the handle of an object of its field */
export type Tree = ImpostorFieldHandle<ImpostorFieldApiOf<typeof FEATURES>>;

/**
 * The wood of the page: one `ImpostorField` planted out of `hacker-wood.glb`, one `plantFrom()` per species.
 * Its impostors and its models are lit by `hackerShade`, washed in the laptop's magenta by `NeonWash`, can
 * glitch, and throw their impostor shadows towards the floor away from the moon.
 */
export class Wood {
  /**
   * Plants the four species of `gltf` into a new field in `scene`, one per frame, and answers the wood;
   * `undefined` once `display` is disposed meanwhile, nothing left behind. `lamp` is the place of the
   * laptop's screen, the middle of the neon wash, read as it stands now: the figure's turn moves the screen
   * by less than a metre, nothing a wash of 9 m shows. The nodes leave the gltf's scene; their geometries and
   * materials stay the page's.
   *
   * @throws (rejects with) an `Error` for a species the file lacks, and what `plantFrom()` refuses; the field
   *   built so far is disposed then
   */
  static async plant(
    renderer: WebGPURenderer,
    scene: Object3D,
    gltf: GLTF,
    {lamp, display}: {lamp: Vector3; display: Display},
  ): Promise<Wood | undefined> {
    const lit = litMaterial();
    const field: WoodField = new ImpostorField({
      features: FEATURES,
      spriteFeatures: [impostorLight({shade: hackerShade})],
      chunkSize: 64,
      nearLimit: 120,
      texelZoom: 1.5,
      shadow: true,
    });
    field.setUniform('impostorSun', MOON.x, MOON.y, MOON.z, 0);
    field.setUniform('shadowLight', MOON.x, MOON.y, MOON.z, 0);
    field.setUniform('groundPlane', 0, 1, 0, 0);
    field.setUniform('shadowColor', ...SHADOW_COLOR);
    const radius = (NeonWash.uniforms!['neonAt'] as readonly number[])[3]!;
    field.setUniform('neonAt', lamp.x, lamp.y, lamp.z, radius);
    scene.add(field);

    const release = () => {
      field.removeFromParent();
      field.dispose();
      lit.dispose();
    };
    let trees = 0;
    const tilted: Neighbour[] = [];
    const matrix = new Matrix4();
    try {
      for (const name of SPECIES) {
        // a nextFrame() rejects on dispose
        await display.nextFrame().catch(() => undefined);
        if (display.isDisposed) {
          release();
          return undefined;
        }
        const node = gltf.scene.getObjectByName(name);
        if (!(node instanceof InstancedMesh)) throw new Error(`hacker-wood.glb has no instanced node named ${name}`);
        node.geometry.computeBoundingBox();
        // the bands of the glitch cover the tree up to its top, on both forms
        const height = node.geometry.boundingBox!.max.y;
        trees += node.count;
        node.updateWorldMatrix(true, false);
        const feet = Array.from({length: node.count}, (_, i) => {
          const {elements} = node.getMatrixAt(i, matrix).premultiply(node.matrixWorld);
          return {x: elements[12]!, z: elements[14]!, species: name};
        });
        const handles = await field.plantFrom(renderer, node, {straighten: false, materials: lit, bake: BAKE});
        // the handles come in the order of the copies, the tilted ones left out: a copy no handle stands at is tilted
        let next = 0;
        for (const foot of feet) {
          const handle = handles[next];
          if (handle !== undefined && Math.abs(handle.x - foot.x) < 1e-3 && Math.abs(handle.z - foot.z) < 1e-3) next++;
          else tilted.push(foot);
        }
        if (display.isDisposed) {
          release();
          return undefined;
        }
        field.species(name).setUniform('glitchHeight', height);
      }
      if (tilted.length !== TILTED_COPIES) {
        throw new Error(`hacker-wood.glb: expected ${TILTED_COPIES} tilted copies, found ${tilted.length}`);
      }
    } catch (error) {
      release();
      throw error;
    }
    return new Wood(field, lit, trees, tilted);
  }

  readonly field: WoodField;
  /** every tree that stands, the tilted copies included */
  readonly trees: number;
  readonly #lit: MeshBasicNodeMaterial;
  /** the feet of the tilted copies, which stand outside the field's handles */
  readonly #tilted: readonly Neighbour[];

  private constructor(field: WoodField, lit: MeshBasicNodeMaterial, trees: number, tilted: readonly Neighbour[]) {
    this.field = field;
    this.#lit = lit;
    this.trees = trees;
    this.#tilted = tilted;
  }

  /**
   * Calls `callback` with every tree whose foot lies within `radius` of (`x`, `z`): the field's, as its
   * `forEachWithin()` finds them, and the tilted copies, which it does not know — a free spot is free of both. Each
   * comes with its foot and its species.
   */
  forEachWithin(x: number, z: number, radius: number, callback: (tree: Neighbour) => void): void {
    this.field.forEachWithin(x, z, radius, callback);
    for (const foot of this.#tilted) if (Math.hypot(foot.x - x, foot.z - z) <= radius) callback(foot);
  }

  /** how many trees are drawn as models now; reads the field, so for a report, not for every frame */
  get models(): number {
    let count = 0;
    this.field.forEachNear(() => count++);
    return count;
  }

  /** Runs the glitch's clock and picks the trees drawn as models for `camera`; before every frame, `now` in seconds. */
  update(camera: Camera, renderer: WebGPURenderer, now: number): void {
    this.field.setUniform('time', now);
    this.field.update(camera, renderer);
  }

  /** Releases the field and the lit material; the gltf's geometries and materials stay the page's. */
  dispose(): void {
    this.field.removeFromParent();
    this.field.dispose();
    this.#lit.dispose();
  }
}
