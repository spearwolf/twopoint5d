import {FRAME_NUMBER_SUFFIX, type TryInput} from './classifyDrop.js';
import type {TrySettings} from './settings.js';

/** Every catalog entry `tryCode()` can name, as `<topic>/<id>` under `packages/twopoint5d/catalog/`. */
export const CATALOG_REFS: readonly string[] = Object.freeze([
  'display/display',
  'textures/texture-factory',
  'sprites/feature-sprites',
  'sprites/axis-billboards',
  'textures/tile-sets',
  'animation/frame-based-animations',
  'textures/aseprite-sheets',
  'sprite-features/animated-frames',
  'textures/texturepacker-atlas',
  'sprite-features/atlas-frame',
  'sprite-features/palette-swap',
  'sprites/sprite-kinds',
  'stage-art/stage-art',
  'stages/projections',
  'stages/stage-2d',
  'tile-maps/tile-map',
]);

// Biome's line width (biome.jsonc): the code is written as Biome formats it, so a reader who pastes it
// into a project of the same settings finds nothing to reformat
const LINE_WIDTH = 130;

// the frame rate of an animation the files name no durations for: a grid sheet, a TexturePacker sequence
export const FRAME_RATE = 10;

/** The colour a stage clears the canvas with: the darkest background of the site. */
export const CLEAR_COLOR = '#0a0c11';

// the renderer of a stage draws without a clear of its own unless it is given one, and three keeps
// the picture of the frame before: every frame would draw over the last
const CLEAR_NOTE = '// the stage clears the canvas every frame, or the frames would pile up';

// the gap between the sprites of a row or a crowd, in pixels of the art
const GAP = 16;

/** The distance from one sprite of a row or a crowd to the next, for sprites `size` pixels of the art wide or high. */
export const stepOf = (size: number): number => size + GAP + (size % 2);

// the order Biome's organizer and the guides keep the names of an import in: by letters, case aside
const byName = (a: string, b: string): number => {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la !== lb) return la < lb ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

// the frame order of FrameBasedAnimations#add() out of an atlas
export const FRAME_NAME_ORDER = new Intl.Collator('en', {numeric: true});

/** A string literal in the quotes Biome picks: single, double where that saves escaping a quote. */
const str = (value: string): string => {
  const escaped = value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
  if (value.includes("'") && !value.includes('"')) return `"${escaped}"`;
  return `'${escaped.replace(/'/g, "\\'")}'`;
};

const regexEscape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const hex = (color: number): string => `0x${color.toString(16).padStart(6, '0')}`;

/** A list written on one line where it fits, else one item a line. */
const list = (head: string, items: readonly string[], tail: string): string[] => {
  const line = `${head}${items.join(', ')}${tail}`;
  if (line.length <= LINE_WIDTH) return [line];
  return [head, ...items.map((item) => `  ${item},`), tail];
};

/** A list of numbers written as Biome fills it: on one line where it fits, else as many a line as fit. */
const filled = (head: string, items: readonly string[], tail: string): string[] => {
  const line = `${head}${items.join(', ')}${tail}`;
  if (line.length <= LINE_WIDTH) return [line];
  const lines: string[] = [head];
  let current = '';
  for (const item of items) {
    const next = current === '' ? `  ${item},` : `${current} ${item},`;
    if (next.length > LINE_WIDTH && current !== '') {
      lines.push(current);
      current = `  ${item},`;
    } else {
      current = next;
    }
  }
  lines.push(current, tail);
  return lines;
};

/** A frame of an atlas json, as far as the code reads it. */
export interface JsonFrame {
  frame?: {w?: number; h?: number};
  sourceSize?: {w?: number; h?: number};
  duration?: number;
}

/** The frames of an atlas json with their names, in file order. */
export const framesOf = (json: unknown): [name: string, frame: JsonFrame][] => {
  const frames = (json as {frames?: unknown}).frames;
  if (Array.isArray(frames)) {
    return frames.map((frame: JsonFrame & {filename?: string}) => [frame.filename ?? '', frame]);
  }
  return Object.entries((frames ?? {}) as Record<string, JsonFrame>);
};

/** The size a frame of an atlas json stands for: its `sourceSize`, else the measures of its `frame`. */
export const sizeOf = (frame: JsonFrame | undefined): [number, number] => [
  frame?.sourceSize?.w ?? frame?.frame?.w ?? 0,
  frame?.sourceSize?.h ?? frame?.frame?.h ?? 0,
];

/**
 * What the sprites of a sprite or billboard view play or show, and the size of their quad — the
 * untrimmed frame. The code panel writes it out and the scene of the page builds it, so both pick the
 * same tag, sequence or frame by the same rules.
 */
