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
  PaletteSwap,
  QuadBase,
  QuadSize,
  type SpriteOf,
  type TextureAtlasFrame,
  TextureColor,
  type FeatureSpritesOf,
} from '@spearwolf/twopoint5d';
import type {Texture} from 'three/webgpu';
import type {Sheet} from './assets';
import type {Fighter} from './Fighter';
import {asepriteData, type Box, emptyBox, frameBox, frontOf, heldFrame, overlaps, placeBox} from './hitBoxes';

/**
 * The bots: one sheet in white, drawn in acid, cyan and magenta by `PaletteSwap` — each bot names its
 * row of `bot-palette.png` —, turned by `Flip`, standing on the pivot of the sheet by `Anchor`. A kick
 * flashes them white (`Flash`), the broken fade out and the new ones fade in (`Fade`).
 */
export const BotKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Anchor, AnimatedFrames, TextureColor, Flip, PaletteSwap, Fade, Flash],
});

type BotSprite = SpriteOf<typeof BotKind>;

type State = 'roll' | 'attack' | 'hit' | 'die' | 'gone';

export interface Bot {
  sprite: BotSprite;
  state: State;
  x: number;
  dir: number;
  speed: number;
  /** The patrol: it rolls between these two and turns. */
  minX: number;
  maxX: number;
  /** The palette row, 1 acid, 2 cyan, 3 magenta. */
  row: number;
  stateStart: number;
  stateEnds: number;
  /** The fighter was hit by this attack already. */
  landed: boolean;
  nextAttack: number;
  flashAt: number;
  /** A fade from `from` to `to`, begun at `start`: out when it died, in when it came. */
  fade: {from: number; to: number; start: number};
  anim: string;
}

const ROLL_SPEED = [90, 150] as const;
// it sees the fighter this far off and rolls her way
const SIGHT = 480;
const ATTACK_COOLDOWN = 1.1;
// half the width of its body, without its arms
const BODY_HALF = 50;
// the kick throws it back while it reels
const THROWN_BACK = 620;
const FLASH_TIME = 0.25;
// the wreck lies this long on the last frame of "die", then fades
const LIE_STILL = 0.6;
const FADE_TIME = 0.7;
// gone this long before a new one fades in
const RESPAWN_AFTER = 1.2;

export interface BotsOptions {
  count: number;
  minX: number;
  maxX: number;
  random: () => number;
}

export class Bots {
  readonly sprites: FeatureSpritesOf<typeof BotKind>;
  readonly bots: Bot[] = [];

  /** Off draws every bot in the white of the sheet, row 0 of the palette. */
  paletteSwap = true;
  /** Off leaves every bot facing right — they roll left backwards. */
  flip = true;

  #sheet: Sheet;
  #random: () => number;
  #minX: number;
  #maxX: number;
  #body: Box;
  #claw: Box;
  #attackWindow: [number, number];
  #hits: Bot[] = [];
  #box = emptyBox();
  #fighterBox = emptyBox();
  #rollFrame: TextureAtlasFrame<unknown>;

  constructor(sheet: Sheet, palette: Texture, {count, minX, maxX, random}: BotsOptions) {
    this.#sheet = sheet;
    this.#random = random;
    this.#minX = minX;
    this.#maxX = maxX;

    this.sprites = new FeatureSprites(BotKind, {
      capacity: count,
      textures: {colorMap: sheet.colorMap, animsMap: sheet.animsMap, palette},
      uniforms: {time: 0},
      // a fade between 0 and 1 blends
      transparent: true,
      // the bots turn every few seconds, and the flip of every one is written each frame
      attributeUsage: {dynamic: ['flip']},
    });

    // the first frame it rolls in
    const roll = sheet.anim('roll').frames[0]!;
    this.#rollFrame = roll;
    this.#body = {...frameBox(roll), left: -BODY_HALF, right: BODY_HALF};
    // the held strike of the attack: its front is what the claw reaches
    const attack = heldFrame(sheet.anim('attack'));
    this.#claw = frontOf(frameBox(attack.frame));
    this.#attackWindow = attack.window;

    const {w, h} = asepriteData(roll).sourceSize!;
    for (let i = 0; i < count; i++) {
      const sprite = this.sprites.createSprite()!;
      sprite.setSize(w, h);
      sprite.setAnchorFromPivot(roll);
      const span = (maxX - minX) / count;
      const bot: Bot = {
        sprite,
        state: 'roll',
        x: 0,
        dir: 1,
        speed: 0,
        minX: 0,
        maxX: 0,
        row: 1 + (i % 3),
        stateStart: 0,
        stateEnds: 0,
        landed: false,
        nextAttack: 0,
        flashAt: Number.NEGATIVE_INFINITY,
        fade: {from: 1, to: 1, start: 0},
        anim: '',
      };
      this.#patrol(bot, minX + span * (i + 0.5), 0);
      this.bots.push(bot);
    }
  }

