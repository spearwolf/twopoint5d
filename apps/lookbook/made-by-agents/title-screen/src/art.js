import {
  Anchor, AnimatedFrames, defineSprite, FlatPlacement, Flip, InstancePosition, PaletteSwap, QuadBase, QuadSize,
  TextureColor, TextureStore,
} from '@spearwolf/twopoint5d';

const backdrop = (imageUrl) => ({imageUrl, texture: ['nearest', 'srgb', 'repeat-s']});

export async function loadArt(renderer) {
  const store = new TextureStore(renderer);
  store.parse({
    defaultTextureClasses: ['nearest', 'srgb'],
    items: {
      fighter: {atlasUrl: 'fighter.json'},
      bot: {atlasUrl: 'bot.json'},
      botPalette: {imageUrl: 'bot-palette.png', texture: ['no-mipmaps']},
      sky: backdrop('sky.png'),
      skyline: backdrop('skyline.png'),
      streets: backdrop('streets.png'),
      tiles: {imageUrl: 'tiles.png', tileSet: {tileWidth: 64, tileHeight: 64}},
    },
  });

  const figure = async (id) => {
    const [colorMap, animations] = await store.getAsync(id, ['texture', 'frameBasedAnimations']);
    return {colorMap, animations, animsMap: animations.bakeDataTexture()};
  };

  const [fighter, bot, palette, sky, skyline, streets, [tileSet, tileMap]] = await Promise.all([
    figure('fighter'),
    figure('bot'),
    ...['botPalette', 'sky', 'skyline', 'streets'].map((id) => store.getAsync(id, 'texture')),
    store.getAsync('tiles', ['tileSet', 'texture']),
  ]);
  return {fighter, bot, palette, sky, skyline, streets, tileSet, tileMap};
}

const features = [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip];
export const FighterKind = defineSprite({base: QuadBase, features});
export const BotKind = defineSprite({base: QuadBase, features: [...features, PaletteSwap]});
