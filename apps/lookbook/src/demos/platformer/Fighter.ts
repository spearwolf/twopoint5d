import {
  Anchor,
  AnimatedFrames,
  defineSprite,
  Fade,
  FeatureSprites,
  FlatPlacement,
  Flash,
  Flip,
  InstancePosition,
  QuadBase,
  QuadSize,
  type SpriteOf,
  type TextureAtlasFrame,
  TextureColor,
  type FeatureSpritesOf,
} from '@spearwolf/twopoint5d';
import type {Sheet} from './assets';
import {asepriteData, type Box, emptyBox, frameBox, frontOf, type HeldFrame, heldFrame, placeBox} from './hitBoxes';

/**
 * The fighter: the frames come out of the animsMap (`AnimatedFrames`), `Flip` turns her to face where
 * she runs, `Anchor` keeps her feet on her position whatever the trimmed frame measures, and `Flash`
 * lights her up when a claw lands. The after-images of a flying kick are sprites of the same kind,
 * `Flash`ed in one colour from edge to edge and thinned out by `Fade`.
 */
export const FighterKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, Flash, Fade],
});

type FighterSprite = SpriteOf<typeof FighterKind>;

/** What the keyboard or the autoplay asks of the fighter this frame. */
export interface FighterInput {
  /** -1 runs left, 1 runs right, 0 stands. */
  move: number;
  /** Pressed since the last frame. */
  punch: boolean;
  kick: boolean;
  flyingKick: boolean;
}

type Strike = 'punch' | 'kick' | 'flying-kick';
type Action = 'idle' | 'run' | Strike | 'hit';

const RUN_SPEED = 380;
// the flying kick carries her forward and up between its first frame, the crouch, and its last, the
// landing: the sheet draws every frame at the height of the ground
const FLY_SPEED = 620;
const FLY_HEIGHT = 130;
const FLY_TAKE_OFF = 0.08;
const FLY_LANDING = 0.1;
// a hit pushes her back, and the flash fades within
const KNOCK_BACK = 260;
const FLASH_TIME = 0.3;
// half the width of her body, without what flies behind it
const BODY_HALF = 44;
// the after-images of the flying kick: how far each lags behind the one before, in seconds, and its colour
const GHOST_LAG = 0.045;
const GHOSTS = [
  {color: [0.1, 0.89, 1], fade: 0.35},
  {color: [1, 0.17, 0.82], fade: 0.5},
  {color: [1, 0.83, 0], fade: 0.7},
] as const;

const isStrike = (action: Action): action is Strike => action === 'punch' || action === 'kick' || action === 'flying-kick';

export class Fighter {
  readonly sprites: FeatureSpritesOf<typeof FighterKind>;
  readonly sprite: FighterSprite;

  x = 0;
  /** How high her feet are above the street. */
  y = 0;
  /** 1 faces right — the way the sheet draws her —, -1 left. */
  dir = 1;
  action: Action = 'idle';
  /** Off leaves her facing right — she runs left backwards. */
  flip = true;

  #sheet: Sheet;
  #anim = '';
  #actionStart = 0;
  #actionEnds = 0;
  #hurtAt = Number.NEGATIVE_INFINITY;
  #flipped = false;
  #ghosts: {sprite: FighterSprite; lag: number; fade: number}[] = [];
  /** Where she was, frame by frame: what the after-images follow. */
  #trail: {at: number; x: number; y: number}[] = [];
  #idle: TextureAtlasFrame<unknown>;

  // the reach of each strike is the part of its held key frame in front of her feet: the pixels
  // of the stretched arm or leg, read from the sheet
  #body: Box;
  #strikes: Record<Strike, {reach: Box; window: [number, number]}>;
  #bodyBox = emptyBox();
  #strikeBox = emptyBox();