export type SpriteChoice = {width: number; height: number} & (
  | {kind: 'whole'}
  | {kind: 'grid'; grid: NonNullable<TrySettings['grid']>}
  | {kind: 'tag'; tag: string}
  | {kind: 'every-frame'; name: string; timing: {duration: number} | {durations: number[]}}
  | {kind: 'sequence'; sequence: string; query: RegExp}
  | {kind: 'frame'; frame: string}
);

/** What the sprites of `input` show under `settings`: an animation where one applies, else a frame. */
export function spriteChoice(input: TryInput, settings: TrySettings): SpriteChoice {
  switch (input.kind) {
    case 'image': {
      const {grid} = settings;
      if (grid === undefined) return {kind: 'whole', width: input.image.width, height: input.image.height};
      return {kind: 'grid', grid, width: grid.tileWidth, height: grid.tileHeight};
    }
    case 'aseprite': {
      const frames = framesOf(input.json);
      const [width, height] = sizeOf(frames[0]?.[1]);
      const tag = settings.animation !== undefined && input.tags.includes(settings.animation) ? settings.animation : undefined;
      if (tag !== undefined) return {kind: 'tag', tag, width, height};
      return {kind: 'every-frame', name: freeName(input.tags), timing: everyFrameTiming(frames), width, height};
    }
    case 'texturepacker': {
      const frames = framesOf(input.json);
      const sequence =
        settings.animation !== undefined && input.sequences.includes(settings.animation) ? settings.animation : undefined;
      if (sequence !== undefined) {
        const query = sequenceQuery(sequence);
        const [width, height] = sizeOf(firstOfSequence(frames, query)?.[1]);
        return {kind: 'sequence', sequence, query, width, height};
      }
      const frame =
        (settings.frame !== undefined && input.frames.includes(settings.frame) ? settings.frame : input.frames[0]) ?? '';
      const [width, height] = sizeOf(frames.find(([frameName]) => frameName === frame)?.[1]);
      return {kind: 'frame', frame, width, height};
    }
    default:
      throw new Error(`tryCode: a drop of kind ${str(input.kind)} shows no sprites`);
  }
}

/**
 * How far the sprites of a placement reach in the plane of a sprite view, in pixels of the art: from
 * the left edge of the first column to the right edge of the last, and from the top of the first row to
 * the bottom of the last. A view has to hold this much to show all of them.
 */
export const spriteReach = (
  size: {width: number; height: number},
  placement: TrySettings['placement'],
): {width: number; height: number} => ({
  width: {one: 0, row: 4, crowd: 5}[placement] * stepOf(size.width) + size.width,
  height: (placement === 'crowd' ? 3 * stepOf(size.height) : 0) + size.height,
});

/** What the sprites of a sprite or billboard view show, written out. */
interface SpriteSource {
  /** whether the frames come out of an `animsMap`: `AnimatedFrames`, else `AtlasFrame` */
  animated: boolean;
  width: number;
  height: number;
  /** the lines that load the frames, after the texture */
  load: string[];
  /** the comment above the sprites, where their size wants one */
  sizeNote?: string;
  /** the line that gives a sprite its frame */
  frameLine: string;
  imports: string[];
  refs: string[];
}

const SEQUENCE_NOTE = '// the numbered frames of a name, in the order of their numbers';

