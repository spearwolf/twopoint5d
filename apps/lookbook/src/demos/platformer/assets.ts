import {
  type FrameBasedAnimationInfo,
  type FrameBasedAnimations,
  type TextureAtlas,
  TextureStore,
  type TextureStoreData,
  type TileSet,
} from '@spearwolf/twopoint5d';
import type {DataTexture, Texture, WebGPURenderer} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';

/**
 * The catalog of the demo. Every pixel-art image is read with `nearest` filtering — `PaletteSwap`
 * compares exact colours, and says so on the console when the colour map is filtered otherwise —
 * and in sRGB, the palette alike, so both sides of the comparison lie in one colour space.
 *
 * The two Aseprite sheets are plain atlas items: the store reads `meta.app` of their json and picks
 * its built-in `aseprite` adapter, and the frame tags `idle`, `run`, `kick` … arrive as the
 * `frameBasedAnimations` of the item. The one-shots — `punch`, `kick`, `flying-kick`, `hit`,
 * `attack`, `die` — carry Aseprite's "Repeat" of 1, which the adapter reads as a `'once'` that holds its last frame.
 */
const CATALOG: TextureStoreData = {
  defaultTextureClasses: ['nearest', 'srgb'],
  items: {
    fighter: {atlasUrl: 'fighter.json'},
    bot: {atlasUrl: 'bot.json'},
    botPalette: {imageUrl: 'bot-palette.png'},
    tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 64, tileHeight: 64}},
    bursts: {atlasUrl: 'bursts.json'},
    sky: {imageUrl: 'sky.png'},
    skyline: {imageUrl: 'skyline.png'},
    streets: {imageUrl: 'streets.png'},
  },
};

/** One Aseprite sheet out of the store: its frames, its image, and its tags as animations. */
export interface Sheet {
  atlas: TextureAtlas;
  colorMap: Texture;
  animations: FrameBasedAnimations;
  /** The data texture `AnimatedFrames` reads the frames out of, baked from `animations`. */
  animsMap: DataTexture;
  /** The animation of a tag, looked up once: id, playback, per-frame durations, frames, `cycleDuration`. */
  anim(name: string): FrameBasedAnimationInfo;
}

/** The image of a parallax layer, and its size in pixels of the art. */
export interface LayerImage {
  texture: Texture;
  width: number;
  height: number;
}

export interface PlatformerAssets {
  store: TextureStore;
  fighter: Sheet;
  bot: Sheet;
  botPalette: Texture;
  tiles: {tileSet: TileSet<unknown>; colorMap: Texture};
  bursts: {atlas: TextureAtlas; colorMap: Texture};
  layers: {sky: LayerImage; skyline: LayerImage; streets: LayerImage};
  /** Releases the store, which disposes the textures it built, and the baked animsMaps. */
  dispose(): void;
}

const SHEET_PARTS = ['atlas', 'texture', 'frameBasedAnimations'] as const;

/**
 * A sheet out of the parts the store lent; it bakes the animsMap, which the caller frees. Called
 * once every load is through, so that a load that fails leaves no baked texture behind.
 */
function toSheet([atlas, colorMap, animations]: [TextureAtlas, Texture, FrameBasedAnimations]): Sheet {
  const infos = new Map<string, FrameBasedAnimationInfo>();
  return {
    atlas,
    colorMap,
    animations,
    animsMap: animations.bakeDataTexture(),
    anim(name) {
      let info = infos.get(name);
      if (info === undefined) {
        info = animations.animation(name);
        infos.set(name, info);
      }
      return info;
    },
  };
}

async function loadLayer(store: TextureStore, id: string): Promise<LayerImage> {
  const [texture, {width, height}] = await store.getAsync(id, ['texture', 'imageCoords']);
  return {texture, width, height};
}

export async function loadPlatformerAssets(renderer: WebGPURenderer): Promise<PlatformerAssets> {
  const store = new TextureStore(renderer);

  try {
    store.parse(CATALOG, {baseUrl: new URL(assetsUrl('platformer/'), location.href)});

    const [fighterParts, botParts, [botPalette], [tileSet, tilesMap], [burstAtlas, burstMap], sky, skyline, streets] =
      await Promise.all([
        store.getAsync('fighter', SHEET_PARTS),
        store.getAsync('bot', SHEET_PARTS),
        store.getAsync('botPalette', ['texture']),
        store.getAsync('tiles', ['tileSet', 'texture']),
        store.getAsync('bursts', ['atlas', 'texture']),
        loadLayer(store, 'sky'),
        loadLayer(store, 'skyline'),
        loadLayer(store, 'streets'),
      ]);
    const fighter = toSheet(fighterParts);
    const bot = toSheet(botParts);

    return {
      store,
      fighter,
      bot,
      botPalette,
      tiles: {tileSet, colorMap: tilesMap},
      bursts: {atlas: burstAtlas, colorMap: burstMap},
      layers: {sky, skyline, streets},
      dispose() {
        fighter.animsMap.dispose();
        bot.animsMap.dispose();
        store.dispose();
      },
    };
  } catch (error) {
    store.dispose();
    throw error;
  }
}
