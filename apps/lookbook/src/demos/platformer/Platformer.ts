import {OrthographicProjection} from '@spearwolf/twopoint5d';
import {Color, OrthographicCamera, Scene} from 'three/webgpu';
import type {PlatformerAssets} from './assets';
import {Backdrop} from './Backdrop';
import {Bots} from './Bots';
import {Bursts} from './Bursts';
import {Fighter, type FighterInput} from './Fighter';

// the arena, in art pixels; the fighter stays inside the crates at both ends
const ARENA_MIN_X = -1792;
const ARENA_MAX_X = 1792;
const WALL = 260;
// a window lower than this draws the art smaller than one CSS pixel per pixel, so that a fight fits in;
// a higher one shows more of the sky — no pixel of the art is ever larger than a CSS pixel
const VIEW_HEIGHT = 560;
// how far below the street (y = 0) the bottom of the screen lies
const BELOW_STREET = 96;
// the colour of the sky above its layer
const NIGHT = '#12063c';
// the fighter looks ahead: the camera leads her by this much, and follows with this rate
const LOOK_AHEAD = 150;
const FOLLOW = 5;
// a strike that lands stops the fight for a moment, and shakes the camera as it goes on
const HIT_STOP = 0.07;
const SHAKE_TIME = 0.28;
const SHAKE = 14;
// the fighter is left to the autoplay after this many seconds without a key
const AUTOPLAY_AFTER = 6;

/** A small seeded random number generator, so that every load plays the same way. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The street fight: the backdrop, the fighter, the bots and the bursts in one scene, an orthographic
 * camera that draws one art pixel as a whole number of device pixels and follows the fighter, the
 * keyboard, and an autoplay that fights when nobody does.
 */
export class Platformer {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera();
  readonly fighter: Fighter;
  readonly bots: Bots;
  readonly bursts: Bursts;
  readonly backdrop: Backdrop;

  /** Whether the autoplay steers the fighter: from the start, and again when the keys rest. */
  autoplay = true;
  /** Whoever asks for less motion gets no shaken camera. */
  calm = false;
  /** Hears the first strike that reaches a bot — the preview image waits for it. */
  onFirstHit?: () => void;

