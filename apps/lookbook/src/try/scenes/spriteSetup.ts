// What the sprite and the billboard view of the Probierstube share: the texture of the drop, the tag,
// sequence or frame its settings pick, the sprite kind that draws it and the sprites that show it. The
// views differ in where the sprites stand and what looks at them.
import {
  AnimatedFrames,
  AnimatedSpriteKind,
  AsepriteJson,
  type AsepriteJsonData,
  AtlasFrame,
  defineSprite,
  type FeatureSprites,
  FlatPlacement,
  FrameBasedAnimations,
  InstancePosition,
  paletteSwap,
  QuadBase,
  QuadSize,
  type SpriteKind,
  type TextureAtlasFrame,
  TextureColor,
  TextureCoords,
  TextureFactory,
  TexturePackerJson,
  type TexturePackerJsonData,
  TileSet,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';
import {DataTexture, type Texture, type WebGPURenderer} from 'three/webgpu';
import type {TryInput} from '../classifyDrop.js';
import type {DropAssets} from '../readDrop.js';
import {paletteRows} from '../palette.js';
import type {TrySettings} from '../settings.js';
import {FRAME_RATE, PALETTE_ROWS, PLACEMENTS, spriteChoice, stepOf} from '../tryCode.js';

/** The setters the builder calls, whichever kind the sprites are of. */
export interface SpriteHandle {
  setSize(width: number, height: number): void;
  setPosition(x: number, y: number, z: number): void;
  setTexCoords?(s: number, t: number, u: number, v: number): void;
  setFrame?(frame: TextureAtlasFrame<unknown>): void;
  animId?: number;
  animOffset?: number;
  paletteRow?: number;
}

/** What the sprites show: a frame of their own, or an animation out of an animsMap. */
export interface Source {
  width: number;
  height: number;
  animations?: FrameBasedAnimations;
  anim?: number;
  /** sets the frame of a sprite that shows no animation */
  frame?(sprite: SpriteHandle): void;
}

// one kind per number of colours, so a rebuild with the same palette builds no new kind
const paletteKinds = new Map<string, SpriteKind>();

const paletteKindOf = (colors: number, animated: boolean): SpriteKind => {
  const key = `${colors}:${animated}`;
  let kind = paletteKinds.get(key);
  if (!kind) {
    kind = defineSprite({
      base: QuadBase,
      features: [
        InstancePosition,
        FlatPlacement,
        QuadSize,
        animated ? AnimatedFrames : AtlasFrame,
        TextureColor,
        paletteSwap({colors}),
      ],
    }) as SpriteKind;
    paletteKinds.set(key, kind);
  }
  return kind;
};

/** What {@link loadSpriteSetup} loads: what the sprites show, and the kind and textures that draw it. */
export interface SpriteSetup {
  source: Source;
  kind: SpriteKind;
  textures: Record<string, Texture>;
  /** whether the sprites play an animation: the scene sets the `time` uniform of its sprites */
  animated: boolean;
  /** whether the palette of the art is swapped on the sprites */
  swaps: boolean;
}

/**
 * Loads the texture of the drop and everything the sprites of `settings` need. Whatever it builds is
 * pushed on `owned` as soon as it exists, so the caller releases it, whether this resolves or rejects.
 */
export async function loadSpriteSetup(
  {
    renderer,
    input,
    assets,
    settings,
    palette,
  }: {renderer: WebGPURenderer; input: TryInput; assets: DropAssets; settings: TrySettings; palette?: readonly number[]},
  owned: {dispose(): void}[],
): Promise<SpriteSetup> {
  if (input.kind === 'aseprite-layers' || input.kind === 'layer-files') {
    throw new Error('The sprite and billboard views show no layered art; it is shown as parallax.');
  }
  const textures = new TextureFactory(renderer, ['nearest', 'srgb']);
  const colorMap = await textures.loadAsync(assets.urlOf(input.image.name));
  owned.push(colorMap);

  // the tag, the sequence or the frame the code panel writes, by the same rules
  const choice = spriteChoice(input, settings);
  const json: unknown = 'json' in input ? input.json : undefined;
  let source: Source;
  switch (choice.kind) {
    case 'whole':
      source = {width: choice.width, height: choice.height, frame: (sprite) => sprite.setTexCoords?.(0, 0, 1, 1)};
      break;
    case 'grid': {
      const tileSet = new TileSet(new TextureCoords(0, 0, input.image.width, input.image.height), choice.grid);
      const animations = new FrameBasedAnimations();
      const anim = animations.add('frames', {frameRate: FRAME_RATE}, tileSet);
      source = {width: choice.width, height: choice.height, animations, anim};
      break;
    }
    case 'tag':
    case 'every-frame': {
      const [atlas, , animations] = AsepriteJson.parse(json as AsepriteJsonData);
      const anim = choice.kind === 'tag' ? animations.animId(choice.tag) : animations.add(choice.name, choice.timing, atlas);
      source = {width: choice.width, height: choice.height, animations, anim};
      break;
    }
    case 'sequence': {
      const [atlas] = TexturePackerJson.parse(json as TexturePackerJsonData);
      const animations = new FrameBasedAnimations();
      const anim = animations.add(choice.sequence, {frameRate: FRAME_RATE}, atlas, choice.query);
      source = {width: choice.width, height: choice.height, animations, anim};
      break;
    }
    case 'frame': {
      const [atlas] = TexturePackerJson.parse(json as TexturePackerJsonData);
      const frame = atlas.frame(choice.frame);
      if (!frame) throw new Error(`The atlas has no frame ${choice.frame}.`);
      source = {width: choice.width, height: choice.height, frame: (sprite) => sprite.setFrame?.(frame)};
      break;
    }
  }

  const animated = source.animations !== undefined;
  let animsMap: Texture | undefined;
  if (source.animations) {
    animsMap = source.animations.bakeDataTexture();
    owned.push(animsMap);
  }

  const swaps = palette !== undefined && palette.length > 0 && settings.paletteRow > 0;
  let kind: SpriteKind;
  const spriteTextures: Record<string, Texture> = {colorMap};
  if (animsMap) spriteTextures['animsMap'] = animsMap;
  if (swaps) {
    // row 0 the colours as painted, which the swap matches exactly; the rows below with the hue turned
    const rows = paletteRows(palette, PALETTE_ROWS - 1);
    const paletteMap = textures.update(new DataTexture(new Uint8Array(rows.data.buffer), rows.width, rows.height), 'no-mipmaps');
    owned.push(paletteMap);
    spriteTextures['palette'] = paletteMap;
    kind = paletteKindOf(palette.length, animated);
  } else {
    kind = (animated ? AnimatedSpriteKind : TexturedSpriteKind) as SpriteKind;
  }

  return {source, kind, textures: spriteTextures, animated, swaps};
}

/** Where sprite `i` of `count` stands, given the step and the rise of the art. */
export type SpritePosition = (i: number, count: number, step: number, rise: number) => [x: number, y: number, z: number];

/** Creates the sprites of `settings` on `sprites`, each laid out by `position` and showing what `setup.source` says. */
export function createSprites(
  sprites: FeatureSprites,
  setup: SpriteSetup,
  settings: TrySettings,
  position: SpritePosition,
): void {
  const {source, swaps} = setup;
  const count = PLACEMENTS[settings.placement];
  const step = stepOf(source.width);
  const rise = stepOf(source.height);
  const cycle = source.animations && source.anim !== undefined ? source.animations.animation(source.anim).cycleDuration : 0;
  for (let i = 0; i < count; i++) {
    const sprite = sprites.createSprite() as unknown as SpriteHandle;
    if (count > 1) sprite.setPosition(...position(i, count, step, rise));
    sprite.setSize(source.width, source.height);
    if (source.anim !== undefined) {
      sprite.animId = source.anim;
      if (count > 1) sprite.animOffset = (i / count) * cycle;
    } else {
      source.frame?.(sprite);
    }
    if (swaps) sprite.paletteRow = settings.paletteRow;
  }
}