function spriteSource(input: TryInput, choice: SpriteChoice): SpriteSource {
  const {width, height} = choice;
  const asepriteParse = (names: string) => `const [${names}] = AsepriteJson.parse(await (await fetch(JSON_URL)).json());`;
  const packerParse = 'const [atlas] = TexturePackerJson.parse(await (await fetch(JSON_URL)).json());';
  switch (choice.kind) {
    case 'whole':
      return {
        animated: false,
        width,
        height,
        load: [],
        frameLine: 'sprite.setTexCoords(0, 0, 1, 1);',
        imports: [],
        refs: [],
      };
    case 'grid': {
      const sheet = input.kind === 'image' ? input.image : {width: 0, height: 0};
      return {
        animated: true,
        width,
        height,
        load: [
          '',
          ...tileSetLines(sheet.width, sheet.height, choice.grid),
          '',
          '// every tile of the sheet, one after the other',
          'const animations = new FrameBasedAnimations();',
          `const anim = animations.add('frames', {frameRate: ${FRAME_RATE}}, tileSet);`,
          'const animsMap = animations.bakeDataTexture();',
        ],
        frameLine: 'sprite.animId = anim;',
        imports: ['FrameBasedAnimations', 'TextureCoords', 'TileSet'],
        refs: ['textures/tile-sets', 'animation/frame-based-animations'],
      };
    }
    case 'tag':
    case 'every-frame': {
      const load =
        choice.kind === 'every-frame'
          ? [
              '',
              '// every frame of the sheet, each for its own duration',
              asepriteParse('atlas, , animations'),
              ...everyFrame(choice.name, choice.timing),
            ]
          : [
              '',
              '// one animation per frame tag of the sheet',
              asepriteParse(', , animations'),
              `const anim = animations.animId(${str(choice.tag)});`,
            ];
      return {
        animated: true,
        width,
        height,
        load: [...load, 'const animsMap = animations.bakeDataTexture();'],
        sizeNote: '// the quad is the untrimmed frame: the sourceSize of the sheet',
        frameLine: 'sprite.animId = anim;',
        imports: ['AsepriteJson'],
        refs: ['textures/aseprite-sheets', 'animation/frame-based-animations', 'sprite-features/animated-frames'],
      };
    }
    case 'sequence':
      return {
        animated: true,
        width,
        height,
        load: [
          packerParse,
          '',
          SEQUENCE_NOTE,
          'const animations = new FrameBasedAnimations();',
          `const anim = animations.add(${str(choice.sequence)}, {frameRate: ${FRAME_RATE}}, atlas, /${choice.query.source}/);`,
          'const animsMap = animations.bakeDataTexture();',
        ],
        sizeNote: '// the quad is the untrimmed frame: the sourceSize of the first frame',
        frameLine: 'sprite.animId = anim;',
        imports: ['FrameBasedAnimations', 'TexturePackerJson'],
        refs: ['textures/texturepacker-atlas', 'animation/frame-based-animations', 'sprite-features/animated-frames'],
      };
    case 'frame':
      return {
        animated: false,
        width,
        height,
        load: [packerParse],
        sizeNote: '// the quad is the untrimmed frame: the sourceSize of the frame',
        frameLine: `sprite.setFrame(atlas.frame(${str(choice.frame)})!);`,
        imports: ['TexturePackerJson'],
        refs: ['textures/texturepacker-atlas', 'sprite-features/atlas-frame'],
      };
  }
}

/** The frame query of a TexturePacker sequence: its stem, then the number of the frame. */
export const sequenceQuery = (sequence: string): RegExp => new RegExp(`^${regexEscape(sequence)}${FRAME_NUMBER_SUFFIX}`);

/** The frame a sequence starts with, in the order `FrameBasedAnimations#add()` plays the frames: its size is the quad's. */
export const firstOfSequence = (frames: [string, JsonFrame][], query: RegExp): [string, JsonFrame] | undefined =>
  frames.filter(([name]) => query.test(name)).sort(([a], [b]) => FRAME_NAME_ORDER.compare(a, b))[0];

/** A name for the animation of every frame that no tag of the sheet carries already. */
export const freeName = (tags: readonly string[]): string => {
  let name = 'frames';
  for (let n = 2; tags.includes(name); n++) name = `frames ${n}`;
  return name;
};

/**
 * The timing of the animation of every frame of an Aseprite sheet: one duration for the whole cycle
 * where every frame lasts as long, else the seconds of each frame, in the order `add()` plays them.
 */
export const everyFrameTiming = (frames: [string, JsonFrame][]): {duration: number} | {durations: number[]} => {
  const ms = [...frames].sort(([a], [b]) => FRAME_NAME_ORDER.compare(a, b)).map(([, frame]) => frame.duration ?? 100);
  if (ms.every((duration) => duration === ms[0])) return {duration: (ms.length * (ms[0] ?? 100)) / 1000};
  return {durations: ms.map((duration) => duration / 1000)};
};

/** The animation of every frame of an Aseprite sheet, its durations in the order `add()` plays the frames. */
const everyFrame = (animName: string, timing: {duration: number} | {durations: number[]}): string[] => {
  const name = str(animName);
  if ('duration' in timing) return [`const anim = animations.add(${name}, {duration: ${timing.duration}}, atlas);`];
  return [
    ...filled('const durations = [', timing.durations.map(String), '];'),
    `const anim = animations.add(${name}, {durations}, atlas);`,
  ];
};

const tileSetLines = (width: number, height: number, grid: NonNullable<TrySettings['grid']>): string[] => {
  const options = [`tileWidth: ${grid.tileWidth}`, `tileHeight: ${grid.tileHeight}`];
  if (grid.margin !== 0) options.push(`margin: ${grid.margin}`);
  if (grid.spacing !== 0) options.push(`spacing: ${grid.spacing}`);
  return [
    '// the sheet cut into tiles, numbered from 1, row by row',
    `const tileSet = new TileSet(new TextureCoords(0, 0, ${width}, ${height}), {${options.join(', ')}});`,
  ];
};

/** `now`, scaled by the speed of the settings. */
const timeOf = (settings: TrySettings): string => (settings.speed === 1 ? 'now' : `now * ${settings.speed}`);

/** How many sprites each placement lays out. */
export const PLACEMENTS = {one: 1, row: 5, crowd: 24} as const;

