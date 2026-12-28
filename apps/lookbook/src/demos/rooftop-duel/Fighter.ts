import {
  Anchor,
  AnimatedFrames,
  animationFrameAt,
  defineSprite,
  Fade,
  FeatureSprites,
  type FeatureSpritesOf,
  Flash,
  FlatPlacement,
  Flip,
  type FrameBasedAnimationInfo,
  type FrameBasedAnimations,
  InstancePosition,
  isAsepriteFrameData,
  QuadBase,
  QuadSize,
  ReflectionPass,
  type SpriteOf,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import type {FighterSheet} from './assets';
import {BLOWS, FELLING, type Flight, type Strike, type Wishes} from './moves';
import {ORDER} from './order';
import {BOUNDS, ROOFS, roofAt} from './plan';
import type {Storm} from './Storm';

const FighterKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Tint, Flash, Fade],
});

export interface FighterTraits extends Flight {
  readonly name: string;
  /** metres to a pixel of the sheet */
  readonly scale: number;
  readonly dash: number;
  readonly power: number;
  /** how far a blow sends this body */
  readonly give: number;
}

export const KITE: FighterTraits = {
  name: 'Kite',
  scale: 0.00285,
  speed: 3.5,
  jump: 6.5,
  gravity: 17.5,
  sail: 14,
  dash: 8.5,
  power: 1,
  give: 1.1,
};

export const ANVIL: FighterTraits = {
  name: 'Anvil',
  scale: 0.00318,
  speed: 3,
  jump: 6.5,
  gravity: 17.5,
  // the heavier body, but what a coat
  sail: 12.5,
  dash: 7,
  power: 1.2,
  give: 0.85,
};

export const HEALTH = 100;
const STRIKES: ReadonlySet<string> = new Set<Strike>(['jab', 'cross', 'uppercut', 'kick', 'airkick']);
/** how long before the end of a move the next one can be asked for */
const EAGER = 0.28;
/** under the street one is lost */
const LOST = -5.5;

type State = 'free' | 'strike' | 'air' | 'dash' | 'hurt' | 'thrown' | 'down' | 'getup' | 'win';

/** One of the two: a sprite that shows the tags of its sheet, a body the storm pushes. */
export class Fighter {
  readonly sprites: FeatureSpritesOf<typeof FighterKind>;
  readonly traits: FighterTraits;

  x = 0;
  y = 0;
  speedX = 0;
  speedY = 0;
  /** 1 to the right, as the sheets are drawn */
  facing: 1 | -1 = 1;
  health = HEALTH;
  /** a blow counts once */
  hasStruck = false;
  /** cannot be hit until then */
  safeUntil = 0;

  onLand: (() => void) | undefined;
  onFall: (() => void) | undefined;

  readonly #sprite: SpriteOf<typeof FighterKind>;
  readonly #animations: FrameBasedAnimations;
  readonly #size: {width: number; height: number};
  readonly #pivot: {x: number; y: number};
  #info: FrameBasedAnimationInfo;
  #startedAt = 0;
  #state: State = 'free';
  #strike: Strike | undefined;
  #wanted: {punch: number; kick: number} = {punch: -9, kick: -9};
  #chain = 0;
  #flashedAt = -9;
  #dashedAt = -9;
  #bob = 1;

