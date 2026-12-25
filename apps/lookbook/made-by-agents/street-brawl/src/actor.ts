// A figure out of an Aseprite sheet: one sprite, its animations played by the shader.
import {
  Anchor, AnimatedFrames, animationFrameAt, defineSprite, Fade, FeatureSprites, Flash, FlatPlacement, Flip,
  type FrameBasedAnimations, InstancePosition, PaletteSwap, QuadBase, QuadSize, TextureColor, Visible,
} from '@spearwolf/twopoint5d';
import type {Scene, Texture} from 'three/webgpu';
import type {Body} from './level';

const Figure = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Visible, Fade, Flash],
});
const Recolored = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Visible, Fade, Flash, PaletteSwap],
});

export function createTroupe(
  scene: Scene, colorMap: Texture, animations: FrameBasedAnimations, capacity: number, z: number, palette?: Texture,
) {
  const textures = {colorMap, animsMap: animations.bakeDataTexture()};
  const options = {capacity, transparent: true, depthWrite: false};
  const mesh = palette
    ? new FeatureSprites(Recolored, {...options, textures: {...textures, palette}})
    : new FeatureSprites(Figure, {...options, textures});
  mesh.frustumCulled = false;
  mesh.renderOrder = z;
  scene.add(mesh);
  return {mesh, animations, z};
}
export type Troupe = ReturnType<typeof createTroupe>;

export class Actor implements Body {
  x = 0;
  y = 0;
  prevX = 0;
  prevY = 0;
  vx = 0;
  vy = 0;
  onGround = true;
  facing = 1;
  hp = 1;
  anim = '';
  animTime = 0; // seconds into the current animation, in simulation time
  flash = 0;
  fade = 1;
  private sprite;
  private shown = {anim: '', restarted: false, facing: 0};

  constructor(private troupe: Troupe, first: string) {
    this.sprite = troupe.mesh.createSprite()!;
    this.sprite.setSize(384, 304); // the untrimmed canvas of the sheets
    this.sprite.setAnchorFromPivot(troupe.animations.animation(first).frames[0]!);
    this.play(first);
  }

  play(anim: string, restart = false) {
    if (anim === this.anim && !restart) return;
    this.anim = anim;
    this.animTime = 0;
    this.shown.restarted = true;
  }

  private get info() {
    return this.troupe.animations.animation(this.anim);
  }

  /** A one-shot has played through. */
  get done() {
    return this.animTime >= this.info.duration;
  }

  /** The longest frame of the animation is on screen: that is when a strike lands. */
  get striking() {
    const {durations} = this.info;
    return !!durations && animationFrameAt(this.info, this.animTime) === durations.indexOf(Math.max(...durations));
  }

  place(x: number, y: number) {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.vx = this.vy = 0;
  }

  /** Called at the start of every tick. */
  beginTick(dt: number) {
    this.prevX = this.x;
    this.prevY = this.y;
    this.animTime += dt;
    this.flash = Math.max(0, this.flash - dt * 6);
  }

  draw(alpha: number, now: number) {
    const {sprite, shown, troupe} = this;
    const pool = troupe.mesh.spritePool!;
    const x = this.prevX + (this.x - this.prevX) * alpha;
    const y = this.prevY + (this.y - this.prevY) * alpha;
    sprite.setPosition(Math.round(x), Math.round(y), troupe.z);
    sprite.fade = this.fade;
    sprite.setFlash(1, 1, 1, this.flash);
    if (shown.restarted || shown.anim !== this.anim) {
      sprite.animId = troupe.animations.animId(this.anim);
      sprite.animOffset = this.animTime - now;
      pool.touchVO(sprite, 'anim');
      shown.anim = this.anim;
      shown.restarted = false;
    }
    if (shown.facing !== this.facing) {
      sprite.flipX = this.facing < 0 ? 1 : 0;
      pool.touchVO(sprite, 'flip');
      shown.facing = this.facing;
    }
  }

  set paletteRow(row: number) {
    const sprite = this.sprite as typeof this.sprite & {paletteRow: number};
    sprite.paletteRow = row;
    this.troupe.mesh.spritePool!.touchVO(sprite, 'paletteRow');
  }
}