/** The lines that create the sprites and lay them out. */
function spriteLines(source: SpriteSource, settings: TrySettings, paletteRow: number | undefined): string[] {
  const {width, height, animated} = source;
  const count = PLACEMENTS[settings.placement];
  const billboard = settings.view === 'billboard';
  const each = [`sprite.setSize(${width}, ${height});`, source.frameLine];
  const lines = [''];
  if (source.sizeNote) lines.push(source.sizeNote);
  if (count === 1) {
    lines.push('const sprite = sprites.createSprite()!;', ...each);
    if (paletteRow !== undefined) lines.push(`sprite.paletteRow = ${paletteRow};`);
    return lines;
  }
  const step = stepOf(width);
  const rise = stepOf(height);
  let position: string;
  if (count === 5) {
    lines.push(`// five sprites in a row${animated ? ', their animations spread over one cycle' : ''}`);
    position = `(i - 2) * ${step}, 0, 0`;
  } else {
    lines.push(`// 24 sprites in 4 rows of 6${animated ? ', their animations spread over one cycle' : ''}`);
    position = billboard
      ? `((i % 6) - 2.5) * ${step}, 0, (Math.floor(i / 6) - 1.5) * ${step}`
      : `((i % 6) - 2.5) * ${step}, (1.5 - Math.floor(i / 6)) * ${rise}, 0`;
  }
  if (animated) lines.push('const cycle = animations.animation(anim).cycleDuration;');
  lines.push(
    `for (let i = 0; i < ${count}; i++) {`,
    '  const sprite = sprites.createSprite()!;',
    `  sprite.setPosition(${position});`,
  );
  lines.push(...each.map((line) => `  ${line}`));
  if (animated) lines.push(`  sprite.animOffset = (i / ${count}) * cycle;`);
  if (paletteRow !== undefined) lines.push(`  sprite.paletteRow = ${paletteRow};`);
  lines.push('}');
  return lines;
}

/** How far the sprites of a placement reach, in pixels of the art: what the billboard camera frames. */
export const billboardReach = (source: {width: number; height: number}, settings: TrySettings): number =>
  Math.max(spriteReach(source, settings.placement).width, source.height);

/** The dim colours of the ground grid of a billboard view: its centre lines, then the others. */
export const GROUND_COLORS = ['0x39414f', '0x222833'] as const;

/**
 * Where the camera of a billboard view stands and looks. One sprite is framed at 2.5 times its larger
 * side, level with its top; a row or a crowd is seen from above onto the ground, from as far as its
 * width needs to fill about a stage of 16:10 (the quad of a 64 px art then stands 21 % of the stage high in
 * a row, 13 % in a crowd) and the camera looks at the centre of the layout.
 */
export const billboardCamera = (
  source: {width: number; height: number},
  settings: TrySettings,
): {position: [x: number, y: number, z: number]; target: [x: number, y: number, z: number]} => {
  const target: [number, number, number] = [0, Math.round(source.height / 2), 0];
  if (settings.placement === 'one') {
    return {position: [0, source.height, Math.round(2.5 * Math.max(source.width, source.height))], target};
  }
  // the front row of a crowd stands 1.5 steps nearer than the centre, and looks that much wider
  const nearer = settings.placement === 'crowd' ? 1.5 * stepOf(source.width) : 0;
  const distance = Math.max(2.5 * source.height, 0.85 * spriteReach(source, settings.placement).width + nearer);
  return {position: [0, Math.max(source.height, Math.round(0.45 * distance)), Math.round(distance)], target};
};

/** The rows of the palette of a swap: row 0 the art as painted, every row below with its hue turned further. */
export const PALETTE_ROWS = 4;

// the turns of the hue of the rows below row 0: 90°, 180° and 270° for four rows
const PALETTE_TURNS = Array.from({length: PALETTE_ROWS - 1}, (_, k) => `${((k + 1) * 360) / PALETTE_ROWS}°`);

// the loop of paletteRows() in palette.ts, which builds the palette of the scene: the two agree byte for byte
const PALETTE_LINES = [
  `// row 0 the colours as painted, which the swap matches exactly; rows 1 to ${PALETTE_ROWS - 1} the same colours with their hue`,
  `// turned by ${PALETTE_TURNS.slice(0, -1).join(', ')} and ${PALETTE_TURNS.at(-1)}`,
  `const ROWS = ${PALETTE_ROWS};`,
  'const data = new Uint8Array(PALETTE.length * ROWS * 4);',
  'const color = new Color();',
  'const hsl = {h: 0, s: 0, l: 0};',
  'for (let row = 0; row < ROWS; row++) {',
  '  PALETTE.forEach((hex, x) => {',
  '    color.setHex(hex).getHSL(hsl, SRGBColorSpace);',
  '    color.setHSL((hsl.h + row / ROWS) % 1, hsl.s, hsl.l, SRGBColorSpace);',
  '    const rgb = row === 0 ? hex : color.getHex();',
  '    data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], (row * PALETTE.length + x) * 4);',
  '  });',
  '}',
  "const palette = textures.update(new DataTexture(data, PALETTE.length, ROWS), 'no-mipmaps');",
];

