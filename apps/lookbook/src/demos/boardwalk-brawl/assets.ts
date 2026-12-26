import {type TextureStoreData, TextureStore} from '@spearwolf/twopoint5d';
import type {WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import type {DemoParts} from '../utils/demoParts';
import {fetchJson} from '../utils/fetchAsset';
import type {BrawlAssets} from './Brawl';
import {checkPier, PierLevel} from './PierLevel';

const file = (name: string): string => assetsUrl(`boardwalk-brawl/${name}`);

/** The strips of the backdrop: two tiles side by side, the second one the mirror of the first. */
const strip = (name: string, tileWidth: number, tileHeight: number) => ({
  imageUrl: file(`${name}.webp`),
  tileSet: {tileWidth, tileHeight},
});

const CATALOG: TextureStoreData = {
  // photographs, not pixel art: smooth, and without mipmaps the frames of an atlas keep to themselves
  defaultTextureClasses: ['linear', 'no-mipmaps', 'srgb'],
  items: {
    boxer: {atlasUrl: file('boxer.json')},
    officer: {atlasUrl: file('officer.json')},
    props: {atlasUrl: file('props.json')},
    fair: {atlasUrl: file('fair.json')},
    particles: {atlasUrl: file('particles.json')},
    pier: {imageUrl: file('pier.webp'), tileSet: {tileWidth: 64, tileHeight: 64, padding: 2}},
    sky: strip('sky', 1536, 864),
    coast: strip('coast', 1536, 640),
    coaster: strip('coaster', 1024, 350),
    waves: strip('waves', 1024, 384),
  },
};

/** Loads the pier and everything on it; what it builds goes into `parts`. */
export async function loadBrawl(
  renderer: WebGPURenderer,
): Promise<{store: TextureStore; level: PierLevel; assets: Omit<BrawlAssets, 'boxer' | 'officer'>}> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const [data, sky, coast, coaster, waves, pier, props, fair, particles] = await Promise.all([
      fetchJson('boardwalk-brawl', file('pier.json'), checkPier),
      store.getAsync('sky', ['tileSet', 'texture']),
      store.getAsync('coast', ['tileSet', 'texture']),
      store.getAsync('coaster', ['tileSet', 'texture']),
      store.getAsync('waves', ['tileSet', 'texture']),
      store.getAsync('pier', ['tileSet', 'texture']),
      store.getAsync('props', ['atlas', 'texture']),
      store.getAsync('fair', ['atlas', 'texture']),
      store.getAsync('particles', ['atlas', 'texture']),
      // the sheets of the figures are waited for here as well, and read by loadSheet()
      store.getAsync('boxer', 'texture'),
      store.getAsync('officer', 'texture'),
    ]);
    const picture = <T, U>([frames, texture]: readonly [T, U]) => ({frames, texture});
    return {
      store,
      level: new PierLevel(data),
      assets: {
        sky: picture(sky),
        coast: picture(coast),
        coaster: picture(coaster),
        waves: picture(waves),
        pier: picture(pier),
        props: picture(props),
        fair: picture(fair),
        particles: picture(particles),
      },
    };
  } catch (error) {
    store.dispose();
    throw error;
  }
}

/**
 * The sheet of a figure: the tags of its Aseprite json have become animations on the way through the
 * store, and are baked into the texture the GPU picks the frames by.
 */
export async function loadSheet(store: TextureStore, id: 'boxer' | 'officer', renderer: WebGPURenderer, parts: DemoParts) {
  const [texture, animations] = await store.getAsync(id, ['texture', 'frameBasedAnimations']);
  return {texture, animations, animsMap: parts.keep(animations.bakeDataTexture({renderer}))};
}
