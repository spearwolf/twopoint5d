// The sprite view of the Probierstube: the art of a drop as flat sprites on a Stage2D, one unit one
// pixel of the art. It runs the sequence the code panel writes for the same settings — the samples
// under ../code-samples/ show it written out —, with the dropped files where the code fetches.
import {on} from '@spearwolf/eventize';
import {
  AnimatedFrames,
  AnimatedSpriteKind,
  AsepriteJson,
  type AsepriteJsonData,
  AtlasFrame,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  FrameBasedAnimations,
  InstancePosition,
  OnStageUpdateFrame,
  OrthographicProjection,
  paletteSwap,
  QuadBase,
  QuadSize,
  type SpriteKind,
  Stage2D,
  StageRenderer,
  type TextureAtlasFrame,
  TextureColor,
  TextureCoords,
  TextureFactory,
  TexturePackerJson,
  type TexturePackerJsonData,
  TileSet,
  TexturedSpriteKind,
} from '@spearwolf/twopoint5d';
import {Color, DataTexture, type Texture} from 'three/webgpu';
import {paletteRows} from '../palette.js';
import {CLEAR_COLOR, FRAME_RATE, PALETTE_ROWS, PLACEMENTS, spriteChoice, spriteReach, stepOf} from '../tryCode.js';
import type {TryScene, TrySceneBuilder} from './types.js';

/** The setters the builder calls, whichever kind the sprites are of. */
interface SpriteHandle {
  setSize(width: number, height: number): void;
  setPosition(x: number, y: number, z: number): void;
  setTexCoords?(s: number, t: number, u: number, v: number): void;
  setFrame?(frame: TextureAtlasFrame<unknown>): void;
  animId?: number;
  animOffset?: number;
  paletteRow?: number;
}

/** What the sprites show: a frame of their own, or an animation out of an animsMap. */
interface Source {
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

export const spriteScene: TrySceneBuilder = async ({renderer, input, assets, settings, palette, width, height}) => {
  if (input.kind === 'aseprite-layers' || input.kind === 'layer-files') {
    throw new Error('spriteScene: layered art is shown as parallax, not as sprites');
  }
  const owned: {dispose(): void}[] = [];
  try {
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
      const paletteMap = textures.update(
        new DataTexture(new Uint8Array(rows.data.buffer), rows.width, rows.height),
        'no-mipmaps',
      );
      owned.push(paletteMap);
      spriteTextures['palette'] = paletteMap;
      kind = paletteKindOf(palette.length, animated);
    } else {
      kind = (animated ? AnimatedSpriteKind : TexturedSpriteKind) as SpriteKind;
    }

    const reach = spriteReach(source, settings.placement);
    const stage = new Stage2D(
      settings.fit
        ? // every sprite in view: the canvas holds all of them, scaled down where it is smaller
          new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: reach.width, height: reach.height})
        : // one unit of the stage is one pixel of the art
          new OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true}),
    );
    owned.push(stage);
    // the stage clears the canvas every frame, or the frames would pile up
    const stageRenderer = new StageRenderer().setClearColor(new Color(CLEAR_COLOR), 1).add(stage);
    owned.push(stageRenderer);

    const count = PLACEMENTS[settings.placement];
    const sprites = new FeatureSprites(kind, {capacity: count, textures: spriteTextures, transparent: true});
    owned.push(sprites);
    stage.scene.add(sprites);

    const step = stepOf(source.width);
    const rise = stepOf(source.height);
    const cycle = source.animations && source.anim !== undefined ? source.animations.animation(source.anim).cycleDuration : 0;
    for (let i = 0; i < count; i++) {
      const sprite = sprites.createSprite() as unknown as SpriteHandle;
      if (count === 5) sprite.setPosition((i - 2) * step, 0, 0);
      else if (count === 24) sprite.setPosition(((i % 6) - 2.5) * step, (1.5 - Math.floor(i / 6)) * rise, 0);
      sprite.setSize(source.width, source.height);
      if (source.anim !== undefined) {
        sprite.animId = source.anim;
        if (count > 1) sprite.animOffset = (i / count) * cycle;
      } else {
        source.frame?.(sprite);
      }
      if (swaps) sprite.paletteRow = settings.paletteRow;
    }

    const {speed} = settings;
    const unsubscribe = on(stage, OnStageUpdateFrame, ({now}: {now: number}) => {
      if (animated) sprites.setUniform('time', now * speed);
      sprites.update();
    });

    let size = {width, height};
    let frameNo = 0;
    const scene: TryScene = {
      resize(w, h) {
        size = {width: w, height: h};
      },
      renderFrame(r, seconds, deltaTime) {
        stageRenderer.resize(size.width, size.height, r.getPixelRatio());
        stageRenderer.updateFrame(seconds, deltaTime, ++frameNo);
        stageRenderer.renderTo(r);
      },
      dispose() {
        unsubscribe();
        stage.scene.remove(sprites);
        for (const resource of owned.reverse()) resource.dispose();
        owned.length = 0;
      },
    };
    return scene;
  } catch (error) {
    for (const resource of owned.reverse()) resource.dispose();
    throw error;
  }
};
