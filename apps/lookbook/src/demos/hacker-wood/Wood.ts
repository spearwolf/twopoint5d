import {
  ColorOrder,
  type Display,
  defineFeature,
  Glitch,
  GroundShadowMap,
  ImpostorField,
  type ImpostorFieldApiOf,
  type ImpostorFieldHandle,
} from '@spearwolf/twopoint5d';
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {mul, normalMap, normalWorld, positionLocal, positionWorld, texture, vec2, vec4, vertexColor} from 'three/tsl';
import {
  type Camera,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  type MeshStandardMaterial,
  type Node,
  type Object3D,
  type WebGPURenderer,
} from 'three/webgpu';
import {WOOD_RADIUS} from './cameraPath';
import type {Neighbour} from './freeSpot';
import {MOON, type NightLight} from './nightLight';

/** the species of `hacker-wood.glb`, each a node of GPU instances (`## hacker-wood` in `assets-src/README.md`) */
export const SPECIES = ['mawtree', 'clawtree', 'hollowtree', 'skullstalks'] as const;
export type Species = (typeof SPECIES)[number];

/** the copies the file keeps tilted: two mawtrees, a hollowtree and two skullstalks (`## hacker-wood` in `assets-src/README.md`) */
const TILTED_COPIES = 5;

const FEATURES = [Glitch] as const;

/** the sheets of the trees: 12 × 12 views of 128 texels */
const BAKE = {views: 12, cellSize: 128} as const;

/** the most trees drawn as models at a time, and how many device pixels a texel of a sheet may cover before one is */
const NEAR_LIMIT = 260;
const TEXEL_ZOOM = 1.2;

/** the reach of a trunk around its foot, in metres: what stands in the way of the screens' light along the ground */
const TRUNK: Readonly<Record<Species, number>> = {mawtree: 1.3, clawtree: 0.3, hollowtree: 0.6, skullstalks: 0.28};
/** the light of the screens throws the shadow of a trunk no farther from the middle than this, in metres */
const TRUNK_REACH = 24;

/**
 * The light of the night on an impostor, by the normals of its sheet; the models take the same light from their
 * materials. Every sprite of the field stands at the world's own axes, so its local space is the world's.
 */
const nightFeature = (night: NightLight) =>
  defineFeature({
    name: 'nightLight',
    color: {
      order: ColorOrder.Light,
      transform: (color, {frame}) => {
        const normal = frame.impostor?.normal;
        if (normal === undefined) return color;
        const point = positionLocal as unknown as Node<'vec3'>;
        return vec4(night.shade(color.rgb as unknown as Node<'vec3'>, normal, point), color.a) as unknown as Node<'vec4'>;
      },
    },
  });

/**
 * The painted material of a model under the light of the night. `vertexColors` stays off, the colour node reads the
 * vertex colour itself — on, three would multiply it in once more.
 */
function litMaterial(source: MeshStandardMaterial, night: NightLight): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  const albedo = mul(texture(source.map!).rgb, vertexColor().rgb) as unknown as Node<'vec3'>;
  material.normalNode = normalMap(texture(source.normalMap!), vec2(source.normalScale.x, source.normalScale.y));
  const lit = night.shade(albedo, normalWorld as unknown as Node<'vec3'>, positionWorld as unknown as Node<'vec3'>);
  material.colorNode = vec4(lit, 1);
  return material;
}

type WoodField = ImpostorField<typeof FEATURES>;

/** a tree of the wood: the handle of an object of its field */
export type Tree = ImpostorFieldHandle<ImpostorFieldApiOf<typeof FEATURES>>;

/**
 * The wood of the page: one `ImpostorField` planted out of `hacker-wood.glb`, one `plantFrom()` per species. Its
 * impostors and its models are lit by one {@link NightLight}, can glitch, and throw their shadows into a
 * `GroundShadowMap` the floor and the thicket read.
 */