/** The code of a sprite or a billboard view. */
function spriteScene(input: TryInput, settings: TrySettings, palette: readonly number[] | undefined): Scene {
  const source = spriteSource(input, spriteChoice(input, settings));
  const billboard = settings.view === 'billboard';
  const swaps = palette !== undefined && palette.length > 0 && settings.paletteRow > 0;
  const lib = ['Display', 'FeatureSprites', 'TextureFactory', ...source.imports];
  const three: string[] = [];
  const refs = [
    'textures/texture-factory',
    'sprites/feature-sprites',
    ...(billboard ? ['sprites/axis-billboards'] : []),
    ...source.refs,
  ];

  const head: string[] = [];
  if (swaps) {
    head.push(
      '',
      '// the colours of the art, in the order they first appear',
      ...filled('const PALETTE = [', palette.map(hex), '];'),
    );
  }

  const body = ['', "const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);"];
  body.push('const colorMap = await textures.loadAsync(IMAGE_URL);', ...source.load);

  let kind: string;
  const textures = ['colorMap'];
  if (source.animated) textures.push('animsMap');
  if (swaps) {
    kind = 'PaletteSprite';
    textures.push('palette');
    const frame = source.animated ? 'AnimatedFrames' : 'AtlasFrame';
    lib.push('defineSprite', 'FlatPlacement', 'InstancePosition', 'paletteSwap', 'QuadBase', 'QuadSize', 'TextureColor', frame);
    three.push('Color', 'DataTexture', 'SRGBColorSpace');
    refs.push('sprite-features/palette-swap', 'sprites/sprite-kinds');
    body.push(
      '',
      ...PALETTE_LINES,
      '',
      'const PaletteSprite = defineSprite({',
      '  base: QuadBase,',
      `  features: [InstancePosition, FlatPlacement, QuadSize, ${frame}, TextureColor, paletteSwap({colors: PALETTE.length})],`,
      '});',
    );
  } else {
    kind = source.animated ? 'AnimatedSpriteKind' : 'TexturedSpriteKind';
    lib.push(kind);
  }

  const count = PLACEMENTS[settings.placement];
  const texturesOption = `textures: {${textures.join(', ')}}`;
  if (billboard) {
    lib.push('AxisBillboardPlacement');
    three.push('GridHelper', 'PerspectiveCamera', 'Scene');
    body.push(
      '',
      '// upright on the ground, turned about +Y towards the camera, the pivot at the bottom edge',
      `const sprites = new FeatureSprites(${kind}, {`,
      `  capacity: ${count},`,
      `  ${texturesOption},`,
      '  placement: AxisBillboardPlacement,',
      '  baseArgs: [0.5, 0.5, 0, 0.5],',
      '  transparent: true,',
      '});',
    );
    const reach = billboardReach(source, settings);
    const camera = billboardCamera(source, settings);
    body.push(
      '',
      'const scene = new Scene();',
      `scene.add(new GridHelper(${2 * reach}, 8, ${GROUND_COLORS[0]}, ${GROUND_COLORS[1]}), sprites);`,
    );
    body.push(...spriteLines(source, settings, swaps ? settings.paletteRow : undefined));
    body.push(
      '',
      '// a camera to drag around the sprites',
      `const camera = new PerspectiveCamera(50, 1, 1, ${40 * reach});`,
      `camera.position.set(${camera.position.join(', ')});`,
      'const controls = new OrbitControls(camera, display.canvas);',
      `controls.target.set(${camera.target.join(', ')});`,
      '',
      'display.onResize(({width, height}) => {',
      '  camera.aspect = width / height;',
      '  camera.updateProjectionMatrix();',
      '});',
      '',
      `display.onRenderFrame(({${source.animated ? 'renderer, now' : 'renderer'}}) => {`,
      '  controls.update();',
      ...(source.animated ? [`  sprites.setUniform('time', ${timeOf(settings)});`] : []),
      '  sprites.update();',
      '  renderer.render(scene, camera);',
      '});',
    );
    return {head, stage: [], body, lib, three, orbit: true, eventize: false, refs};
  }

  lib.push('OnStageUpdateFrame', 'OrthographicProjection', 'Stage2D', 'StageRenderer');
  body.push(
    '',
    `const sprites = new FeatureSprites(${kind}, {capacity: ${count}, ${texturesOption}, transparent: true});`,
    'stage.scene.add(sprites);',
    ...spriteLines(source, settings, swaps ? settings.paletteRow : undefined),
    '',
    `on(stage, OnStageUpdateFrame, (${source.animated ? '{now}' : ''}) => {`,
    ...(source.animated ? [`  sprites.setUniform('time', ${timeOf(settings)});`] : []),
    '  sprites.update();',
    '});',
  );
  if (settings.fit) {
    refs.push('stages/projections');
    const reach = spriteReach(source, settings.placement);
    return {
      head,
      stage: [
        '// every sprite in view: the canvas holds all of them, scaled down where it is smaller',
        `const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: ${reach.width}, height: ${reach.height}}));`,
      ],
      body,
      lib,
      three,
      orbit: false,
      eventize: true,
      refs,
    };
  }
  return {
    head,
    stage: [
      '// one unit of the stage is one pixel of the art',
      "const stage = new Stage2D(new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}));",
    ],
    body,
    lib,
    three,
    orbit: false,
    eventize: true,
    refs,
  };
}