  #random = seededRandom(70);
  #keys = new Set<string>();
  #pressed = new Set<string>();
  #lastKeyAt = Number.NEGATIVE_INFINITY;
  #input: FighterInput = {move: 0, punch: false, kick: false, flyingKick: false};
  #cameraX = 0;
  #cameraY = 0;
  #viewWidth = 0;
  /** The time of the fight, in seconds: it stands still for a moment when a strike lands. */
  #time = 0;
  #stopped = 0;
  #shakenAt = Number.NEGATIVE_INFINITY;
  // a whole number of device pixels per art pixel, with a frustum whose edges lie on whole art pixels
  readonly #specs = {
    fit: 'cover' as const,
    height: VIEW_HEIGHT,
    maxPixelZoom: 1,
    pixelSnap: true,
    distanceToProjectionPlane: 100,
    near: 1,
    far: 200,
  };
  readonly #projection = new OrthographicProjection('xy|bottom-left', this.#specs);
  #hits = 0;
  // the autoplay pauses between its moves, as a fighter on guard does
  #autoplayWaitUntil = 0;

  constructor(assets: PlatformerAssets) {
    this.scene.background = new Color(NIGHT);
    this.backdrop = new Backdrop({...assets.layers, tiles: assets.tiles}, ARENA_MIN_X, ARENA_MAX_X);
    this.scene.add(this.backdrop);

    this.bots = new Bots(assets.bot, assets.botPalette, {
      count: 7,
      minX: ARENA_MIN_X + WALL,
      maxX: ARENA_MAX_X - WALL,
      random: this.#random,
    });
    this.bots.sprites.position.z = 0;
    this.scene.add(this.bots.sprites);

    this.fighter = new Fighter(assets.fighter);
    this.fighter.x = 0;
    // in front of the bots
    this.fighter.sprites.position.z = 1;
    this.scene.add(this.fighter.sprites);

    this.bursts = new Bursts(assets.bursts);
    this.bursts.sprites.position.z = 2;
    this.scene.add(this.bursts.sprites);

    this.#cameraX = this.fighter.x;
  }

  /** The keys of the page: ←/→ run, ↑ or space a flying kick, K a kick, J a punch. */
  readonly onKeyDown = (event: KeyboardEvent) => {
    const key = keyOf(event);
    if (key === undefined) return;
    event.preventDefault();
    if (!this.#keys.has(key)) this.#pressed.add(key);
    this.#keys.add(key);
    this.#lastKeyAt = performance.now() / 1000;
    this.autoplay = false;
  };

  readonly onKeyUp = (event: KeyboardEvent) => {
    const key = keyOf(event);
    if (key !== undefined) this.#keys.delete(key);
  };

  /** Fits the view to a display of `width` × `height` CSS pixels drawn at `pixelRatio`. */
  resize(width: number, height: number, pixelRatio: number): void {
    // the zoom is rounded to whole device pixels: at a ratio like 1.5 the bound has to be one of them
    this.#specs.maxPixelZoom = Math.max(1, Math.floor(pixelRatio)) / pixelRatio;
    this.#projection.updateViewRect(width, height, pixelRatio);
    // the camera stays as it is until the first resize with an area
    if (this.#projection.getViewRect().width === 0) return;
    this.#projection.updateCamera(this.camera);
    const view = this.#projection.getViewRect();
    this.#viewWidth = view.width;
    // the bottom edge of the frustum lies Math.floor(height / 2) art pixels below the camera: a
    // camera that many pixels above it puts the street BELOW_STREET art pixels above that edge
    this.#cameraY = Math.floor(view.height / 2) - BELOW_STREET;
  }

  /** Both kinds stand on the pivot of their sheets, or — to see what `Anchor` does — on their middles. */
  set anchorAtPivot(on: boolean) {
    this.fighter.anchorAtPivot = on;
    this.bots.anchorAtPivot = on;
  }

  update(deltaTime: number): void {
    // the fight stops while a strike sinks in, and nothing in it notices
    const dt = this.#stopped > 0 ? 0 : deltaTime;
    this.#stopped = Math.max(0, this.#stopped - deltaTime);
    this.#time += dt;
    const now = this.#time;

    if (!this.autoplay && this.#keys.size === 0 && performance.now() / 1000 - this.#lastKeyAt > AUTOPLAY_AFTER) {
      this.autoplay = true;
    }
    const input = this.autoplay ? this.#autoplayInput(now) : this.#keyboardInput();

    const {fighter, bots, bursts} = this;
    if (fighter.update(now, dt, input, ARENA_MIN_X + WALL, ARENA_MAX_X - WALL)) bursts.add('dust', fighter.x, 22, now);

    const strike = fighter.strikeBox(now);
    if (strike !== undefined) {
      const hits = bots.strike(strike, fighter.dir, now);
      // the star bursts where the tip of the strike meets the bot
      const tip = fighter.dir > 0 ? strike.right : strike.left;
      for (const {x} of hits) bursts.add('burst', (tip + x) / 2, fighter.y + 130, now);
      if (hits.length > 0) {
        this.#stopped = HIT_STOP;
        this.#shakenAt = now;
        if (this.#hits++ === 0) this.onFirstHit?.();
      }
    }
    bots.update(now, dt, fighter);
    bursts.update(now);

    // the camera leads the fighter and stops at the walls of the arena
    const halfView = this.#viewWidth / 2;
    const target = Math.min(ARENA_MAX_X - halfView, Math.max(ARENA_MIN_X + halfView, fighter.x + fighter.dir * LOOK_AHEAD));
    this.#cameraX += (target - this.#cameraX) * Math.min(1, dt * FOLLOW);
    if (halfView * 2 >= ARENA_MAX_X - ARENA_MIN_X) this.#cameraX = (ARENA_MIN_X + ARENA_MAX_X) / 2;
    // whole art pixels: nothing shimmers as it scrolls
    const cameraX = Math.round(this.#cameraX);
    const shaken = this.calm ? 0 : Math.max(0, 1 - (now - this.#shakenAt) / SHAKE_TIME) * SHAKE;
    this.camera.position.x = cameraX + Math.round(Math.sin(now * 90) * shaken);
    this.camera.position.y = this.#cameraY + Math.round(Math.cos(now * 70) * shaken * 0.6);
    this.backdrop.update(this.camera.position.x, this.#viewWidth);
  }

  #keyboardInput(): FighterInput {
    const input = this.#input;
    input.move = (this.#keys.has('right') ? 1 : 0) - (this.#keys.has('left') ? 1 : 0);
    input.punch = this.#pressed.has('punch');
    input.kick = this.#pressed.has('kick');
    input.flyingKick = this.#pressed.has('jump');
    this.#pressed.clear();
    return input;
  }

  // runs up to the nearest bot, turns to face it and strikes — a flying kick from further off, since it
  // carries her forward, and a punch now and then
  #autoplayInput(now: number): FighterInput {
    const input = this.#input;
    input.move = 0;
    input.punch = false;
    input.kick = false;
    input.flyingKick = false;
    const {fighter, bots} = this;
    if (now < this.#autoplayWaitUntil || fighter.action === 'hit') return input;

    let nearest: number | undefined;
    for (const bot of bots.bots) {
      if (!bots.isAlive(bot) || bot.sprite.fade < 1) continue;
      const dx = bot.x - fighter.x;
      if (nearest === undefined || Math.abs(dx) < Math.abs(nearest)) nearest = dx;
    }
    if (nearest === undefined) return input;

    const distance = Math.abs(nearest);
    const facing = Math.sign(nearest) === fighter.dir;
    if (distance > 440 || !facing) {
      input.move = Math.sign(nearest);
    } else if (distance > 250) {
      input.flyingKick = true;
      this.#autoplayWaitUntil = now + 0.9 + this.#random() * 0.4;
    } else if (distance > 170) {
      input.move = Math.sign(nearest);
    } else {
      input.punch = this.#random() < 0.4;
      input.kick = !input.punch;
      this.#autoplayWaitUntil = now + 0.5 + this.#random() * 0.4;
    }
    return input;
  }

  dispose(): void {
    this.fighter.dispose();
    this.bots.dispose();
    this.bursts.dispose();
    this.backdrop.dispose();
  }
}

function keyOf(event: KeyboardEvent): 'left' | 'right' | 'jump' | 'kick' | 'punch' | undefined {
  switch (event.code) {
    case 'ArrowLeft':
    case 'KeyA':
      return 'left';
    case 'ArrowRight':
    case 'KeyD':
      return 'right';
    case 'ArrowUp':
    case 'Space':
    case 'KeyW':
      return 'jump';
    case 'KeyK':
      return 'kick';
    case 'KeyJ':
      return 'punch';
    default:
      return undefined;
  }
}
