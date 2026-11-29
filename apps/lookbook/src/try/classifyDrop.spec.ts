import {describe, expect, it} from 'vitest';
import {classifyDrop, type DroppedFile, type DroppedImage, FRAME_NUMBER_SUFFIX, READS} from './classifyDrop.js';

const img = (name: string, width = 64, height = 64): DroppedImage => ({name, width, height});
const pic = (name: string, width = 64, height = 64): DroppedFile => ({name, image: img(name, width, height)});
const json = (name: string, data: unknown): DroppedFile => ({name, json: data});

const frame = {frame: {x: 0, y: 0, w: 8, h: 8}, rotated: false, trimmed: false, duration: 100};

// shaped like public/assets/platformer/fighter.json
const asepriteJson = (image = 'fighter.png') => ({
  frames: {'fighter 0.aseprite': frame, 'fighter 1.aseprite': frame},
  meta: {
    app: 'https://www.aseprite.org/',
    image,
    size: {w: 64, h: 64},
    frameTags: [
      {name: 'idle', from: 0, to: 1, direction: 'forward'},
      {name: 'run', from: 1, to: 1, direction: 'forward'},
    ],
  },
});

// shaped like public/assets/stage-art-depth/drowned-platform.json
const layeredJson = (frameNames = ['ground#0', 'sky#0']) => ({
  frames: frameNames.map((filename) => ({filename, ...frame})),
  meta: {
    app: 'http://www.aseprite.org/',
    image: 'drowned-platform.png',
    size: {w: 64, h: 64},
    layers: [
      {name: 'back', data: 'depth=1'},
      {name: 'ground', group: 'back', opacity: 255, blendMode: 'normal'},
      {name: 'sky', group: 'back', opacity: 255, blendMode: 'normal'},
    ],
  },
});

// shaped like public/assets/platformer/tiles.json: a hash, no meta.app
const hashJson = (names = ['ground-top', 'ground-top-left'], image = 'tiles.png') => ({
  frames: Object.fromEntries(names.map((n) => [n, frame])),
  meta: {image, size: {w: 64, h: 64}},
});

