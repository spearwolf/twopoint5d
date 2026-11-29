import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {classifyDrop, type DroppedFile, type TryInput} from './classifyDrop.js';
import type {GridGuess} from './guessGrid.js';
import {paletteRows} from './palette.js';
import {defaultSettings, type TrySettings} from './settings.js';
import {CATALOG_REFS, layeredCanvas, PALETTE_ROWS, parallaxView, spriteChoice, spriteReach, tryCode} from './tryCode.js';
import {Color, SRGBColorSpace} from 'three/webgpu';

const asset = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../public/assets/${path}`, import.meta.url), 'utf8'));
const sample = (name: string): string => readFileSync(new URL(`./code-samples/${name}.ts`, import.meta.url), 'utf8');
const pic = (name: string, width: number, height: number): DroppedFile => ({name, image: {name, width, height}});
const json = (name: string, path: string): DroppedFile => ({name, json: asset(path)});

const input = (files: DroppedFile[]): TryInput => {
  const classified = classifyDrop(files);
  if (classified.kind === 'refused') throw new Error(classified.message);
  return classified;
};

const fighter = input([json('fighter.json', 'platformer/fighter.json'), pic('fighter.png', 256, 256)]);
const spaceships = input([json('spaceships.json', 'spaceships.json'), pic('spaceships.png', 1313, 1313)]);
const nobinger = input([pic('nobinger-anim-sheet.png', 322, 66)]);
const splotchs = input([pic('splotchs-256x.png', 774, 819)]);
const drowned = input([
  json('drowned-platform.json', 'stage-art-depth/drowned-platform.json'),
  pic('drowned-platform.png', 2868, 772),
]);
// TexturePacker frames without numbers: the frame mode
const ballPatterns = input([json('ball-patterns.json', 'ball-patterns.json'), pic('ball-patterns.png', 256, 256)]);
const layerFiles = input([pic('wall@240.png', 1280, 800), pic('coral.png', 1280, 800), pic('coral.pivot.png', 1280, 800)]);

// the layout of nobinger-anim-sheet.png (textures.json, "nobingerTiles"), as guessGrid() answers it from
// the empty columns and rows of its pixels (guessGrid.spec.ts)
const NOBINGER_GRID: GridGuess = {tileWidth: 64, tileHeight: 64, margin: 1, spacing: 0, source: 'strip'};

// extractPalette() of the pixels of public/assets/platformer/fighter.png
const FIGHTER_PALETTE = [
  0x140c14, 0x3c3252, 0x18121e, 0xf6c08c, 0xd88c5c, 0x9a5634, 0xf4c020, 0xfff060, 0xb8800c, 0x1c1620, 0x7c5208, 0x4a4458,
  0x26222e, 0x6e3a24,
];

const with_ = (base: TrySettings, changes: Partial<TrySettings>): TrySettings => ({...base, ...changes});

interface Sample {
  name: string;
  input: TryInput;
  settings: TrySettings;
  palette?: readonly number[];
  refs: string[];
}

const SAMPLES: Sample[] = [
  {
    name: 'image-sprite',
    input: splotchs,
    settings: defaultSettings(splotchs),
    refs: ['display/display', 'textures/texture-factory', 'sprites/feature-sprites'],
  },
  {
    // too large for the stage at any zoom: the view fits the image in
    name: 'image-sprite-fit',
    input: splotchs,
    settings: with_(defaultSettings(splotchs), {pixelZoom: 0, fit: true}),
    refs: ['display/display', 'textures/texture-factory', 'sprites/feature-sprites', 'stages/projections'],
  },
  {
    name: 'grid-sprite',
    input: nobinger,
    settings: defaultSettings(nobinger, NOBINGER_GRID),
    refs: [
      'display/display',
      'textures/texture-factory',
      'sprites/feature-sprites',
      'textures/tile-sets',
      'animation/frame-based-animations',
    ],
  },
  {
    name: 'grid-tile-grid',
    input: nobinger,
    settings: with_(defaultSettings(nobinger, NOBINGER_GRID), {view: 'tile-grid'}),
    refs: ['display/display', 'textures/texture-factory', 'tile-maps/tile-map', 'textures/tile-sets'],
  },
  {
    name: 'aseprite-sprite',
    input: fighter,
    settings: defaultSettings(fighter),
    refs: [
      'display/display',
      'textures/texture-factory',
      'sprites/feature-sprites',
      'textures/aseprite-sheets',
      'animation/frame-based-animations',
      'sprite-features/animated-frames',
    ],
  },
  {
    name: 'aseprite-sprite-crowd',
    input: fighter,
    settings: with_(defaultSettings(fighter), {placement: 'crowd', speed: 0.5}),
    refs: [
      'display/display',
      'textures/texture-factory',
      'sprites/feature-sprites',
      'textures/aseprite-sheets',
      'animation/frame-based-animations',
      'sprite-features/animated-frames',
    ],
  },
  {
    name: 'aseprite-billboard',
    input: fighter,
    settings: with_(defaultSettings(fighter), {view: 'billboard'}),
    refs: [
      'display/display',
      'textures/texture-factory',
      'sprites/feature-sprites',
      'sprites/axis-billboards',
      'textures/aseprite-sheets',
      'animation/frame-based-animations',
      'sprite-features/animated-frames',
    ],
  },
  {
    name: 'texturepacker-sprite',
    input: spaceships,
    settings: defaultSettings(spaceships),
    refs: [
      'display/display',
      'textures/texture-factory',
      'sprites/feature-sprites',
      'textures/texturepacker-atlas',
      'animation/frame-based-animations',
      'sprite-features/animated-frames',
    ],
  },
  {
    name: 'palette-sprite',
    input: fighter,
    settings: with_(defaultSettings(fighter), {paletteRow: 1}),
    palette: FIGHTER_PALETTE,
    refs: [
      'display/display',
      'textures/texture-factory',
      'sprites/feature-sprites',
      'textures/aseprite-sheets',
      'animation/frame-based-animations',
      'sprite-features/animated-frames',
      'sprite-features/palette-swap',
      'sprites/sprite-kinds',
    ],
  },
  {
    name: 'aseprite-layers-parallax',
    input: drowned,
    settings: defaultSettings(drowned),
    refs: [
      'display/display',
      'textures/texture-factory',
      'textures/aseprite-sheets',
      'stage-art/stage-art',
      'stages/projections',
      'stages/stage-2d',
    ],
  },
  {
    name: 'layer-files-parallax',
    input: layerFiles,
    settings: defaultSettings(layerFiles),
    refs: ['display/display', 'stage-art/stage-art', 'stages/projections', 'stages/stage-2d'],
  },
];

describe('tryCode', () => {
  describe.each(SAMPLES)('$name', ({name, input, settings, palette, refs}) => {
    it('writes the code of its sample', () => {
      expect(tryCode(input, settings, palette).code).toBe(sample(name));
    });

    it('names the catalog entries of the features it uses', () => {
      expect(tryCode(input, settings, palette).refs).toEqual(refs);
    });
  });

  it('names only refs of CATALOG_REFS, each once', () => {
    for (const {input, settings, palette} of SAMPLES) {
      const {refs} = tryCode(input, settings, palette);
      expect(new Set(refs).size).toBe(refs.length);
      for (const ref of refs) expect(CATALOG_REFS).toContain(ref);
    }
  });

  it('lists every ref once in CATALOG_REFS, each of them named by a sample or by the frame of an atlas', () => {
    expect(new Set(CATALOG_REFS).size).toBe(CATALOG_REFS.length);
    const named = new Set(SAMPLES.flatMap(({input, settings, palette}) => tryCode(input, settings, palette).refs));
    for (const ref of tryCode(ballPatterns, defaultSettings(ballPatterns)).refs) named.add(ref);
    expect([...named].sort()).toEqual([...CATALOG_REFS].sort());
  });

  it('writes the palette rows paletteRows() builds for the scene, byte for byte', () => {
    // the loop of the sample, run as it is written: from `const ROWS` up to the texture
    const code = sample('palette-sprite');
    const loop = code.slice(code.indexOf('const ROWS = 4;'), code.indexOf('const palette = '));
    const rowsOf = new Function('PALETTE', 'Color', 'SRGBColorSpace', `${loop}\nreturn data;`);
    const written = rowsOf(FIGHTER_PALETTE, Color, SRGBColorSpace) as Uint8Array;
    const {width, height, data} = paletteRows(FIGHTER_PALETTE, 3);
    expect([width, height]).toEqual([FIGHTER_PALETTE.length, 4]);
    expect(Array.from(written)).toEqual(Array.from(data));
    // row 0 is the art as painted: the colours the swap compares with
    const row0 = FIGHTER_PALETTE.map((_, x) => (data[x * 4]! << 16) | (data[x * 4 + 1]! << 8) | data[x * 4 + 2]!);
    expect(row0).toEqual(FIGHTER_PALETTE);
  });

  it('writes no /lookbook path and no BASE_URL', () => {
    for (const {input, settings, palette} of SAMPLES) {
      const {code} = tryCode(input, settings, palette);
      expect(code).not.toMatch(/['"`]\/lookbook\b/);
      expect(code).not.toContain('BASE_URL');
    }
  });

  describe('the settings, written in', () => {
    const aseprite = defaultSettings(fighter);

    it('leaves the display zoom out when it is off', () => {
      expect(tryCode(fighter, with_(aseprite, {pixelZoom: 0})).code).not.toContain('pixelZoom = ');
      expect(tryCode(fighter, with_(aseprite, {pixelZoom: 4})).code).toContain('display.pixelZoom = 4;\n');
    });

    it('scales the time of the animations by the speed', () => {
      expect(tryCode(fighter, with_(aseprite, {speed: 0.25})).code).toContain("sprites.setUniform('time', now * 0.25);");
      expect(tryCode(fighter, aseprite).code).toContain("sprites.setUniform('time', now);");
    });

    it('fits the reach of a crowd into the view, and only in the sprite view', () => {
      const crowd = with_(aseprite, {pixelZoom: 0, fit: true, placement: 'crowd'});
      // 6 columns and 4 rows of 64 × 64 at a step of 80
      expect(tryCode(fighter, crowd).code).toContain("{fit: 'contain', width: 464, height: 304}");
      expect(tryCode(fighter, with_(crowd, {view: 'billboard'})).code).not.toContain("fit: 'contain'");
    });

    it('plays the tag it names', () => {
      expect(tryCode(fighter, with_(aseprite, {animation: 'walk'})).code).toContain("animations.animId('walk')");
    });

    it('lays out five sprites in a row, their animations spread over one cycle', () => {
      const {code} = tryCode(fighter, with_(aseprite, {placement: 'row'}));
      expect(code).toContain('capacity: 5,');
      expect(code).toContain('for (let i = 0; i < 5; i++) {');
      expect(code).toContain('sprite.setPosition((i - 2) * 80, 0, 0);');
      expect(code).toContain('sprite.animOffset = (i / 5) * cycle;');
      expect(code).toContain('const cycle = animations.animation(anim).cycleDuration;');
    });

    it('lays out 24 sprites in 4 rows of 6', () => {
      const {code} = tryCode(fighter, with_(aseprite, {placement: 'crowd'}));
      expect(code).toContain('capacity: 24,');
      expect(code).toContain('sprite.setPosition(((i % 6) - 2.5) * 80, (1.5 - Math.floor(i / 6)) * 80, 0);');
    });

    it('stands the billboards of a crowd on the ground', () => {
      const {code} = tryCode(fighter, with_(aseprite, {view: 'billboard', placement: 'crowd'}));
      expect(code).toContain('sprite.setPosition(((i % 6) - 2.5) * 80, 0, (Math.floor(i / 6) - 1.5) * 80);');
    });

    it('frames a row and a crowd of billboards from above, a single one level', () => {
      const one = tryCode(fighter, with_(aseprite, {view: 'billboard'})).code;
      expect(one).toContain('camera.position.set(0, 64, 160);');
      expect(one).toContain('controls.target.set(0, 32, 0);');
      const row = tryCode(fighter, with_(aseprite, {view: 'billboard', placement: 'row'})).code;
      expect(row).toContain('camera.position.set(0, 147, 326);');
      expect(row).toContain('new GridHelper(768, 8,');
      expect(tryCode(fighter, with_(aseprite, {view: 'billboard', placement: 'crowd'})).code).toContain(
        'camera.position.set(0, 231, 514);',
      );
    });

    it('lays out still sprites without animation offsets', () => {
      const {code} = tryCode(splotchs, with_(defaultSettings(splotchs), {placement: 'row'}));
      expect(code).toContain('sprite.setTexCoords(0, 0, 1, 1);');
      expect(code).not.toContain('animOffset');
      expect(code).not.toContain("'time'");
    });

    it('writes the sway of the camera and the scroll of the map', () => {
      expect(tryCode(drowned, with_(defaultSettings(drowned), {sway: 120})).code).toContain('Math.sin(now * 0.5) * 120;');
      const tiles = with_(defaultSettings(nobinger, NOBINGER_GRID), {view: 'tile-grid', scroll: 64});
      expect(tryCode(nobinger, tiles).code).toContain('map2d.centerX = now * 64;');
    });

    it('cuts the grid it is given, spacing included', () => {
      const grid = {tileWidth: 32, tileHeight: 16, margin: 0, spacing: 2};
      const {code} = tryCode(nobinger, with_(defaultSettings(nobinger), {grid}));
      expect(code).toContain('new TileSet(new TextureCoords(0, 0, 322, 66), {tileWidth: 32, tileHeight: 16, spacing: 2});');
      expect(code).toContain('sprite.setSize(32, 16);');
    });

    it('lays a whole image out as a map of one tile', () => {
      const {code} = tryCode(splotchs, with_(defaultSettings(splotchs), {view: 'tile-grid'}));
      expect(code).toContain('new TileSet(new TextureCoords(0, 0, 774, 819), {tileWidth: 774, tileHeight: 819});');
      expect(code).toContain(
        'Array.from({length: 1}, (_, row) => Array.from({length: 1}, (_, column) => 1 + row * 1 + column));',
      );
    });

    it('ignores a palette row in a view without sprites, or without a palette', () => {
      const tiles = with_(defaultSettings(nobinger, NOBINGER_GRID), {view: 'tile-grid', paletteRow: 1});
      expect(tryCode(nobinger, tiles, [0xff0000]).code).not.toContain('paletteSwap');
      expect(tryCode(fighter, with_(aseprite, {paletteRow: 1})).code).not.toContain('paletteSwap');
    });

    it('swaps the palette of billboards', () => {
      const {code, refs} = tryCode(fighter, with_(aseprite, {view: 'billboard', paletteRow: 2}), FIGHTER_PALETTE);
      expect(code).toContain('paletteSwap({colors: PALETTE.length})');
      expect(code).toContain('placement: AxisBillboardPlacement,');
      expect(code).toContain('sprite.paletteRow = 2;');
      expect(refs).toContain('sprite-features/palette-swap');
    });
  });

  describe('an atlas without animations', () => {
    const untagged = {
      frames: {
        'blob 0.aseprite': {frame: {x: 0, y: 0, w: 16, h: 16}, sourceSize: {w: 16, h: 16}, duration: 100},
        'blob 1.aseprite': {frame: {x: 16, y: 0, w: 16, h: 16}, sourceSize: {w: 16, h: 16}, duration: 100},
      },
      meta: {app: 'https://www.aseprite.org/', image: 'blob.png', size: {w: 32, h: 16}, frameTags: []},
    };

    it('plays every frame of an Aseprite sheet without tags', () => {
      const blob = input([{name: 'blob.json', json: untagged}, pic('blob.png', 32, 16)]);
      const {code} = tryCode(blob, defaultSettings(blob));
      expect(code).toContain("const anim = animations.add('frames', {duration: 0.2}, atlas);");
      expect(code).toContain('const [atlas, , animations] = AsepriteJson.parse(');
    });

    it('names the animation of every frame after no tag of the sheet', () => {
      const tagged = input([json('fighter.json', 'platformer/fighter.json'), pic('fighter.png', 256, 256)]);
      if (tagged.kind !== 'aseprite') throw new Error('fighter.json is no Aseprite sheet');
      const sheet = {...tagged, tags: ['frames', 'frames 2']};
      expect(tryCode(sheet, with_(defaultSettings(sheet), {animation: undefined})).code).toContain("animations.add('frames 3', ");
    });

    it('refuses a view that does not fit the drop', () => {
      expect(() => tryCode(fighter, with_(defaultSettings(fighter), {view: 'parallax'}))).toThrow(/holds no layered art/);
      expect(() => tryCode(fighter, with_(defaultSettings(fighter), {view: 'tile-grid'}))).toThrow(/lays out no tile grid/);
      expect(() => tryCode(drowned, with_(defaultSettings(drowned), {view: 'sprite'}))).toThrow(/shows no sprites/);
    });

    it('holds each frame of an Aseprite sheet without tags for its own duration', () => {
      const uneven = structuredClone(untagged);
      uneven.frames['blob 1.aseprite'].duration = 300;
      const blob = input([{name: 'blob.json', json: uneven}, pic('blob.png', 32, 16)]);
      const {code} = tryCode(blob, defaultSettings(blob));
      expect(code).toContain('const durations = [0.1, 0.3];\n');
      expect(code).toContain("const anim = animations.add('frames', {durations}, atlas);");
    });

    it('shows the frame of a TexturePacker atlas without numbered frames', () => {
      const atlas = ballPatterns;
      if (atlas.kind !== 'texturepacker') throw new Error('ball-patterns.json is no TexturePacker atlas');
      const frame = atlas.frames[1] as string;
      const {code, refs} = tryCode(atlas, with_(defaultSettings(atlas), {frame}));
      expect(code).toContain(`sprite.setFrame(atlas.frame('${frame}')!);`);
      expect(code).toContain('TexturedSpriteKind');
      expect(code).not.toContain('FrameBasedAnimations');
      expect(refs).toEqual([
        'display/display',
        'textures/texture-factory',
        'sprites/feature-sprites',
        'textures/texturepacker-atlas',
        'sprite-features/atlas-frame',
      ]);
    });
  });

  it('fetches the json by its own name, not by the name of its image', () => {
    const hero = input([
      {
        name: 'hero.json',
        json: {frames: {a: {frame: {x: 0, y: 0, w: 8, h: 8}}}, meta: {image: 'hero-sheet.png', size: {w: 8, h: 8}}},
      },
      pic('hero-sheet.png', 8, 8),
    ]);
    const {code} = tryCode(hero, defaultSettings(hero));
    expect(code).toContain("const JSON_URL = '/assets/hero.json';\nconst IMAGE_URL = '/assets/hero-sheet.png';");
  });

  it('writes a name with quotes as a string the module can read, in the quotes Biome would pick', () => {
    const image = (name: string): TryInput => ({kind: 'image', image: {name, width: 16, height: 16}});
    const code = (name: string): string => tryCode(image(name), defaultSettings(image(name))).code;
    expect(code("bob's sheet.png")).toContain(`const IMAGE_URL = "/assets/bob's sheet.png";`);
    expect(code(`"bob's" sheet.png`)).toContain(`const IMAGE_URL = '/assets/"bob\\'s" sheet.png';`);
    expect(code('back\\slash.png')).toContain(`const IMAGE_URL = '/assets/back\\\\slash.png';`);
  });
});