  constructor(sheet: FighterSheet, traits: FighterTraits) {
    this.traits = traits;
    this.#animations = sheet.animations;
    this.#info = sheet.animations.animation('idle');
    this.sprites = new FeatureSprites(FighterKind, {
      capacity: 1,
      textures: {colorMap: sheet.texture, animsMap: sheet.animsMap},
      attributeUsage: {dynamic: ['anim', 'flip', 'quadSize', 'color']},
      transparent: true,
      // the puddles show both of them
      passes: [ReflectionPass],
      uniforms: {reflectionColor: [0.75, 0.85, 0.95, 0.9]},
    });
    this.sprites.renderOrder = ORDER.fighters;

    const first = this.#info.frames[0];
    const data = first?.data;
    if (first == null || !isAsepriteFrameData(data) || data.sourceSize == null)
      throw new Error(`Fighter: the sheet of ${traits.name} is no trimmed Aseprite sheet`);
    const pivot = data.slices['pivot']?.pivot;
    if (pivot == null) throw new Error(`Fighter: the sheet of ${traits.name} has no pivot`);
    this.#size = {width: data.sourceSize.w, height: data.sourceSize.h};
    this.#pivot = pivot;
    const sprite = this.sprites.createSprite();
    if (sprite == null) throw new Error('Fighter: no room for the sprite');
    this.#sprite = sprite;
    sprite.setAnchor(pivot.x / this.#size.width, pivot.y / this.#size.height);
  }

  get playing(): string {
    return String(this.#info.name);
  }

  get isInAir(): boolean {
    return this.y > 0.001 || this.speedY > 0 || roofAt(this.x) === undefined;
  }

  get isFree(): boolean {
    return this.#state === 'free';
  }

  get isDown(): boolean {
    return this.#state === 'thrown' || this.#state === 'down' || this.#state === 'getup';
  }

  get isLost(): boolean {
    return this.y < LOST;
  }

  canBeHit(now: number): boolean {
    return now > this.safeUntil && !this.isDown && this.#state !== 'win';
  }

  /** The strike whose longest frame is on screen: this is when it lands. */
  strikeAt(now: number): Strike | undefined {
    if (this.#strike === undefined || this.hasStruck) return undefined;
    const {durations} = this.#info;
    const key = durations == null ? 0 : durations.indexOf(Math.max(...durations));
    return this.#frameAt(now) === key ? this.#strike : undefined;
  }

  /** How far before the feet the strike on screen reaches, out of the trim of its frame. */
  reachAt(now: number): number {
    const data = this.#info.frames[this.#frameAt(now)]?.data;
    if (!isAsepriteFrameData(data) || data.spriteSourceSize == null) return 0;
    const {x, w} = data.spriteSourceSize;
    return (x + w - this.#pivot.x) * this.traits.scale;
  }

  /** Where the sheet ties cloth on in the frame on screen: the slice `tie-0` or `tie-1`, in the world. */
  tie(at: 0 | 1, now: number, out: {x: number; y: number}): void {
    const data = this.#info.frames[this.#frameAt(now)]?.data;
    const bounds = isAsepriteFrameData(data) ? data.slices[`tie-${at}`]?.bounds : undefined;
    if (bounds == null) throw new Error(`Fighter: the sheet of ${this.traits.name} has no slice "tie-${at}"`);
    out.x = this.x + (bounds.x - this.#pivot.x) * this.traits.scale * this.facing;
    out.y = this.y + (this.#pivot.y - bounds.y) * this.traits.scale * this.#bob;
  }

  /** On its feet at `x`, whole again. */
  stand(now: number, x: number, facing: 1 | -1): void {
    this.x = x;
    this.y = this.speedX = this.speedY = 0;
    this.facing = facing;
    this.health = HEALTH;
    this.safeUntil = 0;
    this.#go('free', 'idle', now);
  }

  /** Back from the street: dropped onto the nearer roof. */
  comeBack(now: number): void {
    const [near, far] = ROOFS;
    const isNear = Math.abs(this.x - near.right) < Math.abs(this.x - far.left);
    this.x = isNear ? near.right - 1.6 : far.left + 1.6;
    this.y = 4.2;
    this.speedX = this.speedY = 0;
    this.safeUntil = now + 1.6;
    this.#go('air', 'fall', now);
  }

  win(now: number): void {
    this.speedX = 0;
    this.#go('win', 'win', now);
  }

  /** Takes a blow that comes along `way`, `force` times as hard as in still air. */
  hurt(now: number, strike: Strike, way: 1 | -1, force: number, power: number): void {
    const {damage, push, lift} = BLOWS[strike];
    const {give} = this.traits;
    this.health = Math.max(0, this.health - damage * force * power);
    this.facing = way === 1 ? -1 : 1;
    this.speedX = way * push * force * give;
    this.#flashedAt = now;
    const isFelled = this.health <= 0 || lift > 3 || force >= FELLING || this.isInAir;
    if (isFelled) {
      this.speedY = Math.max(3.2, lift * give * (0.7 + 0.3 * force));
      this.y = Math.max(this.y, 0.01);
      // whoever lies in the air takes more room than whoever stands
      this.x += way * 0.3;
      this.#go('thrown', 'thrown', now);
    } else this.#go('hurt', strike === 'cross' || strike === 'kick' ? 'doubled' : 'hurt', now);
  }

  update(now: number, seconds: number, wishes: Readonly<Wishes>, foeX: number, storm: Storm): void {
    if (wishes.punch) this.#wanted.punch = now;
    if (wishes.kick) this.#wanted.kick = now;
    const {traits} = this;
    const age = now - this.#startedAt;
    const isOver = age >= this.#info.cycleDuration;
    const push = storm.pushAt(this.x, 0);

    switch (this.#state) {
      case 'free':
        this.facing = foeX >= this.x ? 1 : -1;
        // on the feet a gust is a hand on the shoulder: slower against it, faster with it
        this.speedX = wishes.way * traits.speed * (1 + 0.35 * push * wishes.way) + push * 0.35 * Math.abs(wishes.way);
        this.#show(wishes.way === 0 ? 'idle' : 'walk', now);
        if (wishes.jump) this.#jump(now, wishes.way);
        else if (wishes.dash && now - this.#dashedAt > 0.55) {
          this.#dashedAt = now;
          this.speedX = (wishes.way || this.facing) * traits.dash;
          this.#go('dash', 'dash', now);
          if (this.speedX * this.facing < 0) this.facing = this.facing === 1 ? -1 : 1;
        } else this.#strikeIfWanted(now, 0);
        break;

      case 'dash':
        this.speedX *= Math.exp(-3.2 * seconds);
        this.speedX += push * traits.sail * 0.5 * seconds;
        if (wishes.jump) this.#jump(now, Math.sign(this.speedX));
        else if (now - this.#wanted.kick < EAGER || now - this.#wanted.punch < EAGER) this.#strikeIfWanted(now, 1);
        else if (isOver) this.#go('free', 'idle', now);
        break;

      case 'air':
        // here the storm has it all: with it the street is no obstacle, against it a jump stands still
        this.speedX += push * traits.sail * seconds;
        this.speedX += wishes.way * 3.5 * seconds;
        this.#show(this.speedY > 2.2 ? 'rise' : this.speedY > -2.4 ? 'tuck' : 'fall', now);
        if (now - this.#wanted.punch < EAGER || now - this.#wanted.kick < EAGER) {
          this.#go('strike', 'airkick', now, 'airkick');
          this.speedX += this.facing * 1.4;
        }
        break;

      case 'strike':
        if (this.isInAir) this.speedX += push * traits.sail * seconds;
        else this.speedX *= Math.exp(-7 * seconds);
        if (this.#strike === 'airkick') break;
        if (isOver) {
          const isChained = this.#strike === 'jab' || this.#strike === 'cross';
          if (!(isChained && this.#strikeIfWanted(now, this.#chain + 1))) this.#go('free', 'idle', now);
        }
        break;

      case 'hurt':
        this.speedX *= Math.exp(-5 * seconds);
        if (isOver) this.#go('free', 'idle', now);
        break;

      case 'thrown':
        this.speedX += push * traits.sail * 0.7 * seconds;
        break;

      case 'down':
        this.speedX *= Math.exp(-6 * seconds);
        if (this.health > 0 && age > 0.55) this.#go('getup', 'getup', now);
        break;

      case 'getup':
        this.speedX = 0;
        if (isOver) {
          this.safeUntil = now + 0.5;
          this.#go('free', 'idle', now);
        }
        break;

      case 'win':
        this.speedX = 0;
        break;
    }
    this.#move(now, seconds);
  }

  /** Writes the sprite of this frame. */
  draw(now: number, flashShare: number): void {
    const sprite = this.#sprite;
    const {scale} = this.traits;
    // two drawings make the guard: between them the body sinks and rises by a squeeze of the picture
    if (this.playing === 'idle') {
      const {cycleDuration} = this.#info;
      const turn = (((now - this.#startedAt) % cycleDuration) + cycleDuration) % cycleDuration;
      const half = cycleDuration / 2;
      const t = (turn % half) / half;
      this.#bob = turn < half ? 1 - 0.045 * t * t : 1 + 0.045 * (1 - 4 * t * (1 - t));
    } else this.#bob = 1;
    sprite.setSize(this.#size.width * scale, this.#size.height * scale * this.#bob);
    sprite.setPosition(this.x, this.y, 0);
    sprite.setFlip(this.facing < 0 ? 1 : 0, 0);
    sprite.fade = now < this.safeUntil && Math.floor(now * 14) % 2 === 0 ? 0.45 : 1;
    const flash = 1 - (now - this.#flashedAt) / 0.12;
    // for two frames of the drawing the one who is hit is printed in the signal ink alone
    sprite.setFlash(1, 0.07, 0.03, flash > 0 && flash <= 1 ? 0.7 * flashShare : 0);
    this.sprites.setUniform('time', now);
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.dispose();
  }

  #frameAt(now: number): number {
    return animationFrameAt(this.#info, Math.max(0, now - this.#startedAt));
  }

  #jump(now: number, way: number): void {
    this.speedX = way * this.traits.speed + this.speedX * 0.25;
    this.speedY = this.traits.jump;
    this.y = 0.01;
    this.#go('air', 'rise', now);
  }

  #strikeIfWanted(now: number, chain: number): boolean {
    if (now - this.#wanted.kick < EAGER) {
      this.speedX += this.facing * 0.8;
      this.#go('strike', 'kick', now, 'kick');
      return true;
    }
    if (now - this.#wanted.punch < EAGER && chain < 3) {
      const strike = (['jab', 'cross', 'uppercut'] as const)[chain] ?? 'jab';
      this.#chain = chain;
      this.speedX += this.facing * (chain === 0 ? 0.9 : 1.9);
      this.#go('strike', strike, now, strike);
      return true;
    }
    return false;
  }

  #move(now: number, seconds: number): void {
    const wasInAir = this.isInAir;
    if (wasInAir) this.speedY -= this.traits.gravity * seconds;
    const from = roofAt(this.x);
    this.x = Math.max(BOUNDS.left, Math.min(BOUNDS.right, this.x + this.speedX * seconds));
    this.y += this.speedY * seconds;
    const roof = roofAt(this.x);
    // below the roof there is a wall, and no way back into the house
    if (this.y < -0.05 && roof !== undefined && from === undefined) {
      this.x = this.speedX > 0 ? roof.left - 0.01 : roof.right + 0.01;
      this.speedX *= -0.2;
    }
    if (roof === undefined) {
      if (!wasInAir && this.#state !== 'thrown' && !this.isDown) this.#go('air', 'fall', now);
      return;
    }
    if (this.y > 0 || this.speedY > 0 || this.y < -0.6) return;
    this.y = this.speedY = 0;
    if (!wasInAir) return;
    this.onLand?.();
    if (this.#state === 'thrown') {
      this.speedX *= 0.5;
      this.onFall?.();
      this.#go('down', 'down', now);
    } else if (this.#state === 'air' || this.#strike === 'airkick') {
      this.speedX *= 0.3;
      this.#go('hurt', 'land', now);
    }
  }

  #go(state: State, tag: string, now: number, strike?: Strike): void {
    this.#state = state;
    this.#strike = STRIKES.has(tag) ? strike : undefined;
    this.hasStruck = false;
    if (strike !== undefined) this.#wanted = {punch: -9, kick: -9};
    this.#show(tag, now, true);
  }

  /** Starts a tag; the one on screen goes on, unless it is told to start over. */
  #show(tag: string, now: number, startOver = false): void {
    if (!startOver && this.playing === tag) return;
    this.#info = this.#animations.animation(tag);
    this.#startedAt = now;
    this.#sprite.animId = this.#info.id;
    this.#sprite.animOffset = -now;
  }
}