export class Wood {
  /**
   * Plants the four species of `gltf` into a new field in `scene`, one per frame, and answers the wood; `undefined`
   * once `display` is disposed meanwhile, nothing left behind. The nodes leave the gltf's scene; their geometries,
   * materials and textures stay the page's.
   *
   * @throws (rejects with) an `Error` for a species the file lacks, and what `plantFrom()` refuses; the field
   *   built so far is disposed then
   */
  static async plant(
    renderer: WebGPURenderer,
    scene: Object3D,
    gltf: GLTF,
    {night, display}: {night: NightLight; display: Display},
  ): Promise<Wood | undefined> {
    // the parts of every species share two materials, the bark and the bone
    const lit = new Map<string, MeshBasicNodeMaterial>();
    const field: WoodField = new ImpostorField({
      features: FEATURES,
      spriteFeatures: [nightFeature(night)],
      chunkSize: 48,
      nearLimit: NEAR_LIMIT,
      texelZoom: TEXEL_ZOOM,
    });
    scene.add(field);

    const release = () => {
      field.removeFromParent();
      field.dispose();
      for (const material of lit.values()) material.dispose();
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
        // one InstancedMesh, or, of bark and bone, a group of two
        const object = gltf.scene.getObjectByName(name);
        const parts = (object instanceof InstancedMesh ? [object] : (object?.children ?? [])).filter(
          (part): part is InstancedMesh => part instanceof InstancedMesh,
        );
        const node = parts[0];
        if (object === undefined || node === undefined) throw new Error(`hacker-wood.glb has no instanced node named ${name}`);
        // the bands of the glitch cover the tree up to its top, on both forms
        let height = 0;
        const materials = parts.map((part) => {
          part.geometry.computeBoundingBox();
          height = Math.max(height, part.geometry.boundingBox!.max.y);
          const source = part.material as MeshStandardMaterial;
          let material = lit.get(source.name);
          if (material === undefined) {
            material = litMaterial(source, night);
            lit.set(source.name, material);
          }
          return material;
        });
        trees += node.count;
        node.updateWorldMatrix(true, false);
        const feet = Array.from({length: node.count}, (_, i) => {
          const {elements} = node.getMatrixAt(i, matrix).premultiply(node.matrixWorld);
          return {x: elements[12]!, z: elements[14]!, species: name};
        });
        const handles = await field.plantFrom(renderer, object, {straighten: false, materials, bake: BAKE});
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
  /** the shadows the moon throws of the trees, for the floor and what grows on it; the tilted copies throw none */
  readonly shadows = new GroundShadowMap({mapSize: 2048, nearHalf: 16, middleHalf: 44, farHalf: 110});
  /** every tree that stands, the tilted copies included */
  readonly trees: number;
  readonly #lit: ReadonlyMap<string, MeshBasicNodeMaterial>;
  /** the feet of the tilted copies, which stand outside the field's handles */
  readonly #tilted: readonly Neighbour[];

  private constructor(
    field: WoodField,
    lit: ReadonlyMap<string, MeshBasicNodeMaterial>,
    trees: number,
    tilted: readonly Neighbour[],
  ) {
    this.field = field;
    this.#lit = lit;
    this.trees = trees;
    this.#tilted = tilted;
    this.shadows.setSun(MOON);
    this.shadows.add(field);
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

  /** the foot of every tree, and its species */
  get feet(): Neighbour[] {
    const feet: Neighbour[] = [];
    this.forEachWithin(0, 0, WOOD_RADIUS, ({x, z, species}) => feet.push({x, z, species}));
    return feet;
  }

  /** The `count` trees that stand nearest to the middle, nearest first: the trunks the screens' light meets first. */
  trunks(count: number): {x: number; z: number; radius: number}[] {
    const found: {x: number; z: number; radius: number}[] = [];
    this.forEachWithin(0, 0, TRUNK_REACH, ({x, z, species}) => found.push({x, z, radius: TRUNK[species as Species]}));
    return found.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, count);
  }

  /** how many trees are drawn as models now; reads the field, so for a report, not for every frame */
  get models(): number {
    let count = 0;
    this.field.forEachNear(() => count++);
    return count;
  }

  /** Runs the glitch's clock, picks the trees drawn as models for `camera` and draws the shadows that changed; before every frame, `now` in seconds. */
  update(camera: Camera, renderer: WebGPURenderer, now: number): void {
    this.field.setUniform('time', now);
    this.field.update(camera, renderer);
    this.shadows.update(camera, renderer);
  }

  /** Releases the shadows, the field and the lit materials; the gltf's geometries, materials and textures stay the page's. */
  dispose(): void {
    this.shadows.dispose();
    this.field.removeFromParent();
    this.field.dispose();
    for (const material of this.#lit.values()) material.dispose();
  }
}