  constructor(sheet: Sheet) {
    this.#sheet = sheet;
    this.sprites = new FeatureSprites(FighterKind, {
      capacity: 1 + GHOSTS.length,
      textures: {colorMap: sheet.colorMap, animsMap: sheet.animsMap},
      uniforms: {time: 0},
      transparent: true,
    });

    // the quad stands for the untrimmed canvas, the trim shift fits each frame into it
    const idle = sheet.anim('idle').frames[0]!;
    this.#idle = idle;
    const {w, h} = asepriteData(idle).sourceSize!;
    const create = () => {
      const sprite = this.sprites.createSprite()!;
      sprite.setSize(w, h);
      // the slice "pivot" marks the pixel under her feet
      sprite.setAnchorFromPivot(idle);
      return sprite;
    };
    // the after-images first, the furthest behind of all: the sprites of a mesh are drawn in this order
    for (const [i, {color, fade}] of GHOSTS.entries()) {
      const sprite = create();
      sprite.setFlash(color[0], color[1], color[2], 1);
      sprite.fade = 0;
      this.#ghosts.push({sprite, lag: (GHOSTS.length - i) * GHOST_LAG, fade});
    }
    this.sprite = create();

    const body = frameBox(idle);
    this.#body = {...body, left: -BODY_HALF, right: BODY_HALF};
    // what the held key frame of a kick reaches, read out of the frames the animation plays
    const strike = ({frame, window}: HeldFrame) => ({reach: frontOf(frameBox(frame)), window});
    this.#strikes = {
      punch: strike(heldFrame(sheet.anim('punch'))),
      kick: strike(heldFrame(sheet.anim('kick'))),
      'flying-kick': strike(heldFrame(sheet.anim('flying-kick'))),
    };
  }

  /**
   * On, the pivot of the sheet stands on her position: her feet. Off, the middle of the canvas does,
   * the default of `Anchor` — and she sinks into the street up to her belt.
   */
  set anchorAtPivot(on: boolean) {
    if (on) this.sprite.setAnchorFromPivot(this.#idle);
    else this.sprite.setAnchor(0.5, 0.5);
    // `anchor` is static: mark the change
    this.sprites.spritePool?.touchVO(this.sprite, 'anchor');
  }

  /** Where her body is, in the world: what a claw has to reach. */
  get bodyBox(): Box {
    return placeBox(this.#body, this.x, this.y, this.dir, this.#bodyBox);
  }

  /** Where her strike reaches while its held key frame is on screen, else `undefined`. */
  strikeBox(now: number): Box | undefined {
    if (!isStrike(this.action)) return undefined;
    const {reach, window} = this.#strikes[this.action];
    const t = now - this.#actionStart;
    if (t < window[0] || t >= window[1]) return undefined;
    return placeBox(reach, this.x, this.y, this.dir, this.#strikeBox);
  }

  get isStriking(): boolean {
    return isStrike(this.action);
  }

  /** A claw landed: the hit animation, a flash and a step back. A strike in progress wins. */
  hurt(now: number, fromDir: number): boolean {
    if (this.isStriking || this.action === 'hit') return false;
    this.dir = -fromDir;
    this.#hurtAt = now;
    this.#start('hit', now);
    return true;
  }

  /** @returns whether she landed in this frame */
  update(now: number, dt: number, input: FighterInput, minX: number, maxX: number): boolean {
    // a one-shot runs to its end, then she is free again
    if (this.action !== 'idle' && this.action !== 'run' && now >= this.#actionEnds) this.action = 'idle';

    if (this.action === 'idle' || this.action === 'run') {
      if (input.flyingKick) {
        this.#start('flying-kick', now);
      } else if (input.kick) {
        this.#start('kick', now);
      } else if (input.punch) {
        this.#start('punch', now);
      } else if (input.move !== 0) {
        this.dir = Math.sign(input.move);
        this.x += this.dir * RUN_SPEED * dt;
        this.#loop('run', now);
      } else {
        this.#loop('idle', now);
      }
    }

    const t = now - this.#actionStart;
    const wasInTheAir = this.y > 0;
    // 0 at the take-off, 1 at the landing
    const flight = (t - FLY_TAKE_OFF) / (this.#actionEnds - this.#actionStart - FLY_LANDING - FLY_TAKE_OFF);
    this.y = 0;
    if (this.action === 'flying-kick' && flight > 0 && flight < 1) {
      this.x += this.dir * FLY_SPEED * dt;
      this.y = FLY_HEIGHT * 4 * flight * (1 - flight);
    } else if (this.action === 'hit') {
      this.x -= this.dir * KNOCK_BACK * dt;
    }
    this.x = Math.min(maxX, Math.max(minX, this.x));

    const {sprite} = this;
    // whole pixels: the art stays on the pixel grid of the camera
    sprite.setPosition(Math.round(this.x), Math.round(this.y));

    // `flip` is a static attribute: a turn is marked for the next upload
    const flipped = this.flip && this.dir < 0;
    if (flipped !== this.#flipped) {
      this.#flipped = flipped;
      sprite.flipX = flipped ? 1 : 0;
      this.sprites.spritePool?.touchVO(sprite, 'flip');
    }
    this.#haunt(now, flight);

    // a white flash that fades out — `flash` is dynamic and uploads every frame
    sprite.setFlash(1, 0.85, 0.8, Math.max(0, 1 - (now - this.#hurtAt) / FLASH_TIME));

    this.sprites.setUniform('time', now);
    this.sprites.update();
    return wasInTheAir && this.y === 0;
  }

  // the after-images of a flying kick: where she was a moment ago, in the frame she showed then
  #haunt(now: number, flight: number): void {
    const trail = this.#trail;
    trail.push({at: now, x: this.x, y: this.y});
    while (trail.length > 1 && trail[1]!.at < now - (GHOSTS.length + 1) * GHOST_LAG) trail.shift();

    // they come and go within a fifth of the flight
    const strength = this.action === 'flying-kick' ? Math.min(1, Math.max(0, Math.min(flight, 1 - flight) * 5)) : 0;
    for (const {sprite, lag, fade} of this.#ghosts) {
      sprite.fade = fade * strength;
      if (strength === 0) continue;
      const then = trail.find(({at}) => at >= now - lag)!;
      sprite.setPosition(Math.round(then.x), Math.round(then.y));
      sprite.animId = this.sprite.animId;
      sprite.animOffset = this.sprite.animOffset - lag;
      sprite.flipX = this.sprite.flipX;
      this.sprites.spritePool?.touchVO(sprite, 'anim', 'flip');
    }
  }

  // a one-shot from now on: `animOffset = -now` starts it at its first frame, and after
  // `cycleDuration` it holds its last until another takes its place
  #start(action: Strike | 'hit', now: number): void {
    this.action = action;
    this.#actionStart = now;
    this.#actionEnds = now + this.#sheet.anim(action).cycleDuration;
    this.#play(action, now);
  }

  // a loop or a ping-pong goes on as it is; only a change of the animation restarts it
  #loop(action: 'idle' | 'run', now: number): void {
    this.action = action;
    if (this.#anim !== action) this.#play(action, now);
  }

  #play(name: string, now: number): void {
    this.#anim = name;
    this.sprite.animId = this.#sheet.anim(name).id;
    this.sprite.animOffset = -now;
    // `anim` is static: mark the change for the next update()
    this.sprites.spritePool?.touchVO(this.sprite, 'anim');
  }

  dispose(): void {
    this.sprites.dispose();
  }
}
