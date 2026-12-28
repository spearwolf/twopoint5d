import {type TextureAtlas, TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {Texture, WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import {type Painted, readModel} from './models';

const AGES = ['neon', 'dead', 'solar'] as const;
const painting = (name: string): string => assetsUrl(`drowned-district/${name}.webp`);
const model = (name: string): string => assetsUrl(`drowned-district/${name}.glb`);

/** Pictures for meshes: the right way up, with mipmaps, and sharp at a flat glance. */
const PAINTED = ['srgb', 'flipy', 'linear', 'mipmaps', 'anisotropy'] as const;

const CATALOG: TextureStoreData = {
  defaultTextureClasses: [...PAINTED],
  items: {
    ...Object.fromEntries(
      AGES.flatMap((age) => [
        [`walls-${age}`, {imageUrl: painting(`walls-${age}`)}],
        [`sky-${age}`, {imageUrl: painting(`sky-${age}`), texture: ['srgb', 'flipy', 'linear', 'repeat-s']}],
      ]),
    ),
    ...Object.fromEntries(
      ['signs', 'diver', 'oarfish', 'plants', 'sail', 'barrel'].map((name) => [name, {imageUrl: painting(name)}]),
    ),
    ...Object.fromEntries(['bed', 'sand'].map((name) => [name, {imageUrl: painting(name), texture: [...PAINTED, 'repeat']}])),
    // the splashes keep the way of the atlas, their first row at the top
    splash: {atlasUrl: assetsUrl('drowned-district/splash.json'), texture: ['srgb', 'linear', 'mipmaps', 'no-flipy']},
    // the drops and flakes of the demo "particles"
    particles: {atlasUrl: assetsUrl('particles/particles.json'), texture: ['srgb', 'linear', 'no-flipy']},
  },
};

const MODELS = ['skiff', 'pilot', 'car', 'airship'] as const;

export interface DistrictArt {
  /** The painted sheets of the walls, and the skylines, one for each age. */
  readonly walls: readonly Texture[];
  readonly skies: readonly Texture[];
  readonly pictures: Readonly<Record<'signs' | 'diver' | 'oarfish' | 'plants' | 'sail' | 'barrel' | 'bed' | 'sand', Texture>>;
  readonly particles: {readonly atlas: TextureAtlas; readonly texture: Texture};
  readonly splash: {readonly atlas: TextureAtlas; readonly texture: Texture};
  readonly models: Readonly<Record<(typeof MODELS)[number], Painted>>;
  dispose(): void;
}

/** Loads everything the district is painted with. */
export async function loadArt(renderer: WebGPURenderer): Promise<DistrictArt> {
  const store = new TextureStore(renderer);
  try {
    store.parse(CATALOG);
    const picture = (name: string) => store.getAsync(name, 'texture');
    const names = ['signs', 'diver', 'oarfish', 'plants', 'sail', 'barrel', 'bed', 'sand'] as const;
    const loader = new GLTFLoader();
    const [walls, skies, pictures, [atlas, texture], [splashAtlas, splashes], models] = await Promise.all([
      Promise.all(AGES.map((age) => picture(`walls-${age}`))),
      Promise.all(AGES.map((age) => picture(`sky-${age}`))),
      Promise.all(names.map(async (name) => [name, await picture(name)] as const)),
      store.getAsync('particles', ['atlas', 'texture']),
      store.getAsync('splash', ['atlas', 'texture']),
      Promise.all(MODELS.map(async (name) => [name, readModel(await loader.loadAsync(model(name)), name)] as const)),
    ]);
    return {
      walls,
      skies,
      pictures: Object.fromEntries(pictures) as DistrictArt['pictures'],
      particles: {atlas, texture},
      splash: {atlas: splashAtlas, texture: splashes},
      models: Object.fromEntries(models) as DistrictArt['models'],
      dispose() {
        store.dispose();
        for (const [, {geometry, map}] of models) {
          geometry.dispose();
          map.dispose();
        }
      },
    };
  } catch (error) {
    store.dispose();
    throw error;
  }
}
