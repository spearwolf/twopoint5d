// The critters of the landing page as sprites, for the two scenes that show a horde of them: over the
// whole page (horde.ts) and in the comic panel (comicPanel.ts). One sprite sheet, five colours by palette
// swap, a shadow under each; where they run is worked out by hordeTracks.ts. A critter that is hit breaks
// up with the Glitch of the library and hops in anew.
//
// The places are CSS pixels, `y` down, as hordeTracks.ts has them; the sprites stand in `group` with `y`
// negated, one unit to a pixel.
import {
  AtlasFrame,
  animationFrameAt,
  defineSprite,
  FeatureSprites,
  FlatPlacement,
  Flip,
  type FrameBasedAnimationInfo,
  Glitch,
  gridBase,
  InstancePosition,
  paletteSwap,
  QuadBase,
  QuadSize,
  type SpriteOf,
  type TextureAtlasFrame,
  TextureColor,
  TextureStore,
  Tint,
} from '@spearwolf/twopoint5d';
import {DataTexture, Group, NearestFilter, RGBAFormat, SRGBColorSpace, type Texture, UnsignedByteType} from 'three/webgpu';
import assetsUrl from '~demos/utils/assetsUrl';
import type {DemoParts} from '~demos/utils/demoParts';
import {SeededRandom} from '~demos/utils/seededRandom';
import {
  type CritterPlace,
  critterAt,
  GLITCH_SECONDS,
  glitchAfter,
  type Hopper,
  hopFrame,
  reenter,
  runPhase,
  type ShadowLook,
  shadowOf,
  stroll,
} from './hordeTracks.js';

/** The critter's canvas, 32 × 32 pixels of the art. */
export const CRITTER = 32;
/** The shadow: a dark ellipse 24 × 6 pixels of the art on the ground, under the feet a pixel down. */
export const SHADOW = {width: 24, height: 6, below: 1} as const;

// the five colours, critter-palette.png rows 0 … 4
const COLORS = 5;

// seeded, so the horde is the same on every visit
const SEED = 7;

// the critters standing under reduced motion blink in this many groups, this many seconds apart
const BLINK_GROUPS = 6;
const BLINK_STEP = 0.45;

// a critter that was hit stays away for this many seconds after it broke up, drawn anew for every hit
const AWAY = {min: 0.2, max: 1.2} as const;
// how far beside a critter a pointer still hits it, in px: it is small, it moves, and a finger is wide
const REACH = {mouse: 4, touch: 12} as const;

// critters and shadows are pixels opaque or clear, drawn in order without depth: the shadows first.
// The shadows blend by their opacity
const CUT_OUT = {transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.5} as const;
const BLENDED = {transparent: true, depthTest: false, depthWrite: false, alphaTest: 0.01} as const;

const CritterKind = defineSprite({
  // a row of vertices for each of the eight bands of the glitch
  base: gridBase({columns: 1, rows: 8}),
  features: [InstancePosition, FlatPlacement, QuadSize, AtlasFrame, TextureColor, Flip, paletteSwap({colors: 10}), Glitch],
});

const ShadowKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, TextureColor, Tint],
});

type Critter = SpriteOf<typeof CritterKind>;
type Shadow = SpriteOf<typeof ShadowKind>;

/** What the critters are drawn with. */
export type CritterArt = {
  sheet: Texture;
  palette: Texture;
  shadow: Texture;
  hop: FrameBasedAnimationInfo;
  wobble: FrameBasedAnimationInfo;
  blink: FrameBasedAnimationInfo;
};

