import {
  Anchor,
  AnimatedFrames,
  animationFrameAt,
  defineSprite,
  Fade,
  type FeatureSpritesOf,
  FlatPlacement,
  Flash,
  Flip,
  type FrameBasedAnimationInfo,
  type FrameBasedAnimations,
  InstancePosition,
  isAsepriteFrameData,
  QuadBase,
  QuadSize,
  type SpriteOf,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import type {Color} from 'three/webgpu';
import {type Box, bodyBox, keyFrameOf, reachBox} from './boxes';
import type {PierLevel} from './PierLevel';
import {Body} from './Body';

/** The one kind of everybody on the pier: the boxer and the police. */
export const BrawlerKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Tint, Flash, Fade],
});

export type BrawlerSprite = SpriteOf<typeof BrawlerKind>;
export type BrawlerSprites = FeatureSpritesOf<typeof BrawlerKind>;

/** Units per pixel of the figure sheets. */
export const FIGURE_SCALE = 0.75;

/** Who stands closer to the front edge is drawn over whoever stands behind: a hair closer to the camera. */
export const zOf = (deep: number): number => (256 - deep) * 0.02;

const FLASH_SECONDS = 0.13;

/** Somebody on the pier: a sprite that plays the tags of its sheet, on a body that stands on the deck. */
export class Figure {
  readonly sprite: BrawlerSprite;
  readonly body: Body;

  /** 1 to the right, as the sheets are drawn, −1 to the left */
  facing: 1 | -1 = 1;

  /** set by the switches of the page */
  static mirrors = true;
  static flashStrength = 1;

  protected readonly level: PierLevel;

  readonly #sprites: BrawlerSprites;
  readonly #animations: FrameBasedAnimations;
  #info: FrameBasedAnimationInfo;
  #startedAt = 0;
  #flashedAt = Number.NEGATIVE_INFINITY;
  /** whether the mesh uploads `flip` in every frame by itself */
  readonly #flipIsDynamic: boolean;

  constructor(sprites: BrawlerSprites, animations: FrameBasedAnimations, level: PierLevel, flipIsDynamic: boolean) {
    const sprite = sprites.createSprite();
    if (sprite == null) throw new Error('Figure: the sprites have no room for another one');
    this.level = level;
    this.sprite = sprite;
    this.body = new Body(level);
    this.#sprites = sprites;
    this.#animations = animations;
    this.#flipIsDynamic = flipIsDynamic;
    this.#info = animations.animation('idle');

    const data = this.#info.frames[0]?.data;
    if (!isAsepriteFrameData(data)) throw new Error('Figure: the sheet is no Aseprite sheet');
    // the untrimmed canvas of the sheet: the same for every frame
    const {w, h} = data.sourceSize ?? data.frame;
    sprite.setSize(w * FIGURE_SCALE, h * FIGURE_SCALE);
    this.anchorAtPivot(true);
    this.play('idle', 0);
  }

  /** On its feet, or — to see what the anchor is good for — by the middle of its canvas. */
  anchorAtPivot(on: boolean): void {
    const frame = this.#animations.animation('idle').frames[0];
    if (on && frame != null) this.sprite.setAnchorFromPivot(frame as Parameters<BrawlerSprite['setAnchorFromPivot']>[0]);
    else this.sprite.setAnchor(0.5, 0.5);
    this.#sprites.spritePool?.touchVO(this.sprite, 'anchor');
  }

  /** The tag on screen. */
  get playing(): string {
    return String(this.#info.name);
  }

  /** Starts a tag from its first frame; a loop that plays already goes on, unless it is told to start over. */
  play(tag: string, now: number, startOver = true): void {
    if (!startOver && this.playing === tag) return;
    this.#info = this.#animations.animation(tag);
    this.#startedAt = now;
    this.sprite.animId = this.#info.id;
    this.sprite.animOffset = -now;
    this.#sprites.spritePool?.touchVO(this.sprite, 'anim');
  }

  /** Whether the one-shot on screen has played: from here on it holds its last frame. */
  isOver(now: number): boolean {
    return now - this.#startedAt >= this.#info.cycleDuration;
  }

  /** Seconds since the one-shot on screen came to its end; below 0 while it plays. */
  heldFor(now: number): number {
    return now - this.#startedAt - this.#info.cycleDuration;
  }

  frameIndex(now: number): number {
    return animationFrameAt(this.#info, Math.max(0, now - this.#startedAt));
  }

  /** Whether the key frame of the tag, the one held longest, is on screen right now. */
  showsKeyFrame(now: number): boolean {
    return this.frameIndex(now) === keyFrameOf(this.#info);
  }

  bodyBox(now: number): Box {
    return bodyBox(this.#info.frames[this.frameIndex(now)], FIGURE_SCALE, this.facing < 0);
  }

  /** How far the strike on screen reaches in this frame. */
  reachBox(now: number): Box {
    return reachBox(this.#info.frames[this.frameIndex(now)], FIGURE_SCALE, this.facing < 0);
  }

  /** How far in front of her a strike reaches at its key frame. */
  reachOf(tag: string): number {
    const info = this.#animations.animation(tag);
    return reachBox(info.frames[keyFrameOf(info)], FIGURE_SCALE, false).right;
  }

  turn(facing: 1 | -1): void {
    this.facing = facing;
  }

  flash(now: number): void {
    this.#flashedAt = now;
  }

  get x(): number {
    return this.level.xOf(this.body.along, this.body.deep);
  }

  get y(): number {
    return this.body.height + this.body.deep;
  }

  /** Writes the sprite of this frame. */
  draw(now: number, light: Color): void {
    const {sprite, body} = this;
    sprite.setPosition(this.x, this.y, zOf(body.deep));
    sprite.setColor(light, 1);

    const flipX = Figure.mirrors && this.facing < 0 ? 1 : 0;
    if (flipX !== sprite.flipX) {
      sprite.flipX = flipX;
      if (!this.#flipIsDynamic) this.#sprites.spritePool?.touchVO(sprite, 'flip');
    }

    const left = 1 - (now - this.#flashedAt) / FLASH_SECONDS;
    sprite.flashAmount = left > 0 && left <= 1 ? left * 0.4 * Figure.flashStrength : 0;
  }

  leave(): void {
    this.#sprites.freeSprite(this.sprite);
  }
}