  /** On, every bot stands on the pivot of the sheet; off, on the middle of its canvas. */
  set anchorAtPivot(on: boolean) {
    for (const {sprite} of this.bots) {
      if (on) sprite.setAnchorFromPivot(this.#rollFrame);
      else sprite.setAnchor(0.5, 0.5);
    }
    // `anchor` is static: one mark for every sprite of the mesh
    this.sprites.geometry?.touch('anchor');
  }

  /** The bots a fighter can fight: rolling or swinging their claws. */
  isAlive(bot: Bot): boolean {
    return bot.state === 'roll' || bot.state === 'attack';
  }

  /** A strike of the fighter: every bot it reaches is hit. Answers those, in an array it uses again. */
  strike(box: Box, fromDir: number, now: number): readonly Bot[] {
    const hits = this.#hits;
    hits.length = 0;
    for (const bot of this.bots) {
      if (!this.isAlive(bot) || !overlaps(box, placeBox(this.#body, bot.x, 0, bot.dir, this.#box))) continue;
      hits.push(bot);
      bot.dir = -fromDir;
      bot.flashAt = now;
      this.#start(bot, 'hit', now);
    }
    return hits;
  }

  update(now: number, dt: number, fighter: Fighter): void {
    const fighterBox = this.#fighterBox;
    Object.assign(fighterBox, fighter.bodyBox);

    for (const bot of this.bots) {
      const {sprite} = bot;
      const t = now - bot.stateStart;

      switch (bot.state) {
        case 'roll': {
          const dx = fighter.x - bot.x;
          if (Math.abs(dx) < SIGHT && fighter.action !== 'hit') {
            // face the fighter and close in; swing once she is within reach of the claw
            bot.dir = Math.sign(dx) || bot.dir;
            const inReach = overlaps(placeBox(this.#claw, bot.x, 0, bot.dir, this.#box), fighterBox);
            if (inReach && now >= bot.nextAttack) {
              bot.landed = false;
              this.#start(bot, 'attack', now);
            } else if (!inReach) {
              bot.x += bot.dir * bot.speed * dt;
            }
          } else {
            bot.x += bot.dir * bot.speed * dt;
            if (bot.x < bot.minX) bot.dir = 1;
            if (bot.x > bot.maxX) bot.dir = -1;
          }
          this.#loop(bot, 'roll', now);
          break;
        }
        case 'attack': {
          const [from, to] = this.#attackWindow;
          if (!bot.landed && t >= from && t < to) {
            if (overlaps(placeBox(this.#claw, bot.x, 0, bot.dir, this.#box), fighterBox)) {
              bot.landed = fighter.hurt(now, bot.dir);
            }
          }
          if (now >= bot.stateEnds) {
            bot.nextAttack = now + ATTACK_COOLDOWN;
            bot.state = 'roll';
          }
          break;
        }
        case 'hit':
          bot.x -= bot.dir * THROWN_BACK * dt * (1 - t / (bot.stateEnds - bot.stateStart));
          // the hit plays once, then the fall: two one-shots in a row
          if (now >= bot.stateEnds) this.#start(bot, 'die', now);
          break;
        case 'die':
          // "die" holds its last frame — the bot on its back — for a moment, then fades out
          if (now >= bot.stateEnds + LIE_STILL) {
            bot.fade = {from: 1, to: 0, start: now};
            bot.state = 'gone';
            bot.stateStart = now;
          }
          break;
        case 'gone':
          if (t >= FADE_TIME + RESPAWN_AFTER) this.#respawn(bot, now, fighter.x);
          break;
      }
      bot.x = Math.min(this.#maxX, Math.max(this.#minX, bot.x));

      sprite.setPosition(Math.round(bot.x), 0);
      sprite.flipX = this.flip && bot.dir < 0 ? 1 : 0;
      sprite.setFlash(1, 1, 1, Math.max(0, 1 - (now - bot.flashAt) / FLASH_TIME));
      // `fade` is dynamic, as `flash` is: both upload with every update()
      const {from, to, start} = bot.fade;
      sprite.fade = from + (to - from) * Math.min(1, (now - start) / FADE_TIME);

      // `paletteRow` is static: a write marks the sprite for the next upload
      const row = this.paletteSwap ? bot.row : 0;
      if (sprite.paletteRow !== row) {
        sprite.paletteRow = row;
        this.sprites.spritePool?.touchVO(sprite, 'paletteRow');
      }
    }

    this.sprites.setUniform('time', now);
    this.sprites.update();
  }

  // a new bot in another colour, away from the fighter, fading in where it rolls
  #respawn(bot: Bot, now: number, fighterX: number): void {
    let x = fighterX;
    for (let tries = 0; tries < 8 && Math.abs(x - fighterX) < 700; tries++) {
      x = this.#minX + 150 + this.#random() * (this.#maxX - this.#minX - 300);
    }
    bot.row = 1 + ((bot.row + Math.floor(this.#random() * 2)) % 3);
    bot.flashAt = Number.NEGATIVE_INFINITY;
    bot.fade = {from: 0, to: 1, start: now};
    bot.nextAttack = now + FADE_TIME + ATTACK_COOLDOWN;
    this.#patrol(bot, x, now);
  }

  #patrol(bot: Bot, x: number, now: number): void {
    const range = 160 + this.#random() * 260;
    bot.x = x;
    bot.minX = x - range;
    bot.maxX = x + range;
    bot.dir = this.#random() < 0.5 ? -1 : 1;
    bot.speed = ROLL_SPEED[0] + this.#random() * (ROLL_SPEED[1] - ROLL_SPEED[0]);
    bot.state = 'roll';
    bot.stateStart = now;
    bot.anim = '';
    // the bots roll out of step
    this.#play(bot, 'roll', now - this.#random());
  }

  // a one-shot from now on, held on its last frame after `cycleDuration`
  #start(bot: Bot, state: 'attack' | 'hit' | 'die', now: number): void {
    bot.state = state;
    bot.stateStart = now;
    bot.stateEnds = now + this.#sheet.anim(state).cycleDuration;
    this.#play(bot, state, now);
  }

  #loop(bot: Bot, name: 'roll', now: number): void {
    if (bot.anim !== name) this.#play(bot, name, now);
  }

  #play(bot: Bot, name: string, now: number): void {
    bot.anim = name;
    bot.sprite.animId = this.#sheet.anim(name).id;
    bot.sprite.animOffset = -now;
    this.sprites.spritePool?.touchVO(bot.sprite, 'anim');
  }

  dispose(): void {
    this.sprites.dispose();
  }
}