/** The shadow's ellipse, black, opaque inside and clear outside, one texel per pixel of the art. */
function shadowTexture(): DataTexture {
  const {width, height} = SHADOW;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x + 0.5 - width / 2) / (width / 2);
      const dy = (y + 0.5 - height / 2) / (height / 2);
      data[(y * width + x) * 4 + 3] = dx * dx + dy * dy <= 1 ? 0xff : 0;
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Loads the sheet and the palette of the critters; `parts` keeps what it built. */
export async function loadCritterArt(
  parts: DemoParts,
  renderer: ConstructorParameters<typeof TextureStore>[0],
): Promise<CritterArt> {
  const store = parts.keep(new TextureStore(renderer));
  store.parse(
    {
      defaultTextureClasses: ['nearest', 'srgb'],
      items: {critter: {atlasUrl: 'critter.json', atlasAdapter: 'aseprite'}, palette: {imageUrl: 'critter-palette.png'}},
    },
    {baseUrl: assetsUrl('landing/')},
  );
  const shadow = shadowTexture();
  parts.onDispose(() => shadow.dispose());
  const [[sheet, animations], palette] = await Promise.all([
    store.getAsync('critter', ['texture', 'frameBasedAnimations']),
    store.getAsync('palette', 'texture'),
  ]);
  const [hop, wobble, blink] = (['hop', 'wobble', 'blink'] as const).map((tag) => animations.animation(tag)) as [
    FrameBasedAnimationInfo,
    FrameBasedAnimationInfo,
    FrameBasedAnimationInfo,
  ];
  return {sheet, palette, shadow, hop, wobble, blink};
}

/** An even number of whole pixels near `size`: a sprite centred on a whole pixel keeps its edges on the grid. */
const evenPixels = (size: number): number => 2 * Math.max(1, Math.round(size / 2));

/** The two meshes critters are drawn with at a whole `zoom`, the shadows first; `parts` keeps them, `group` shows them. */
export function critterMeshes(parts: DemoParts, art: CritterArt, group: Group, capacity: number, zoom = 1) {
  const shadows = parts.keep(
    new FeatureSprites(ShadowKind, {
      capacity,
      grow: true,
      attributeUsage: {dynamic: ['size', 'color']},
      textures: {colorMap: art.shadow},
      ...BLENDED,
    }),
  );
  shadows.name = 'shadows';
  const critters = parts.keep(
    new FeatureSprites(CritterKind, {
      capacity,
      grow: true,
      attributeUsage: {dynamic: ['texCoords', 'flip']},
      // the position is the middle of the bottom edge: the pivot of the sheet, where the feet stand
      baseArgs: [0.5, 0.5, 0, 0.5],
      textures: {colorMap: art.sheet, palette: art.palette},
      // the bands of the glitch four pixels of the art high, slipping by up to a dozen
      uniforms: {glitchHeight: CRITTER * zoom, glitchShift: 12 * zoom, glitchRate: 20},
      ...CUT_OUT,
    }),
  );
  critters.name = 'critters';
  shadows.renderOrder = 0;
  critters.renderOrder = 1;
  group.add(shadows, critters);
  return {shadows, critters};
}

/** Whether a pointer at (`x`, `y`) is on a critter of `size` px whose feet are at (`feetX`, `feetY`). */
export function isOnCritter(x: number, y: number, feetX: number, feetY: number, size: number, touch: boolean): boolean {
  const room = touch ? REACH.touch : REACH.mouse;
  const above = feetY - y;
  return Math.abs(feetX - x) <= size / 2 + room && above >= -room && above <= size + room;
}

/** A critter of the horde. */
export type Member = {
  hopper: Hopper;
  blinkAt: number;
  sprite: Critter;
  shadow: Shadow;
  frame?: TextureAtlasFrame<unknown>;
  /** since when it breaks up, and when it is back; not set for a whole critter */
  hit?: {at: number; backAt: number};
};

/** A horde of critters in {@link CritterCrowd.group}, one pixel of the art to a CSS pixel. */
export class CritterCrowd {
  readonly group = new Group();
  readonly #art: CritterArt;
  readonly #meshes: ReturnType<typeof critterMeshes>;
  readonly #away = new SeededRandom(SEED);
  #members: Member[] = [];
  // the time of the last pose: what is on the screen, and so what a pointer hits
  #posedAt = 0;
  readonly #at: CritterPlace = {x: 0, y: 0, air: 0, facingLeft: false};
  readonly #look: ShadowLook = {scale: 0, opacity: 0};

  /** `capacity` is the critters to start with; a horde that gets larger makes room for more. */
  constructor(parts: DemoParts, art: CritterArt, capacity: number) {
    this.#art = art;
    this.#meshes = critterMeshes(parts, art, this.group, Math.max(1, capacity));
  }