/**
 * The canvas of layered art, in artwork pixels: the `sourceSize` of the frames of an Aseprite sheet
 * split by layers — its `meta.size` is the sheet the layers are packed into —, the size of the files
 * of layer files. The parallax view fits it into the stage whole.
 */
export function layeredCanvas(input: TryInput): {width: number; height: number} {
  switch (input.kind) {
    case 'aseprite-layers': {
      const [width, height] = sizeOf(framesOf(input.json)[0]?.[1]);
      return {width, height};
    }
    case 'layer-files':
      return {width: input.images[0]?.width ?? 0, height: input.images[0]?.height ?? 0};
    default:
      throw new Error(`tryCode: a drop of kind ${str(input.kind)} holds no layered art`);
  }
}

/**
 * The part of the canvas of layered art the parallax view fits into the stage: the canvas less the
 * sway at either side, the height scaled with it, so that at depth 0 the camera never sways past an
 * edge of the canvas. At most a quarter of the width goes at either side; a sway beyond that shows
 * the edge.
 */
export function parallaxView(input: TryInput, sway: number): {width: number; height: number} {
  const canvas = layeredCanvas(input);
  const width = canvas.width - 2 * Math.min(sway, canvas.width / 4);
  return {width, height: canvas.width > 0 ? Math.round((canvas.height * width) / canvas.width) : canvas.height};
}

/**
 * The texture classes of an Aseprite sheet in the parallax view: fitted into the stage at any scale,
 * the art is filtered linearly, as painted art is (textures guide). Layer files are packed into an
 * atlas of the art's own, which filters linearly as well.
 */
export const LAYERED_TEXTURE = ['linear', 'srgb'] as const;

/** How fast the camera of the parallax view sways: the factor of the seconds in its sine. */
export const SWAY_RATE = 0.5;

/** Where the camera of the parallax view stands on x, `seconds` in, for a sway of `sway` artwork pixels to either side. */
export const swayAt = (seconds: number, sway: number): number => Math.sin(seconds * SWAY_RATE) * sway;

/** The frame a layer of `frameCount` layer files shows `seconds` in: {@link FRAME_RATE} a second, round and round. */
export const stripFrameAt = (seconds: number, frameCount: number): number => Math.floor(seconds * FRAME_RATE) % frameCount;

/** The code of a parallax view of layered art. */
function parallaxScene(input: TryInput, settings: TrySettings): Scene {
  const lib = ['Display', 'OnStageUpdateFrame', 'ParallaxProjection', 'Stage2D', 'StageArt', 'StageRenderer'];
  const refs: string[] = [];
  const canvas = layeredCanvas(input);
  const {width, height} = parallaxView(input, settings.sway);
  const body: string[] = [''];
  // what the frame handler does besides the sway and the update
  const frame: string[] = [];
  if (input.kind === 'aseprite-layers') {
    lib.push('AsepriteJson', 'TextureFactory');
    refs.push('textures/texture-factory', 'textures/aseprite-sheets');
    body.push(
      '// painted art, drawn at whatever scale the stage takes: filtered linearly',
      `const textures = new TextureFactory(display.renderer!, [${LAYERED_TEXTURE.map(str).join(', ')}]);`,
      'const texture = await textures.loadAsync(IMAGE_URL);',
      'const [atlas] = AsepriteJson.parse(await (await fetch(JSON_URL)).json());',
      '',
      '// a layer per layer of the file, at the depth its user data names, drawn as painted while the camera rests',
      'const art = new StageArt({atlas, texture}, {projection: stage.projection, renderer: display.renderer});',
      'stage.scene.add(art);',
    );
  } else {
    body.push(
      '// a layer per file, bottom first, named and placed in depth by its file name. FILES keeps the order of the drop —',
      '// a folder dropped by name stacks by name —, each layer before its -1, -2, … frames: reorder it to restack',
      'const art = new StageArt({files: FILES}, {projection: stage.projection, renderer: display.renderer});',
      'stage.scene.add(art);',
      '',
      `// a layer of several files — motes.png, motes-1.png, … — plays them, ${FRAME_RATE} frames a second`,
      'await art.loaded;',
      'const strips = art.names.map((name) => art.layer(name)).filter((layer) => layer.frameCount > 1);',
    );
    frame.push(`  for (const layer of strips) layer.set({frame: Math.floor(now * ${FRAME_RATE}) % layer.frameCount});`);
  }
  body.push(
    '',
    `// the camera sways ${settings.sway} artwork pixels to either side, and the layers part by their depth`,
    'on(stage, OnStageUpdateFrame, ({now}) => {',
    `  stage.camera!.position.x = Math.sin(now * ${SWAY_RATE}) * ${settings.sway};`,
    ...frame,
    '  art.update();',
    '});',
  );
  return {
    head: [],
    stage: [
      width === canvas.width
        ? '// the canvas of the art in view, one unit one artwork pixel'
        : `// the canvas of the art, ${canvas.width} × ${canvas.height}, less the sway at either side: its edges stay out of view`,
      `const stage = new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width: ${width}, height: ${height}}));`,
    ],
    body,
    lib,
    three: [],
    orbit: false,
    eventize: true,
    refs: [...refs, 'stage-art/stage-art', 'stages/projections', 'stages/stage-2d'],
  };
}

