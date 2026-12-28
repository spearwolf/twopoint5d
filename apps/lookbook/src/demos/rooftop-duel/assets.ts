import {type FrameBasedAnimations, type TextureAtlas, TextureStore, type TextureStoreData} from '@spearwolf/twopoint5d';
import type {DataTexture, Texture, WebGPURenderer} from 'three/webgpu';
import assetsUrl from '../utils/assetsUrl';
import type {DemoParts} from '../utils/demoParts';

const file = (name: string): string => assetsUrl(`rooftop-duel/${name}`);

/** A surface that runs on and on. */
const surface = (name: string): TextureStoreData['items'][string] => ({
  imageUrl: file(`${name}.webp`),
  texture: ['repeat', 'linear', 'mipmaps', 'anisotropy-4', 'srgb'],
});
/** A picture shown once. */
const picture = (name: string): TextureStoreData['items'][string] => ({
  imageUrl: file(`${name}.webp`),
  texture: ['linear', 'mipmaps', 'srgb'],
});

const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['linear', 'mipmaps', 'srgb'],
  items: {
    kite: {atlasUrl: file('kite.json')},
    anvil: {atlasUrl: file('anvil.json')},
    props: {atlasUrl: file('props.json')},
    soft: {atlasUrl: file('soft.json')},
    fx: {atlasUrl: file('fx.json')},
    bolts: {atlasUrl: file('bolts.json')},
    floor: surface('floor'),
    facade: surface('facade'),
    parapet: surface('parapet'),
    gust: surface('gust'),
    scarf: picture('scarf'),
    coat: picture('coat'),
    flap: picture('flap'),
    banner: picture('banner'),
    sky: picture('sky'),
    skylineFar: picture('skyline-far'),
    skylineNear: picture('skyline-near'),
  },
};

export interface Atlas {
  frames: TextureAtlas<unknown>;
  texture: Texture;
}

export interface FighterSheet {
  texture: Texture;
  animations: FrameBasedAnimations;
  animsMap: DataTexture;
}

type AtlasName = 'props' | 'soft' | 'fx' | 'bolts';
type PictureName =
  'floor' | 'facade' | 'parapet' | 'gust' | 'scarf' | 'coat' | 'flap' | 'banner' | 'sky' | 'skylineFar' | 'skylineNear';

export type DuelAssets = Record<AtlasName, Atlas> & Record<PictureName, Texture> & Record<'kite' | 'anvil', FighterSheet>;

/** Loads everything the page draws. The store and what is baked from it go into `parts`. */
export async function loadDuel(renderer: WebGPURenderer, parts: DemoParts): Promise<DuelAssets> {
  const store = parts.keep(new TextureStore(renderer));
  store.parse(CATALOG);
  const atlas = async (name: AtlasName): Promise<Atlas> => {
    const [frames, texture] = await store.getAsync(name, ['atlas', 'texture']);
    return {frames, texture};
  };
  const image = (name: PictureName): Promise<Texture> => store.getAsync(name, 'texture');
  const sheet = async (name: 'kite' | 'anvil'): Promise<FighterSheet> => {
    const [texture, animations] = await store.getAsync(name, ['texture', 'frameBasedAnimations']);
    return {texture, animations, animsMap: parts.keep(animations.bakeDataTexture({renderer}))};
  };
  const [kite, anvil, props, soft, fx, bolts] = await Promise.all([
    sheet('kite'),
    sheet('anvil'),
    atlas('props'),
    atlas('soft'),
    atlas('fx'),
    atlas('bolts'),
  ]);
  const [floor, facade, parapet, gust, scarf, coat, flap, banner, sky, skylineFar, skylineNear] = await Promise.all([
    image('floor'),
    image('facade'),
    image('parapet'),
    image('gust'),
    image('scarf'),
    image('coat'),
    image('flap'),
    image('banner'),
    image('sky'),
    image('skylineFar'),
    image('skylineNear'),
  ]);
  return {
    kite,
    anvil,
    props,
    soft,
    fx,
    bolts,
    floor,
    facade,
    parapet,
    gust,
    scarf,
    coat,
    flap,
    banner,
    sky,
    skylineFar,
    skylineNear,
  };
}
