import {
  type CameraRig,
  FeatureSprites,
  type FrameBasedAnimations,
  type Stage2D,
  type TextureAtlas,
  type TileSet,
} from '@spearwolf/twopoint5d';
import {Color, type DataTexture, Fog, Object3D, type Texture, type WebGPURenderer} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import {Autopilot} from './Autopilot';
import {Backdrop, type BackdropAssets, ORDER, type Picture} from './Backdrop';
import {Boxer, type Strike, type Wishes} from './Boxer';
import {type Box, boxesMeet} from './boxes';
import {BrawlerKind, type BrawlerSprites, type Figure} from './Figure';
import {HitBoxes} from './HitBoxes';
import {LANE, Officer} from './Officer';
import {Particles} from './Particles';
import type {PierLevel} from './PierLevel';
import {PierMap} from './PierMap';
import {CHECKPOINTS, LIGHTS, MACHINE, SQUADS, START} from './pierScript';
import {Surveillance} from './Surveillance';
import {type Shade, type Thing, Things} from './Things';

export interface FigureSheet {
  texture: Texture;
  animations: FrameBasedAnimations;
  animsMap: DataTexture;
}

export interface BrawlAssets extends BackdropAssets {
  pier: Picture<TileSet<unknown>>;
  props: Picture<TextureAtlas<unknown>>;
  particles: Picture<TextureAtlas>;
  boxer: FigureSheet;
  officer: FigureSheet;
}

/** What the page shows beside the canvas. */
export interface Report {
  health: number;
  downs: number;
  officers: number;
  /** the officer hit last: health left, 0 … 1 */
  opponent: number | undefined;
  /** nobody holds her up: on to the right */
  go: boolean;
  won: boolean;
  rings: number;
}

/** the camera of the projection stands this far from the plane */
export const DISTANCE = 900;

/** where the camera comes closer or backs off, from the first of two places along the pier on */
const SHOTS: readonly {readonly from: number; readonly distance: number}[] = [
  {from: Number.NEGATIVE_INFINITY, distance: DISTANCE},
  {from: 4760, distance: 770},
  {from: 5790, distance: DISTANCE},
  {from: 8900, distance: 1060},
];

/** the middle of the picture above the deck she stands on */
const EYE = 268;
const LOOK_AHEAD = 130;
const RINGS_TO_WIN = 3;
/** a thing on the deck counts as at least this tall for a fist */
const BENDS_DOWN = 170;

const FREEZE: Record<Strike, number> = {jab: 0.05, cross: 0.065, lunge: 0.09, uppercut: 0.13, dive: 0.1};
/** how much of the height of a body a strike lands at */
const LANDS_AT: Record<Strike, number> = {jab: 0.82, cross: 0.8, lunge: 0.78, uppercut: 0.95, dive: 0.93};

/**
 * The game: one pier, one boxer, the harbour police, and the bell at the end. `update()` runs before the
 * stage draws and before the rig steps; `beforeDraw()` once the rig has placed the camera of the frame.
 */
export class Brawl {
  onReport: ((report: Report) => void) | undefined;
  /** a blow of hers has landed on somebody */
  onBlow: (() => void) | undefined;
  reducedMotion = false;

  readonly #level: PierLevel;
  readonly #stage: Stage2D;
  readonly #rig: CameraRig;
  readonly #pier: PierMap;
  readonly #backdrop: Backdrop;
  readonly #things: Things;
  readonly #particles: Particles;
  readonly #surveillance: Surveillance;
  readonly #hitBoxes = new HitBoxes(ORDER.boxes);
  readonly #boxerSprites: BrawlerSprites;
  readonly #officerSprites: BrawlerSprites;
  readonly #officerAnimations: FrameBasedAnimations;
  readonly #boxer: Boxer;
  readonly #autopilot: Autopilot;
  readonly #random = new SeededRandom(2026);
  readonly #fog = new Fog('#f0936b', DISTANCE + 60, 15000);