  /** Lets a horde in, in place of the one before; those last in `hoppers` are drawn in front. */
  enter(hoppers: readonly Hopper[]): void {
    const {critters, shadows} = this.#meshes;
    for (const {sprite, shadow} of this.#members) {
      critters.spritePool!.freeVO(sprite);
      shadows.spritePool!.freeVO(shadow);
    }
    // The critters blink in a few groups rather than each on its own: standing, the scene draws only
    // when a blink changes a frame, and a blink of its own for each would change one in nearly every frame
    const random = new SeededRandom(SEED);
    this.#members = hoppers.map((hopper) => {
      const sprite = critters.createSprite()!;
      sprite.setSize(CRITTER, CRITTER);
      sprite.paletteRow = Math.floor(random.range(0, COLORS));
      const blinkAt = BLINK_STEP * Math.floor(random.range(0, BLINK_GROUPS));
      return {hopper, blinkAt, sprite, shadow: shadows.createSprite()!};
    });
  }

  /**
   * Puts every critter where it is `now`: hopping with motion, standing and blinking without. One that
   * was hit breaks up where it was, and hops in anew; without motion it is gone at once and back in its
   * place. Answers whether a frame or a glitch changed.
   */
  pose(now: number, motion: boolean): boolean {
    const at = this.#at;
    const look = this.#look;
    const {hop, blink} = this.#art;
    let changed = false;
    this.#posedAt = now;
    for (const critter of this.#members) {
      const {hopper} = critter;
      if (critter.hit && now >= critter.hit.backAt) {
        critter.hit = undefined;
        if (motion) reenter(hopper, now);
      }
      const {hit} = critter;
      const {track, start} = hopper;
      const run = motion ? stroll(hopper, hit?.at ?? now) : start;
      const glitch = hit ? (motion ? glitchAfter(now - hit.at) : 1) : 0;
      critterAt(track, runPhase(track, run), at);
      // without motion the critter stands on the ground line under where its run would lift it
      const ground = at.y + track.height * at.air;
      const air = motion ? at.air : 0;
      const feet = motion ? at.y : ground;
      const frame = motion ? hop.frames[hopFrame(run)]! : blink.frames[animationFrameAt(blink, now + critter.blinkAt)]!;
      const {sprite, shadow} = critter;
      sprite.setPosition(Math.round(at.x), -Math.round(feet), 0);
      if (frame !== critter.frame) {
        critter.frame = frame;
        sprite.setFrame(frame);
        changed = true;
      }
      if (glitch !== sprite.glitch) {
        sprite.glitch = glitch;
        changed = true;
      }
      sprite.flipX = at.facingLeft ? 1 : 0;
      shadowOf(air, look);
      shadow.setSize(evenPixels(SHADOW.width * look.scale), evenPixels(SHADOW.height * look.scale));
      shadow.setPosition(Math.round(at.x), -(Math.round(ground) + SHADOW.below), 0);
      shadow.a = look.opacity * (1 - glitch);
    }
    this.#meshes.critters.setUniform('time', now);
    return changed;
  }

  /** The whole critter in front of all others under a pointer at (`x`, `y`) of the group. */
  memberAt(x: number, y: number, touch: boolean): Member | undefined {
    // the last drawn is in front
    for (let i = this.#members.length - 1; i >= 0; i--) {
      const {hit, sprite} = this.#members[i]!;
      if (!hit && isOnCritter(x, y, sprite.x, -sprite.y, CRITTER, touch)) return this.#members[i];
    }
    return undefined;
  }

  breakUp(critter: Member): void {
    critter.hit ??= this.hitNow();
  }

  /** A hit at the time of the last pose. */
  hitNow(): NonNullable<Member['hit']> {
    return {at: this.#posedAt, backAt: this.#posedAt + GLITCH_SECONDS + this.#away.range(AWAY.min, AWAY.max)};
  }

  /** Uploads what {@link pose} wrote, before the frame is drawn. */
  update(): void {
    this.#meshes.critters.update();
    this.#meshes.shadows.update();
  }
}
