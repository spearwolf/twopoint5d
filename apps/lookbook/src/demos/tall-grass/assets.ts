import {TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import {type GLTF, GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {LinearFilter, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader, type WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';

const file = (name: string): string => assetsUrl(`tall-grass/${name}`);

export interface Assets {
  readonly store: TextureStore;
  readonly suburb: GLTF;
  readonly scavenger: GLTF;
  readonly comber: GLTF;
  readonly asphalt: Texture;
  readonly burnt: Texture;
  readonly storm: Texture;
  readonly morning: Texture;
  dispose(): void;
}

const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['srgb', 'mipmaps', 'anisotropy'],
  items: {asphalt: {imageUrl: file('asphalt.webp')}, burnt: {imageUrl: file('burnt.webp')}},
};

/** Loads the models, the two skies and the two grounds. */
export async function loadAssets(renderer: WebGPURenderer): Promise<Assets> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const gltf = new GLTFLoader();
    const pictures = new TextureLoader();
    const [suburb, scavenger, comber, asphalt, burnt, storm, morning] = await Promise.all([
      gltf.loadAsync(file('suburb.glb')),
      gltf.loadAsync(file('scavenger.glb')),
      gltf.loadAsync(file('comber.glb')),
      store.getAsync('asphalt', 'texture'),
      store.getAsync('burnt', 'texture'),
      pictures.loadAsync(file('sky-storm.webp')),
      pictures.loadAsync(file('sky-morning.webp')),
    ]);
    for (const ground of [asphalt, burnt]) ground.wrapS = ground.wrapT = RepeatWrapping;
    // read by the direction of a ray, across the seam behind the viewer: one level is enough
    for (const sky of [storm, morning]) {
      sky.colorSpace = SRGBColorSpace;
      sky.generateMipmaps = false;
      sky.minFilter = LinearFilter;
      sky.wrapS = RepeatWrapping;
    }
    const dispose = () => {
      storm.dispose();
      morning.dispose();
      store.dispose();
    };
    return {store, suburb, scavenger, comber, asphalt, burnt, storm, morning, dispose};
  } catch (error) {
    store.dispose();
    throw error;
  }
}