  /** what the camera follows: never the boxer herself, but a point that stays inside the level */
  readonly #focus = new Object3D();

  readonly #squads: Officer[][] = [];
  #officers: Officer[] = [];
  #alarmed = 0;
  /** the clock of the game: it stands still while a blow lands */
  #now = 0;
  #frozenFor = 0;
  #shakes = 0;
  #shakeStrength = 0;
  #shot = -1;
  #lookAhead = LOOK_AHEAD;
  #ground = 0;
  #checkpoint: number = START.along;
  #downs = 0;
  #rings = 0;
  #wonAt: number | undefined;
  #opponent: Officer | undefined;
  #lastPuff = 0;

  readonly #light = new Color('#ffffff');
  readonly #shades: Shade[] = [];

  constructor(assets: BrawlAssets, level: PierLevel, stage: Stage2D, rig: CameraRig) {
    this.#level = level;
    this.#stage = stage;
    this.#rig = rig;
    const {scene} = stage;

    this.#backdrop = new Backdrop(assets, rig.camera);
    this.#pier = new PierMap(level, assets.pier.frames, assets.pier.texture, rig.camera, ORDER.pier);
    this.#things = new Things(level, assets.props.frames, assets.props.texture);
    this.#particles = new Particles(assets.particles.texture, assets.particles.frames);
    this.#surveillance = new Surveillance(level, ORDER.screens);

    // one kind for everybody; the police turns all the time, so its `flip` goes up with every frame
    this.#boxerSprites = new FeatureSprites(BrawlerKind, {capacity: 1, ...brawlerMaterial(assets.boxer)});
    this.#boxerSprites.renderOrder = ORDER.boxer;
    this.#officerSprites = new FeatureSprites(BrawlerKind, {
      capacity: SQUADS.reduce((sum, {officers}) => sum + officers.length, 0),
      attributeUsage: {dynamic: ['flip', 'color']},
      ...brawlerMaterial(assets.officer),
    });
    this.#officerSprites.renderOrder = ORDER.officers;
    this.#officerAnimations = assets.officer.animations;

    this.#boxer = new Boxer(this.#boxerSprites, assets.boxer.animations, level);
    this.#boxer.onLand = () => this.#particles.fire('dust', this.#boxer.x, this.#boxer.y);
    this.#autopilot = new Autopilot(level);

    scene.fog = this.#fog;
    scene.add(
      this.#backdrop.node,
      this.#pier.node,
      this.#things.shadows,
      this.#things.sprites,
      this.#surveillance.screens,
      this.#officerSprites,
      this.#boxerSprites,
      this.#particles,
      this.#hitBoxes.lines,
      this.#focus,
    );
    this.restart();

    for (const {kind, x, y, sprite} of this.#things.all) {
      if (kind !== 'monitor') continue;
      // the glass of the monitor in the art of `tv`, as shares of its frame
      const {width, height} = sprite;
      this.#surveillance.addScreen(
        x + width * TV_GLASS.x,
        y + height * TV_GLASS.y,
        0.8,
        width * TV_GLASS.width,
        height * TV_GLASS.height,
        ORDER.screens,
      );
    }
  }

  get hasWon(): boolean {
    return this.#wonAt !== undefined;
  }

  /** Seconds since the bell rang. */
  get wonFor(): number {
    return this.#wonAt === undefined ? 0 : this.#now - this.#wonAt;
  }

  set share(share: number) {
    this.#particles.share = share;
  }

  showHitBoxes(on: boolean): void {
    this.#hitBoxes.lines.visible = on;
  }

  anchorAtPivot(on: boolean): void {
    for (const figure of [this.#boxer, ...this.#officers]) figure.anchorAtPivot(on);
  }

  /** From the gate again. */
  restart(): void {
    for (const officer of this.#officers) officer.leave();
    this.#squads.length = 0;
    for (const {officers} of SQUADS) {
      this.#squads.push(
        officers.map((place) => {
          const officer = new Officer(this.#officerSprites, this.#officerAnimations, this.#level, this.#random, place);
          officer.sprite.fade = 1;
          officer.play('idle', this.#now - this.#random.range(0, 2));
          return officer;
        }),
      );
    }
    this.#officers = this.#squads.flat();
    this.#things.reset();
    this.#particles.clearAll();
    this.#backdrop.celebrate(false);
    this.#alarmed = 0;
    this.#downs = this.#rings = 0;
    this.#wonAt = undefined;
    this.#opponent = undefined;
    this.#checkpoint = START.along;
    this.#boxer.health = 100;
    this.#boxer.start(this.#now, START.along, START.deep);
    this.#boxer.sprite.fade = 0;
    this.#ground = 0;
    this.#shot = -1;
    this.#lookAhead = LOOK_AHEAD;
    this.#frame(0);
    this.#tell();
  }

  /** What the autopilot would do now. */
  autopilot(): Wishes {
    return this.#autopilot.steer(this.#now, this.#boxer, this.#officers, this.#things.all);
  }

  update(seconds: number, wishes: Readonly<Wishes>): void {
    // a blow that lands holds the game for a moment, and with it every frame on screen
    const frozen = Math.min(seconds, this.#frozenFor);
    this.#frozenFor -= frozen;
    const step = seconds - frozen;
    this.#now += step;
    this.#shakes = Math.max(0, this.#shakes - seconds);

    if (step > 0 || wishes.punch) {
      this.#boxer.update(this.#now, step, wishes);
      this.#boxer.sprite.fade = Math.min(1, this.#boxer.sprite.fade + step * 2.5);
      this.#raiseAlarm();
      this.#updateOfficers(step);
      this.#judgeBoxer();
      this.#judgeOfficers();
      this.#pickUp();
      this.#saveFromTheSea();
      this.#scuff();
    }
    this.#frame(seconds);
  }

  /** Once the rig has written the camera of this frame, and before the stage is drawn. */
  beforeDraw(seconds: number): void {
    const {camera} = this.#rig;
    if (this.#shakes > 0 && !this.reducedMotion) {
      const strength = this.#shakeStrength * this.#shakes;
      camera.position.x += Math.sin(this.#shakes * 191) * strength;
      camera.position.y += Math.cos(this.#shakes * 157) * strength;
    }

    const night = this.#lightUp(this.#boxer.body.along);
    this.#pier.light(this.#light, night);
    this.#pier.update();
    this.#backdrop.update(this.#now, seconds, camera.position.x, night);

    this.#boxer.draw(this.#now, this.#light);
    this.#boxerSprites.spritePool?.touchVO(this.#boxer.sprite, 'color');
    for (const officer of this.#officers) officer.draw(this.#now, this.#light);
    this.#castShadows();
    this.#things.update(this.#now, this.#shades, this.#light);

    this.#boxerSprites.setUniform('time', this.#now);
    this.#officerSprites.setUniform('time', this.#now);
    this.#boxerSprites.update();
    this.#officerSprites.update();
    this.#particles.step(seconds, camera);
    if (this.#hitBoxes.lines.visible) this.#drawBoxes();
  }

  /** The second picture, drawn before the stage shows it. */
  drawSurveillance(renderer: WebGPURenderer): void {
    this.#surveillance.draw(renderer, this.#now, this.#boxer, this.#officers);
  }

  dispose(): void {
    this.#surveillance.dispose();
    this.#hitBoxes.dispose();
    this.#particles.dispose();
    this.#things.dispose();
    this.#boxerSprites.dispose();
    this.#officerSprites.dispose();
    this.#pier.dispose();
    this.#backdrop.dispose();
    this.#focus.removeFromParent();
  }

  // --- the rules

  /** The squad that holds her up right now. */
  get #holdUp() {
    const index = this.#alarmed - 1;
    const squad = this.#squads[index];
    return squad?.some((officer) => officer.health > 0) ? SQUADS[index] : undefined;
  }

  #raiseAlarm(): void {
    const next = SQUADS[this.#alarmed];
    const {body} = this.#boxer;
    if (next != null && this.#holdUp == null && body.along > next.alarm) {
      for (const officer of this.#squads[this.#alarmed] ?? []) officer.alarm();
      this.#alarmed += 1;
      this.#tell();
    }
    // nobody walks through the machine
    body.along = Math.min(body.along, MACHINE.along - 74);
    const hold = this.#holdUp;
    if (hold != null) body.along = Math.min(hold.to - 30, Math.max(hold.from + 30, body.along));
  }

  #updateOfficers(seconds: number): void {
    const atOnce = this.#alarmed > 1 ? 2 : 1;
    let attacking = this.#officers.filter((officer) => officer.isAttacking).length;
    for (const officer of this.#officers) {
      const attacked = officer.isAttacking;
      officer.update(this.#now, seconds, this.#boxer, attacking < atOnce);
      if (officer.isAttacking && !attacked) attacking += 1;
    }
    this.#officers.forEach((officer, i) => {
      for (const other of this.#officers.slice(i + 1)) officer.makeRoom(other, seconds);
    });
    const gone = this.#officers.filter((officer) => officer.isGone);
    if (gone.length === 0) return;
    for (const officer of gone) officer.leave();
    this.#officers = this.#officers.filter((officer) => !officer.isGone);
    this.#tell();
  }

  /** Her fist: it counts while the key frame of the punch is on screen, and once for everybody it meets. */
  #judgeBoxer(): void {
    const boxer = this.#boxer;
    const {strike, body, facing} = boxer;
    if (strike === undefined || !boxer.showsKeyFrame(this.#now)) return;
    const reach = boxer.reachBox(this.#now);

    for (const officer of this.#officers) {
      if (!officer.canBeHit || boxer.struck.has(officer) || Math.abs(officer.body.deep - body.deep) > LANE + 8) continue;
      const theirs = officer.bodyBox(this.#now);
      if (!boxesMeet(reach, boxer.x, boxer.y, theirs, officer.x, officer.y)) continue;
      boxer.struck.add(officer);
      officer.alarm();
      officer.hurt(this.#now, facing, strike);
      this.#land(strike, officer.x - facing * 14, officer.y + theirs.top * LANDS_AT[strike]);
      this.#opponent = officer;
      if (officer.health <= 0) this.#downs += 1;
      this.onBlow?.();
      this.#tell();
    }

    for (const thing of [...this.#things.all]) {
      if (thing.kind === 'snack' || thing.kind === 'monitor') continue;
      if (boxer.struck.has(thing) || Math.abs(thing.deep - body.deep) > LANE + 14) continue;
      // she bends down to what is lower than her fists
      const {left, right, bottom, top} = thing.box;
      if (!boxesMeet(reach, boxer.x, boxer.y, {left, right, bottom, top: Math.max(top, BENDS_DOWN)}, thing.x, thing.y)) continue;
      boxer.struck.add(thing);
      if (thing.kind === 'machine') this.#ring(thing, strike);
      else this.#smash(thing, strike);
    }
  }

  #judgeOfficers(): void {
    const boxer = this.#boxer;
    if (!boxer.canBeHit) return;
    for (const officer of this.#officers) {
      if (!officer.strikes(this.#now) || Math.abs(officer.body.deep - boxer.body.deep) > LANE) continue;
      const mine = boxer.bodyBox(this.#now);
      if (!boxesMeet(officer.reachBox(this.#now), officer.x, officer.y, mine, boxer.x, boxer.y)) continue;
      officer.struck = true;
      boxer.hurt(this.#now, officer.facing, 11);
      this.#land('cross', boxer.x - officer.facing * 12, boxer.y + mine.top * LANDS_AT.cross);
      this.#tell();
    }
  }

  /** The answer of the world to a blow: a star, sparks, a held breath and a jolt. */
  #land(strike: Strike, x: number, y: number): void {
    this.#particles.fire('impact', x, y);
    this.#particles.fire('sparks', x, y);
    this.#frozenFor = Math.max(this.#frozenFor, FREEZE[strike]);
    this.#shake(strike === 'jab' ? 14 : strike === 'uppercut' ? 46 : 28);
  }

  #shake(strength: number): void {
    this.#shakes = 0.24;
    this.#shakeStrength = strength;
  }

  #smash(thing: Thing, strike: Strike): void {
    const middle = thing.y + thing.box.top / 2;
    this.#land(strike, thing.x, middle);
    this.#particles.fire('splinters', thing.x, middle);
    this.#particles.fire('dust', thing.x, thing.y);
    this.#things.remove(thing);
    if (thing.holdsSnack) this.#things.dropSnack(thing);
  }

  #ring(thing: Thing, strike: Strike): void {
    if (this.hasWon || this.#holdUp != null) return;
    this.#land(strike === 'jab' ? 'cross' : strike, thing.x - thing.box.right * 0.7, thing.y + 170);
    this.#rings += 1;
    if (this.#rings >= RINGS_TO_WIN) {
      this.#wonAt = this.#now;
      this.#boxer.win(this.#now);
      this.#backdrop.celebrate(true);
      this.#particles.celebrate(true, thing.x - 120, thing.y + 620);
    }
    this.#tell();
  }

  #pickUp(): void {
    const {body} = this.#boxer;
    for (const thing of [...this.#things.all]) {
      if (thing.kind !== 'snack' || Math.abs(thing.along - body.along) > 46 || Math.abs(thing.deep - body.deep) > 40) continue;
      this.#boxer.health = Math.min(100, this.#boxer.health + 35);
      this.#particles.fire('sparks', thing.x, thing.y + 50);
      this.#things.remove(thing);
      this.#tell();
    }
  }

  #saveFromTheSea(): void {
    const boxer = this.#boxer;
    const {body} = boxer;
    for (const along of CHECKPOINTS) {
      if (body.grounded && body.along >= along) this.#checkpoint = Math.max(this.#checkpoint, along);
    }
    if (!body.drowned) return;
    this.#particles.fire('splash', boxer.x, boxer.y + 60);
    this.#shake(24);
    boxer.health = Math.max(5, boxer.health - 15);
    boxer.start(this.#now, this.#checkpoint, START.deep);
    boxer.sprite.fade = 0;
    boxer.flash(this.#now);
    this.#tell();
  }

  /** The dust of her soles. */
  #scuff(): void {
    if (this.#boxer.playing !== 'lunge' || this.#now - this.#lastPuff < 0.4) return;
    this.#lastPuff = this.#now;
    this.#particles.fire('dust', this.#boxer.x - this.#boxer.facing * 60, this.#boxer.y);
  }

  // --- the picture

  /** Moves the point the camera follows: ahead of her, above her deck, and never beyond the level. */
  #frame(seconds: number): void {
    const boxer = this.#boxer;
    const {body} = boxer;
    const {width, height} = this.#stage;

    let shot = 0;
    SHOTS.forEach(({from}, i) => {
      if (body.along >= from) shot = i;
    });
    const distance = SHOTS[shot]?.distance ?? DISTANCE;

    this.#lookAhead += (boxer.facing * LOOK_AHEAD - this.#lookAhead) * Math.min(1, seconds * 2.2);
    if (body.grounded) this.#ground = body.height;
    else if (body.height > 0) this.#ground = Math.min(this.#ground, body.height);

    const halfWidth = (width / 2) * (distance / DISTANCE);
    const halfHeight = (height / 2) * (distance / DISTANCE);
    let from = 0;
    let to = this.#level.length;
    const hold = this.#holdUp;
    if (hold != null && hold.to + this.#level.depth / 2 - hold.from >= halfWidth * 2) {
      from = hold.from;
      to = hold.to + this.#level.depth / 2;
    }
    this.#focus.position.set(
      clampToMiddle(boxer.x + this.#lookAhead, from + halfWidth, to - halfWidth),
      Math.max(this.#level.bottom + halfHeight, this.#ground + EYE),
      0,
    );
    this.#focus.updateMatrixWorld();

    if (shot !== this.#shot) {
      // locks on to the point again, from another distance
      const first = this.#shot < 0;
      this.#shot = shot;
      void this.#rig.moveTo(this.#focus, first ? 0 : 1.4, {offset: [0, 0, distance], smooth: 0.16});
    }
  }

  /** The light at a place of the pier, on the figures and in the haze; answers how far the night has come. */
  #lightUp(along: number): number {
    let i = 0;
    while (i < LIGHTS.length - 2 && along > (LIGHTS[i + 1]?.along ?? 0)) i += 1;
    const a = LIGHTS[i];
    const b = LIGHTS[i + 1];
    if (a == null || b == null) return 0;
    const t = Math.min(1, Math.max(0, (along - a.along) / (b.along - a.along)));
    this.#light.set(a.figures).lerp(scratch.set(b.figures), t);
    this.#fog.color.set(a.haze).lerp(scratch.set(b.haze), t);
    return Math.min(1, along / 9000);
  }

  #castShadows(): void {
    this.#shades.length = 0;
    for (const figure of [this.#boxer, ...this.#officers] as Figure[]) {
      const {body, x, playing} = figure;
      const deck = this.#level.deckAt(body.along, body.deep);
      if (deck === undefined || body.height < deck - 40) continue;
      const lies = playing === 'fall';
      this.#shades.push({
        x,
        y: deck + body.deep,
        width: lies ? 260 : 170,
        strength: Math.max(0, 1 - Math.max(0, body.height - deck) / 260) * figure.sprite.fade,
      });
    }
    for (const {kind, x, y, box} of this.#things.all) {
      this.#shades.push({x, y, width: (box.right - box.left) * (kind === 'monitor' ? 0.7 : 1.3), strength: 0.9});
    }
  }

  #drawBoxes(): void {
    const boxes = this.#hitBoxes;
    boxes.begin();
    for (const figure of [this.#boxer, ...this.#officers] as Figure[])
      boxes.add(figure.bodyBox(this.#now), figure.x, figure.y, false);
    const strikes = (figure: Figure, box: Box) => boxes.add(box, figure.x, figure.y, true);
    if (this.#boxer.strike !== undefined && this.#boxer.showsKeyFrame(this.#now))
      strikes(this.#boxer, this.#boxer.reachBox(this.#now));
    for (const officer of this.#officers) {
      if (officer.playing === 'punch' && officer.showsKeyFrame(this.#now)) strikes(officer, officer.reachBox(this.#now));
    }
    boxes.end();
  }

  #tell(): void {
    const opponent = this.#opponent;
    this.onReport?.({
      health: this.#boxer?.health ?? 100,
      downs: this.#downs,
      officers: SQUADS.reduce((sum, {officers}) => sum + officers.length, 0),
      opponent: opponent == null || opponent.health <= 0 ? undefined : opponent.health / opponent.fullHealth,
      go: this.#holdUp == null && !this.hasWon,
      won: this.hasWon,
      rings: this.#rings,
    });
  }
}

/** The glass of the monitor in the frame `tv`: its middle from the foot of the frame, and its size, as shares. */
const TV_GLASS = {x: 0.005, y: 0.729, width: 0.85, height: 0.429} as const;

const scratch = new Color();

const clampToMiddle = (value: number, low: number, high: number): number =>
  low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));

const brawlerMaterial = ({texture, animsMap}: FigureSheet) =>
  ({textures: {colorMap: texture, animsMap}, transparent: true, depthWrite: true, alphaTest: 0.3}) as const;
