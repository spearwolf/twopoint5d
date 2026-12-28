import {
  AtlasFrame,
  defineSprite,
  Fade,
  FeatureSprites,
  type FeatureSpritesOf,
  FlatPlacement,
  InstancePosition,
  prepareSpriteFrame,
  type PreparedSpriteFrame,
  QuadBase,
  QuadSize,
  Rotation,
  type SpriteOf,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {SeededRandom} from '../utils/seededRandom';
import type {Atlas} from './assets';
import {ORDER} from './order';
import {roofAt} from './plan';
import type {Storm} from './Storm';

const FlyerKind = defineSprite({
  base: QuadBase,
  features: [InstancePosition, FlatPlacement, QuadSize, Rotation, AtlasFrame, TextureColor, Tint, Fade],
});

const PAPERS = 26;
const STEAM = 30;
/** half the width of the air they fly in, around the camera */
const REACH = 11;
const VENTS = [
  {x: 1.75, y: 1.25, z: -2.75},
  {x: -3.6, y: 0.5, z: -2.8},
  {x: 11.4, y: 2.2, z: -2.95},
] as const;

interface Flyer {
  readonly sprite: SpriteOf<typeof FlyerKind>;
  readonly isSteam: boolean;
  size: number;
  aspect: number;
  speedX: number;
  speedY: number;
  spin: number;
  age: number;
  life: number;
  /** each finds a gust a little stronger or weaker than its neighbour */
  readonly light: number;
}

/** Loose paper and the steam of the vents: what the page moves itself, by the gust `gustAt()` answers. */
export class Flyers {
  readonly sprites: FeatureSpritesOf<typeof FlyerKind>;
  readonly #storm: Storm;
  readonly #random = new SeededRandom(21);
  readonly #frames: Record<'paper' | 'steam', PreparedSpriteFrame[]>;
  readonly #aspect = new Map<PreparedSpriteFrame, number>();
  readonly #flyers: Flyer[] = [];

  constructor({frames, texture: colorMap}: Atlas, storm: Storm) {
    this.#storm = storm;
    const prepare = (names: string[]) =>
      names.map((name) => {
        const frame = frames.frame(name);
        if (frame == null) throw new Error(`Flyers: the atlas has no "${name}"`);
        const prepared = prepareSpriteFrame(frame);
        this.#aspect.set(prepared, frame.coords.width / frame.coords.height);
        return prepared;
      });
    this.#frames = {
      paper: prepare(['paper-0', 'paper-1', 'paper-0', 'paper-1', 'paper-2']),
      steam: prepare(['steam-0', 'steam-1']),
    };
    this.sprites = new FeatureSprites(FlyerKind, {
      capacity: PAPERS + STEAM,
      textures: {colorMap},
      transparent: true,
      depthWrite: false,
      attributeUsage: {dynamic: ['quadSize', 'texCoords']},
    });
    this.sprites.renderOrder = ORDER.flyers;
    for (let i = 0; i < PAPERS + STEAM; i++) {
      const sprite = this.sprites.createSprite();
      if (sprite == null) break;
      const flyer = {
        sprite,
        isSteam: i >= PAPERS,
        size: 0,
        aspect: 1,
        speedX: 0,
        speedY: 0,
        spin: 0,
        age: 0,
        life: 1,
        light: this.#random.range(0.7, 1.3),
      };
      this.#flyers.push(flyer);
      this.#start(flyer, 0, true);
    }
  }

  update(seconds: number, cameraX: number): void {
    const storm = this.#storm;
    for (const flyer of this.#flyers) {
      const {sprite, isSteam, light} = flyer;
      flyer.age += seconds;
      const {x, y, z} = sprite;
      const gust = storm.gustAt(x, z);
      const wind = storm.strength * (1.5 + 11 * gust) * light;

      if (isSteam) {
        // steam rises by itself and is torn off sideways
        flyer.speedX += (storm.wind.x * wind * 0.75 - flyer.speedX) * Math.min(1, seconds * 5);
        flyer.speedY = 0.9 - 0.5 * gust * storm.strength;
        const t = flyer.age / flyer.life;
        const size = flyer.size * (0.5 + 1.5 * t);
        sprite.setSize(size * flyer.aspect * (1 + 0.5 * gust * storm.strength), size);
        sprite.fade = 0.5 * Math.min(1, t * 6) * Math.min(1, (1 - t) * 1.6);
      } else {
        // paper lies until a gust lifts it, and comes down behind it
        const isDown = y <= groundAt(x) + 0.05;
        const lift = gust * storm.strength * light;
        flyer.speedX += (storm.wind.x * wind - flyer.speedX) * Math.min(1, seconds * (isDown ? (lift > 0.25 ? 4 : 0) : 2.4));
        if (isDown && lift < 0.25) flyer.speedX *= Math.max(0, 1 - seconds * 9);
        flyer.speedY += (lift > 0.25 ? 9 * lift - 1.6 : -2.2) * seconds + Math.sin(flyer.age * 5 * light) * seconds * 3;
        flyer.speedY = Math.max(-1.7, Math.min(2.6, flyer.speedY));
        flyer.spin = isDown && lift < 0.25 ? 0 : (2 + 7 * lift) * (light > 1 ? 1 : -1);
        sprite.fade = Math.min(1, flyer.age * 2);
      }
      const nextX = x + flyer.speedX * seconds;
      const nextY = y + flyer.speedY * seconds;
      const ground = isSteam ? Number.NEGATIVE_INFINITY : groundAt(nextX) + 0.05;
      sprite.setPosition(nextX, Math.max(ground, nextY), z + storm.wind.z * wind * seconds * (isSteam ? 0.1 : 0.04));
      if (nextY < ground) flyer.speedY = 0;
      sprite.rotation += flyer.spin * seconds;

      if (flyer.age > flyer.life || (!isSteam && (Math.abs(nextX - cameraX) > REACH || nextY < -5 || nextY > 7)))
        this.#start(flyer, cameraX, false);
    }
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.dispose();
  }

  #start(flyer: Flyer, cameraX: number, isFirst: boolean): void {
    const random = this.#random;
    const {sprite, isSteam} = flyer;
    flyer.age = isFirst && isSteam ? random.range(0, 2) : 0;
    flyer.speedX = flyer.speedY = 0;
    if (isSteam) {
      const vent = VENTS[Math.floor(random.next() * VENTS.length)]!;
      flyer.life = random.range(1.4, 2.6);
      flyer.size = random.range(0.25, 0.5);
      flyer.spin = random.range(-0.3, 0.3);
      sprite.setPosition(vent.x + random.range(-0.1, 0.1), vent.y, vent.z + random.range(0, 0.2));
      const wisp = this.#frames.steam[random.next() < 0.6 ? 1 : 0]!;
      sprite.setPreparedFrame(wisp);
      flyer.aspect = this.#aspect.get(wisp) ?? 1;
      sprite.rotation = random.range(-0.4, 0.4);
      sprite.setColorValues(0.42, 0.56, 0.64, 1);
      return;
    }
    // new paper comes in upwind of the picture
    const x = isFirst
      ? cameraX + random.range(-REACH, REACH)
      : cameraX - Math.sign(this.#storm.wind.x) * random.range(REACH * 0.7, REACH * 0.98);
    const z = random.range(-2.6, 1.2);
    const height = isFirst ? 0 : random.range(0.4, 3.6);
    const frame = this.#frames.paper[Math.floor(random.next() * this.#frames.paper.length)]!;
    const size = random.range(0.12, 0.2);
    flyer.life = Number.POSITIVE_INFINITY;
    flyer.size = size;
    sprite.setPreparedFrame(frame);
    sprite.setSize(size * (this.#aspect.get(frame) ?? 1), size);
    sprite.setPosition(x, Math.max(groundAt(x) + 0.05, height), z);
    sprite.rotation = random.range(0, 6.28);
    sprite.setColorValues(0.92, 0.92, 0.92, 1);
  }
}

const groundAt = (x: number): number => roofAt(x)?.top ?? -20;