describe('spriteChoice', () => {
  it('picks what the code panel writes, with the size of its quad', () => {
    expect(spriteChoice(splotchs, defaultSettings(splotchs))).toEqual({kind: 'whole', width: 774, height: 819});
    expect(spriteChoice(nobinger, defaultSettings(nobinger, NOBINGER_GRID))).toMatchObject({kind: 'grid', width: 64, height: 64});
    expect(spriteChoice(fighter, defaultSettings(fighter))).toEqual({kind: 'tag', tag: 'idle', width: 64, height: 64});
    expect(spriteChoice(fighter, with_(defaultSettings(fighter), {animation: undefined}))).toMatchObject({
      kind: 'every-frame',
      name: 'frames',
    });
    expect(spriteChoice(spaceships, defaultSettings(spaceships))).toMatchObject({kind: 'sequence', sequence: 'ship', width: 468});
    expect(spriteChoice(ballPatterns, defaultSettings(ballPatterns))).toEqual({
      kind: 'frame',
      frame: 'ball-pattern-blau',
      width: 128,
      height: 128,
    });
  });

  it('refuses layered art, which shows no sprites', () => {
    expect(() => spriteChoice(drowned, defaultSettings(drowned))).toThrow(/shows no sprites/);
  });
});

describe('layeredCanvas', () => {
  it('reads the canvas of an Aseprite sheet split by layers from the sourceSize of its frames, not the sheet', () => {
    // meta.size of drowned-platform.json is the packed sheet, 2868 × 772
    expect(layeredCanvas(drowned)).toEqual({width: 960, height: 540});
  });

  it('takes the size of the files for layer files', () => {
    expect(layeredCanvas(layerFiles)).toEqual({width: 1280, height: 800});
  });

  it('refuses art without layers', () => {
    expect(() => layeredCanvas(fighter)).toThrow(/holds no layered art/);
  });
});

