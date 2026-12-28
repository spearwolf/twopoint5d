import {type TextureAtlas, TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import {type GLTF, GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {LinearFilter, SRGBColorSpace, type Texture, TextureLoader, type WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {GROUNDS} from './grounds';

const file = (name: string): string => assetsUrl(`ash-drift/${name}`);

const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['srgb', 'mipmaps', 'anisotropy'],
  items: {reeds: {atlasUrl: file('reeds.json')}, fx: {atlasUrl: file('fx.json')}},
};

export interface Picture {
  readonly atlas: TextureAtlas;
  readonly texture: Texture;
}

export interface Assets {
  readonly store: TextureStore;
  readonly bike: GLTF;
  readonly rider: GLTF;
  readonly world: GLTF;
  readonly reeds: Picture;
  readonly fx: Picture;
  readonly sky: Texture;
  /** in the order of `GROUNDS` */
  readonly grounds: readonly Texture[];
}

/** Loads the models, the painted billboards, the sky and the three grounds. */
export async function loadAssets(renderer: WebGPURenderer): Promise<Assets> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const gltf = new GLTFLoader();
    const pictures = new TextureLoader();
    const [bike, rider, world, reeds, fx, sky, ...grounds] = await Promise.all([
      gltf.loadAsync(file('bike.glb')),
      gltf.loadAsync(file('rider.glb')),
      gltf.loadAsync(file('world.glb')),
      store.getAsync('reeds', ['atlas', 'texture']),
      store.getAsync('fx', ['atlas', 'texture']),
      pictures.loadAsync(file('sky.webp')),
      ...GROUNDS.map((name) => pictures.loadAsync(file(`${name}.webp`))),
    ]);
    // read by the direction of a ray, across the seam behind the viewer: one level is enough
    sky.colorSpace = SRGBColorSpace;
    sky.generateMipmaps = false;
    sky.minFilter = LinearFilter;
    const picture = ([atlas, texture]: readonly [TextureAtlas, Texture]): Picture => ({atlas, texture});
    return {store, bike, rider, world, reeds: picture(reeds), fx: picture(fx), sky, grounds};
  } catch (error) {
    store.dispose();
    throw error;
  }
}