/** How many tiles a map of `tileWidth` × `tileHeight` needs to fill a stage of `width` × `height` pixels while it scrolls. */
export const tilesNeeded = (width: number, height: number, tileWidth: number, tileHeight: number): number =>
  (Math.ceil(width / tileWidth) + 1) * (Math.ceil(height / tileHeight) + 1);

/** How many tiles a `TileSet` cuts a sheet of `width` × `height` pixels into, per row and per column. */
// must match TileSet's cell count (`#cellsAlong` in packages/twopoint5d/src/texture/TileSet.ts, padding 0)
export const gridCells = (
  width: number,
  height: number,
  grid: NonNullable<TrySettings['grid']>,
): {columns: number; rows: number} => ({
  columns: Math.max(1, Math.floor((width - 2 * grid.margin + grid.spacing) / (grid.tileWidth + grid.spacing))),
  rows: Math.max(1, Math.floor((height - 2 * grid.margin + grid.spacing) / (grid.tileHeight + grid.spacing))),
});

/** The tiles of the sheet as it lays them out, row by row from 1: the pattern the tile-grid view repeats. */
export const gridPattern = (columns: number, rows: number): number[][] =>
  Array.from({length: rows}, (_, row) => Array.from({length: columns}, (_, column) => 1 + row * columns + column));

/** The room of the tile sprites of the tile-grid view: the `maxVisibleTiles` of its visibility area. */
export const TILE_CAPACITY = 10_000;

/** The code of a tile grid: the tiles of an image as an endless map. */
function tileGridScene(input: TryInput, settings: TrySettings): Scene {
  if (input.kind !== 'image') throw new Error(`tryCode: a drop of kind ${str(input.kind)} lays out no tile grid`);
  const {width, height} = input.image;
  const grid = settings.grid ?? {tileWidth: width, tileHeight: height, margin: 0, spacing: 0};
  const {columns, rows} = gridCells(width, height, grid);
  return {
    head: [],
    stage: [
      '// the map lies on the XZ plane: a view from above, one unit one pixel of the art',
      "const stage = new Stage2D(new OrthographicProjection('xz|top-left', {pixelZoom: 1, pixelSnap: true}));",
    ],
    body: [
      '',
      "const textures = new TextureFactory(display.renderer!, ['nearest', 'srgb']);",
      'const colorMap = await textures.loadAsync(IMAGE_URL);',
      '',
      ...tileSetLines(width, height, grid),
      '',
      `// the tiles as the sheet lays them out, ${columns} × ${rows}, repeated in every direction`,
      `const pattern = Array.from({length: ${rows}}, (_, row) => Array.from({length: ${columns}}, (_, column) => 1 + row * ${columns} + column));`,
      '',
      'const map2d = new Map2D();',
      `map2d.tileWidth = ${grid.tileWidth};`,
      `map2d.tileHeight = ${grid.tileHeight};`,
      'const area = new RectangularVisibilityArea();',
      "area.atLimit = 'cap';",
      'map2d.visibilitor = area;',
      'stage.scene.add(map2d);',
      '',
      '// room for every tile the area keeps: its maxVisibleTiles',
      `const tileSprites = new TileSprites(new TileSpritesGeometry(${TILE_CAPACITY.toLocaleString('en').replaceAll(',', '_')}), new TileSpritesMaterial({colorMap}));`,
      'map2d.addTileRenderer(new Map2DTileRenderer(new TileSpritesFactory(tileSprites, tileSet, new RepeatingTilesProvider(pattern))));',
      '',
      '// the area covers the view',
      'on(stage, OnStageResize, ({width, height}) => {',
      '  area.width = width;',
      '  area.height = height;',
      '});',
      '',
      `// the map scrolls diagonally, ${settings.scroll} pixels a second along either axis`,
      'on(stage, OnStageUpdateFrame, ({now}) => {',
      `  map2d.centerX = now * ${settings.scroll};`,
      `  map2d.centerY = now * ${settings.scroll};`,
      '  map2d.update();',
      '});',
    ],
    lib: [
      'Display',
      'Map2D',
      'Map2DTileRenderer',
      'OnStageResize',
      'OnStageUpdateFrame',
      'OrthographicProjection',
      'RectangularVisibilityArea',
      'RepeatingTilesProvider',
      'Stage2D',
      'StageRenderer',
      'TextureCoords',
      'TextureFactory',
      'TileSet',
      'TileSprites',
      'TileSpritesFactory',
      'TileSpritesGeometry',
      'TileSpritesMaterial',
    ],
    three: [],
    orbit: false,
    eventize: true,
    refs: ['textures/texture-factory', 'tile-maps/tile-map', 'textures/tile-sets'],
  };
}