describe('parallaxView', () => {
  it('leaves the sway out at either side, the height scaled with the width', () => {
    expect(parallaxView(drowned, 48)).toEqual({width: 864, height: 486});
    expect(parallaxView(layerFiles, 0)).toEqual({width: 1280, height: 800});
  });

  it('keeps at least half the width, and writes that into the code', () => {
    expect(parallaxView(drowned, 400)).toEqual({width: 480, height: 270});
    const {code} = tryCode(drowned, with_(defaultSettings(drowned), {sway: 400}));
    expect(code).toContain("{fit: 'contain', width: 480, height: 270}");
  });

  it('writes the plain canvas comment where nothing sways', () => {
    const {code} = tryCode(layerFiles, with_(defaultSettings(layerFiles), {sway: 0}));
    expect(code).toContain(
      "// the canvas of the art in view, one unit one artwork pixel\nconst stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: 1280, height: 800}));",
    );
  });
});

describe('spriteReach', () => {
  it('spans the columns and the rows of a placement', () => {
    expect(spriteReach({width: 64, height: 64}, 'one')).toEqual({width: 64, height: 64});
    expect(spriteReach({width: 64, height: 64}, 'row')).toEqual({width: 4 * 80 + 64, height: 64});
    // an odd size steps one pixel further, so every sprite starts on a whole pixel
    expect(spriteReach({width: 63, height: 31}, 'crowd')).toEqual({width: 5 * 80 + 63, height: 3 * 48 + 31});
  });

  it('counts the rows of the palette from one constant', () => {
    expect(tryCode(fighter, with_(defaultSettings(fighter), {paletteRow: 1}), FIGHTER_PALETTE).code).toContain(
      `const ROWS = ${PALETTE_ROWS};`,
    );
  });
});