describe('classifyDrop', () => {
  it('refuses Tiled and LDtk maps as coming, by file name and by content', () => {
    const coming = `Tiled and LDtk maps are coming. ${READS}`;
    for (const name of ['a.tmx', 'a.tsx', 'a.tmj', 'a.tsj', 'a.ldtk', 'a.ldtkl', 'A.TMX']) {
      expect(classifyDrop([{name}, pic('a.png')])).toEqual({kind: 'refused', message: coming});
    }
    expect(classifyDrop([json('map.json', {tiledversion: '1.10'})])).toEqual({kind: 'refused', message: coming});
    expect(classifyDrop([json('map.json', {__header__: {app: 'LDtk'}})])).toEqual({kind: 'refused', message: coming});
  });

  it('refuses a file that is no image or JSON', () => {
    expect(classifyDrop([{name: 'notes.txt'}])).toEqual({kind: 'refused', message: `notes.txt is no image or JSON. ${READS}`});
  });

  it('refuses a JSON that does not parse', () => {
    expect(classifyDrop([{name: 'a.json', jsonError: 'Unexpected token'}])).toEqual({
      kind: 'refused',
      message: 'a.json is no valid JSON: Unexpected token',
    });
  });

  it('refuses more than one atlas JSON', () => {
    expect(classifyDrop([json('a.json', hashJson()), json('b.json', asepriteJson()), pic('tiles.png')])).toEqual({
      kind: 'refused',
      message: 'Drop one atlas at a time: its JSON and its image.',
    });
  });

  it('reads an Aseprite export with its tags', () => {
    const data = asepriteJson();
    expect(classifyDrop([json('fighter.json', data), pic('fighter.png')])).toEqual({
      kind: 'aseprite',
      image: img('fighter.png'),
      jsonName: 'fighter.json',
      json: data,
      tags: ['idle', 'run'],
    });
  });

  it('reads an Aseprite export split by layers', () => {
    const data = layeredJson();
    expect(classifyDrop([json('d.json', data), pic('drowned-platform.png')])).toEqual({
      kind: 'aseprite-layers',
      image: img('drowned-platform.png'),
      jsonName: 'd.json',
      json: data,
      layers: ['ground', 'sky'],
    });
  });

  it('keeps an Aseprite export plain when a frame name is no layer frame', () => {
    expect(classifyDrop([json('d.json', layeredJson(['ground#0', 'walk 1'])), pic('drowned-platform.png')]).kind).toBe(
      'aseprite',
    );
    expect(classifyDrop([json('d.json', layeredJson(['nolayer#0'])), pic('drowned-platform.png')]).kind).toBe('aseprite');
  });

  describe('an Aseprite export split by layers under other frame names', () => {
    // two image layers in a group, as in layeredJson(), and the frames of an export without
    // --filename-format '{layer}#{frame}'
    const splitJson = (frameNames: string[], asHash = false) => ({
      ...layeredJson(),
      frames: asHash
        ? Object.fromEntries(frameNames.map((n) => [n, frame]))
        : frameNames.map((filename) => ({filename, ...frame})),
    });
    const refusal = {
      kind: 'refused',
      message:
        "d.json holds its layers split, but its frame names do not say which layer they belong to; export with --split-layers and --filename-format '{layer}#{frame}'.",
    };

    it("refuses Aseprite's default names, which name the layer in parentheses", () => {
      const names = [
        'scene (ground) 0.aseprite',
        'scene (ground) 1.aseprite',
        'scene (sky) 0.aseprite',
        'scene (sky) 1.aseprite',
      ];
      expect(classifyDrop([json('d.json', splitJson(names, true)), pic('drowned-platform.png')])).toEqual(refusal);
    });

    it('refuses names that repeat, of a name format without the layer', () => {
      const names = ['scene 0.aseprite', 'scene 1.aseprite', 'scene 0.aseprite', 'scene 1.aseprite'];
      expect(classifyDrop([json('d.json', splitJson(names)), pic('drowned-platform.png')])).toEqual(refusal);
    });

    it('keeps a sheet of the layers merged plain, its frame count a multiple of the layers or not', () => {
      for (const names of [
        ['scene 0.aseprite', 'scene 1.aseprite'],
        ['scene 0.aseprite', 'scene 1.aseprite', 'scene 2.aseprite'],
      ]) {
        expect(classifyDrop([json('d.json', splitJson(names, true)), pic('drowned-platform.png')]).kind).toBe('aseprite');
      }
    });

    it('keeps a sheet of one layer plain', () => {
      const data = {
        ...asepriteJson(),
        meta: {...asepriteJson().meta, layers: [{name: 'Layer 1', opacity: 255, blendMode: 'normal'}]},
      };
      expect(classifyDrop([json('fighter.json', data), pic('fighter.png')]).kind).toBe('aseprite');
    });
  });

  it('reads a hash without meta.app as TexturePacker', () => {
    const data = hashJson();
    expect(classifyDrop([json('tiles.json', data), pic('tiles.png')])).toEqual({
      kind: 'texturepacker',
      image: img('tiles.png'),
      jsonName: 'tiles.json',
      json: data,
      sequences: [],
      frames: ['ground-top', 'ground-top-left'],
    });
  });

  it('refuses a JSON whose image is not dropped with it', () => {
    expect(classifyDrop([json('tiles.json', hashJson()), pic('other.png')])).toEqual({
      kind: 'refused',
      message: 'tiles.json names the image tiles.png; drop it together with the JSON.',
    });
  });

  it('takes the image meta.image names out of several', () => {
    const result = classifyDrop([json('tiles.json', hashJson(['a'], 'sub/tiles.png')), pic('x.png'), pic('tiles.png', 32, 32)]);
    expect(result).toMatchObject({kind: 'texturepacker', image: img('tiles.png', 32, 32)});
  });

  it('takes the only image when meta.image is absent', () => {
    const data = {frames: {a: frame}, meta: {size: {w: 8, h: 8}}};
    expect(classifyDrop([json('a.json', data), pic('whatever.png')])).toMatchObject({
      kind: 'texturepacker',
      image: img('whatever.png'),
    });
  });

  it('refuses a JSON that names no image when not exactly one image is dropped with it', () => {
    const data = {frames: {a: frame}, meta: {size: {w: 8, h: 8}}};
    const refusal = {kind: 'refused', message: 'a.json names no image; drop it together with exactly one image.'};
    expect(classifyDrop([json('a.json', data), pic('one.png'), pic('two.png')])).toEqual(refusal);
    expect(classifyDrop([json('a.json', data)])).toEqual(refusal);
  });

  it('keeps the name of the JSON, which need not follow the name of its image', () => {
    const data = hashJson(['a'], 'hero-sheet.png');
    expect(classifyDrop([json('hero.json', data), pic('hero-sheet.png')])).toMatchObject({
      kind: 'texturepacker',
      jsonName: 'hero.json',
      image: img('hero-sheet.png'),
    });
  });

  it('lists the sequences of numbered frame names', () => {
    const data = hashJson(['ship-1', 'ship-2', 'boom']);
    expect(classifyDrop([json('t.json', data), pic('tiles.png')])).toMatchObject({
      kind: 'texturepacker',
      sequences: ['ship'],
      frames: ['ship-1', 'ship-2', 'boom'],
    });
  });

  it('reads a frame number after a separator and before an extension', () => {
    const suffix = new RegExp(`^ship${FRAME_NUMBER_SUFFIX}`);
    expect(['ship-1', 'ship_02', 'ship 3', 'ship4', 'ship-5.png'].every((name) => suffix.test(name))).toBe(true);
    expect(['ship', 'ship-a', 'ship-1-x'].some((name) => suffix.test(name))).toBe(false);
  });

  it('refuses a JSON without frames, or with frames and no meta', () => {
    const refusal = {kind: 'refused', message: `a.json is no Aseprite or TexturePacker JSON. ${READS}`};
    expect(classifyDrop([json('a.json', {hello: 1})])).toEqual(refusal);
    expect(classifyDrop([json('a.json', {frames: {a: frame}}), pic('a.png')])).toEqual(refusal);
  });

  it('takes one image alone as an image', () => {
    expect(classifyDrop([pic('a.png')])).toEqual({kind: 'image', image: img('a.png')});
  });

  it('takes several images of one size as layer files', () => {
    expect(classifyDrop([pic('a.png'), pic('b.webp')])).toEqual({kind: 'layer-files', images: [img('a.png'), img('b.webp')]});
  });

  describe('the order of layer files', () => {
    const order = (names: string[]): string[] => {
      const result = classifyDrop(names.map((name) => pic(name)));
      if (result.kind !== 'layer-files') throw new Error(`expected layer files, got ${result.kind}`);
      return result.images.map(({name}) => name);
    };

    it('moves a layer before its frames in a drop by name, and leaves everything else in place', () => {
      // a folder as a file browser lists it: `-` sorts before `.`, and 10 before 2
      const byName = [
        'coral-empty.png',
        'coral.pivot.png',
        'coral.png',
        'motes-1.png',
        'motes-10.png',
        'motes-2.png',
        'motes.png',
        'tag.pivot.png',
        'tag.png',
        'wall@240.png',
      ];
      expect(order(byName)).toEqual([
        'coral.png',
        'coral-empty.png',
        'coral.pivot.png',
        'motes.png',
        'motes-1.png',
        'motes-2.png',
        'motes-10.png',
        'tag.pivot.png',
        'tag.png',
        'wall@240.png',
      ]);
    });

    it('keeps a drop in paint order as it is', () => {
      // the specimen shelf, bottom first, as the demo stage-art-layer-files lists it
      const painted = [
        'wall@240.png',
        'sunlight.png',
        'motes.png',
        ...Array.from({length: 7}, (_, i) => `motes-${i + 1}.png`),
        'shelf.png',
        'coral.png',
        'coral.pivot.png',
        'octopus.png',
        'octopus.pivot.png',
        'rail.png',
        'tag.png',
        'tag.pivot.png',
      ];
      expect(order(painted)).toEqual(painted);
    });

    it('gathers the frames of a layer behind it, numbers by value, # frames as well', () => {
      expect(order(['steam.png', 'steam#2.png', 'shelf.png', 'steam#10.png', 'steam#1.png'])).toEqual([
        'steam.png',
        'steam#1.png',
        'steam#2.png',
        'steam#10.png',
        'shelf.png',
      ]);
    });
  });

  it('refuses images of different sizes', () => {
    expect(classifyDrop([pic('a.png', 64, 32), pic('b.png', 16, 16)])).toEqual({
      kind: 'refused',
      message: 'Layered art wants full-canvas images of one size: a.png is 64×32, b.png is 16×16.',
    });
  });

  it('answers an empty drop with what the page reads', () => {
    expect(classifyDrop([])).toEqual({kind: 'refused', message: READS});
  });
});
