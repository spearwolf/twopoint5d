import {type TextureAtlas, TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import {type GLTF, GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {Texture, WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {fetchJson} from '../utils/fetchAsset';
import {type Gait, type Gaits, HOOVES} from './gait';

const file = (name: string): string => assetsUrl(`shieldmaiden-ride/${name}`);

/** The painted billboards. The three classes leave three's trilinear filter, which the meadow far off needs. */
const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['srgb', 'mipmaps', 'anisotropy'],
  items: {
    flowers: {atlasUrl: file('flowers.json')},
    clouds: {atlasUrl: file('clouds.json'), texture: ['srgb', 'linear']},
  },
};

export interface Picture {
  atlas: TextureAtlas;
  texture: Texture;
}

export interface PrairieAssets {
  store: TextureStore;
  unicorn: GLTF;
  maiden: GLTF;
  trees: GLTF;
  props: GLTF;
  gaits: Gaits;
  flowers: Picture;
  clouds: Picture;
}

/** Holds `unicorn.json` to what the ride reads of it. */
function checkGaits(value: unknown): Gaits {
  const clips = (value as {clips?: Record<string, Gait>} | null)?.clips;
  for (const name of ['walk', 'trot', 'gallop']) {
    const gait = clips?.[name];
    const sound =
      gait !== undefined && gait.duration > 0 && gait.speed > 0 && HOOVES.every((hoof) => Number.isFinite(gait.landings?.[hoof]));
    if (!sound) throw new TypeError(`unicorn.json: clips.${name} must hold a duration, a speed and the landings of four hooves`);
  }
  return clips as unknown as Gaits;
}

/** Loads the figures, the trees, the stones and the painted billboards. */
export async function loadPrairie(renderer: WebGPURenderer): Promise<PrairieAssets> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const gltf = new GLTFLoader();
    const [unicorn, maiden, trees, props, gaits, flowers, clouds] = await Promise.all([
      gltf.loadAsync(file('unicorn.glb')),
      gltf.loadAsync(file('maiden.glb')),
      gltf.loadAsync(file('trees.glb')),
      gltf.loadAsync(file('props.glb')),
      fetchJson('shieldmaiden-ride', file('unicorn.json'), checkGaits),
      store.getAsync('flowers', ['atlas', 'texture']),
      store.getAsync('clouds', ['atlas', 'texture']),
    ]);
    const picture = ([atlas, texture]: readonly [TextureAtlas, Texture]): Picture => ({atlas, texture});
    return {store, unicorn, maiden, trees, props, gaits, flowers: picture(flowers), clouds: picture(clouds)};
  } catch (error) {
    store.dispose();
    throw error;
  }
}
