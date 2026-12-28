import {type TextureAtlas, TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import {type GLTF, GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {
  type AnimationClip,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {disposeMaterial} from '../utils/disposeMaterial';
import type {CarParts} from './Car';

const file = (name: string): string => assetsUrl(`dead-mile/${name}`);

const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['srgb', 'mipmaps', 'anisotropy'],
  items: {
    dirt: {imageUrl: file('dirt.webp'), texture: ['srgb', 'mipmaps', 'anisotropy', 'repeat']},
    asphalt: {imageUrl: file('asphalt.webp'), texture: ['srgb', 'mipmaps', 'anisotropy', 'repeat']},
    scrub: {atlasUrl: file('scrub.json')},
    horizon: {atlasUrl: file('horizon.json')},
    dust: {atlasUrl: file('dust.json')},
  },
};

export interface Picture {
  atlas: TextureAtlas;
  texture: Texture;
}

export interface DeadMileAssets {
  dirt: Texture;
  asphalt: Texture;
  scrub: Picture;
  horizon: Picture;
  dust: Picture;
  /** the parts of the four files, by their names */
  car: CarParts;
  wrecks: Record<string, Object3D>;
  props: Record<string, Object3D>;
  dead: {scene: Object3D; clips: AnimationClip[]};
  dispose(): void;
}

const partsOf = ({scene}: GLTF): Record<string, Object3D> => Object.fromEntries(scene.children.map((part) => [part.name, part]));

export async function loadDeadMile(renderer: WebGPURenderer): Promise<DeadMileAssets> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const gltf = new GLTFLoader();
    const [car, wrecks, props, dead, dirt, asphalt, scrub, horizon, dust] = await Promise.all([
      gltf.loadAsync(file('car.glb')),
      gltf.loadAsync(file('wrecks.glb')),
      gltf.loadAsync(file('props.glb')),
      gltf.loadAsync(file('dead.glb')),
      store.getAsync('dirt', 'texture'),
      store.getAsync('asphalt', 'texture'),
      store.getAsync('scrub', ['atlas', 'texture']),
      store.getAsync('horizon', ['atlas', 'texture']),
      store.getAsync('dust', ['atlas', 'texture']),
    ]);
    const picture = ([atlas, texture]: readonly [TextureAtlas, Texture]): Picture => ({atlas, texture});
    return {
      dirt,
      asphalt,
      scrub: picture(scrub),
      horizon: picture(horizon),
      dust: picture(dust),
      car: partsOf(car) as CarParts,
      wrecks: partsOf(wrecks),
      props: partsOf(props),
      dead: {scene: dead.scene, clips: dead.animations},
      dispose() {
        store.dispose();
        for (const {scene} of [car, wrecks, props, dead]) freeModel(scene);
      },
    };
  } catch (error) {
    store.dispose();
    throw error;
  }
}

/** Lets go of the geometries, materials and pictures of a model. */
function freeModel(model: Object3D): void {
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as MeshStandardMaterial[]) material.map?.dispose();
    disposeMaterial(part.material);
  });
}
