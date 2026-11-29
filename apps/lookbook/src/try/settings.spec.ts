import type {AsepriteJsonData, TexturePackerJsonData} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';
import type {DroppedImage, TryInput} from './classifyDrop.js';
import type {GridGuess} from './guessGrid.js';
import {defaultSettings, viewsFor} from './settings.js';

const img = (name: string, width = 64, height = 64): DroppedImage => ({name, width, height});
const asepriteJson = {frames: {}, meta: {}} as unknown as AsepriteJsonData;
const atlasJson = {frames: {}, meta: {}} as unknown as TexturePackerJsonData;

const image: TryInput = {kind: 'image', image: img('sheet.png', 322, 66)};
const aseprite = (tags: string[]): TryInput => ({
  kind: 'aseprite',
  image: img('fighter.png'),
  jsonName: 'fighter.json',
  json: asepriteJson,
  tags,
});
const texturepacker = (sequences: string[], frames: string[]): TryInput => ({
  kind: 'texturepacker',
  image: img('atlas.png'),
  jsonName: 'atlas.json',
  json: atlasJson,
  sequences,
  frames,
});
const layers: TryInput = {
  kind: 'aseprite-layers',
  image: img('scene.png'),
  jsonName: 'scene.json',
  json: asepriteJson,
  layers: ['sky', 'ground'],
};
const files: TryInput = {kind: 'layer-files', images: [img('wall@240.png'), img('coral.png')]};

const common = {pixelZoom: 2, speed: 1, placement: 'one', paletteRow: 0, sway: 48, scroll: 32};

describe('viewsFor', () => {
  it('shows an image as a sprite, a billboard or a tile grid', () => {
    expect(viewsFor(image)).toEqual(['sprite', 'billboard', 'tile-grid']);
  });

  it('shows an atlas as a sprite or a billboard', () => {
    expect(viewsFor(aseprite(['idle']))).toEqual(['sprite', 'billboard']);
    expect(viewsFor(texturepacker(['ship'], ['ship-00', 'ship-01']))).toEqual(['sprite', 'billboard']);
  });

  it('shows layered art as parallax', () => {
    expect(viewsFor(layers)).toEqual(['parallax']);
    expect(viewsFor(files)).toEqual(['parallax']);
  });
});

describe('defaultSettings', () => {
  it('takes the grid of a guess for an image', () => {
    const guess: GridGuess = {tileWidth: 64, tileHeight: 64, margin: 1, spacing: 0, source: 'strip'};
    const settings = defaultSettings(image, guess);
    expect(settings).toEqual({...common, view: 'sprite', grid: {tileWidth: 64, tileHeight: 64, margin: 1, spacing: 0}});
    expect(settings).not.toHaveProperty('grid.source');
  });

  it('cuts an image into the grid of a guess by its name, its gutters or a strip', () => {
    for (const source of ['file-name', 'gutters', 'strip'] as const) {
      const guess: GridGuess = {tileWidth: 32, tileHeight: 32, margin: 0, spacing: 2, source};
      expect(defaultSettings(image, guess).grid).toEqual({tileWidth: 32, tileHeight: 32, margin: 0, spacing: 2});
    }
  });

  it('shows an image as a whole when the guess is only a common size its sides divide', () => {
    const opaque: TryInput = {kind: 'image', image: img('photo.png', 512, 512)};
    const guess: GridGuess = {tileWidth: 128, tileHeight: 128, margin: 0, spacing: 0, source: 'common-size'};
    expect(defaultSettings(opaque, guess)).toEqual({...common, view: 'sprite'});
  });

  it('shows an image as a whole when the guess is the whole image, or there is none', () => {
    const whole: GridGuess = {tileWidth: 322, tileHeight: 66, margin: 0, spacing: 0, source: 'whole'};
    expect(defaultSettings(image, whole)).toEqual({...common, view: 'sprite'});
    expect(defaultSettings(image).grid).toBeUndefined();
  });

  it('plays the first tag of an Aseprite sheet', () => {
    expect(defaultSettings(aseprite(['idle', 'walk']))).toEqual({...common, view: 'sprite', animation: 'idle'});
  });

  it('plays every frame of an Aseprite sheet without tags', () => {
    const settings = defaultSettings(aseprite([]));
    expect(settings).toEqual({...common, view: 'sprite'});
    expect(settings.animation).toBeUndefined();
    expect(settings.frame).toBeUndefined();
  });

  it('plays the first sequence of a TexturePacker atlas', () => {
    expect(defaultSettings(texturepacker(['ship', 'boom'], ['ship-00', 'ship-01', 'boom-1', 'boom-2']))).toEqual({
      ...common,
      view: 'sprite',
      animation: 'ship',
    });
  });

  it('shows the first frame of a TexturePacker atlas without numbered frames', () => {
    const settings = defaultSettings(texturepacker([], ['ball', 'cube']));
    expect(settings).toEqual({...common, view: 'sprite', frame: 'ball'});
    expect(settings.animation).toBeUndefined();
  });

  it('shows layered art as parallax, fitted into the stage without a pixel zoom', () => {
    expect(defaultSettings(layers)).toEqual({...common, view: 'parallax', pixelZoom: 0});
    expect(defaultSettings(files)).toEqual({...common, view: 'parallax', pixelZoom: 0});
  });
});