/** The parts of a module a view writes, put together by `tryCode()`. */
interface Scene {
  /** the constants after the urls */
  head: string[];
  /** the lines that build the stage, before the renderer is hooked up; none without a stage */
  stage: string[];
  /** everything after the display and the stage, up to the start */
  body: string[];
  /** the names imported from `@spearwolf/twopoint5d` */
  lib: string[];
  /** the names imported from `three/webgpu` */
  three: string[];
  /** whether it imports the `OrbitControls` of three */
  orbit: boolean;
  /** whether it imports `on` from `@spearwolf/eventize` */
  eventize: boolean;
  refs: string[];
}

const importLine = (names: readonly string[], from: string): string[] =>
  list('import {', [...new Set(names)].sort(byName), `} from '${from}';`);

const urlLines = (input: TryInput): string[] => {
  const url = (name: string) => str(`/assets/${name}`);
  const lines = ['// serve your files at these paths, next to the page'];
  switch (input.kind) {
    case 'image':
      lines.push(`const IMAGE_URL = ${url(input.image.name)};`);
      break;
    case 'aseprite':
    case 'aseprite-layers':
    case 'texturepacker':
      lines.push(`const JSON_URL = ${url(input.jsonName)};`);
      lines.push(`const IMAGE_URL = ${url(input.image.name)};`);
      break;
    case 'layer-files':
      lines.push(
        ...list(
          'const FILES = [',
          input.images.map((image) => url(image.name)),
          '];',
        ),
      );
      break;
  }
  return lines;
};

/**
 * The TypeScript module that builds the scene of the settings out of the files of the drop, as the
 * Probierstube shows it: the files served under `/assets/`, fetched where the page reads the dropped
 * `File`s. `refs` names the catalog entries of the features it uses, each once, all of them in
 * {@link CATALOG_REFS}. `palette` is the palette of the art, as `extractPalette()` reads it; without one,
 * `paletteRow` is not written.
 */
export function tryCode(input: TryInput, settings: TrySettings, palette?: readonly number[]): {code: string; refs: string[]} {
  let scene: Scene;
  switch (settings.view) {
    case 'sprite':
    case 'billboard':
      scene = spriteScene(input, settings, palette);
      break;
    case 'parallax':
      scene = parallaxScene(input, settings);
      break;
    case 'tile-grid':
      scene = tileGridScene(input, settings);
      break;
  }

  const lines: string[] = [];
  if (scene.eventize) lines.push("import {on} from '@spearwolf/eventize';");
  lines.push(...importLine(scene.lib, '@spearwolf/twopoint5d'));
  if (scene.orbit) lines.push("import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';");
  // a stage clears the canvas with a colour of three
  const three = scene.stage.length > 0 ? [...scene.three, 'Color'] : scene.three;
  if (three.length > 0) lines.push(...importLine(three, 'three/webgpu'));
  lines.push('', ...urlLines(input), ...scene.head, '');
  lines.push("const display = new Display(document.querySelector('canvas')!);");
  if (settings.pixelZoom > 0) lines.push(`display.pixelZoom = ${settings.pixelZoom};`);
  if (scene.stage.length > 0) {
    lines.push(
      '',
      ...scene.stage,
      CLEAR_NOTE,
      `new StageRenderer(display).setClearColor(new Color('${CLEAR_COLOR}'), 1).add(stage);`,
    );
  }
  lines.push(...scene.body, '', 'await display.start();', '');

  const refs = [...new Set(['display/display', ...scene.refs])];
  return {code: lines.join('\n'), refs};
}
