import {
  FeatureSprites,
  type FeatureSpritesOf,
  prepareSpriteFrame,
  type PreparedSpriteFrame,
  type TextureAtlas,
  type TexturedSprite,
  TexturedSpriteKind,
  type TileSet,
} from '@spearwolf/twopoint5d';
import {AdditiveBlending, type Camera, Color, Group, type Texture} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import {FAIRGROUND, FOREGROUND} from './pierScript';
import {RepeatedLayer} from './RepeatedLayer';

type TexturedSprites = FeatureSpritesOf<typeof TexturedSpriteKind>;

export interface Picture<T> {
  texture: Texture;
  frames: T;
}

export interface BackdropAssets {
  sky: Picture<TileSet<unknown>>;
  coast: Picture<TileSet<unknown>>;
  coaster: Picture<TileSet<unknown>>;
  waves: Picture<TileSet<unknown>>;
  fair: Picture<TextureAtlas<unknown>>;
}

/** The turn of everything on the stage, back to front. */
export const ORDER = {
  sky: 0,
  coast: 2,
  farLife: 4,
  coaster: 6,
  wheel: 8,
  wheelLights: 9,
  waves: 10,
  nearLife: 12,
  fairground: 14,
  fairgroundLights: 15,
  pier: 20,
  pools: 22,
  shadows: 24,
  things: 30,
  screens: 31,
  officers: 32,
  boxer: 33,
  swell: 50,
  particles: 60,
  foreground: 70,
  boxes: 90,
} as const;

/** the middle of the wheel, far behind the end of the pier */
const WHEEL = {x: 9800, y: 560, z: -1300, size: 1360, gondolas: 16, gondola: 150};

const DAY = new Color('#ffffff');
const NIGHT_SKY = new Color('#7466c4');
const NIGHT_SEA = new Color('#8f86cf');

interface Gull {
  sprite: TexturedSprite;
  x: number;
  y: number;
  z: number;
  speed: number;
  beat: number;
}

interface Balloon {
  sprite: TexturedSprite;
  x: number;
  y: number;
  z: number;
  phase: number;
}

/**
 * The world around the pier, in the depth of one perspective camera. No layer knows how fast it goes by:
 * each lies at its `z`, and the camera does the rest, sideways as well as up and down.
 */
export class Backdrop {
  readonly node = new Group();

  readonly #strips: RepeatedLayer[];
  readonly #sprites: TexturedSprites[] = [];
  readonly #rim: TexturedSprite;
  readonly #gondolas: TexturedSprite[] = [];
  readonly #wheelGlow: TexturedSprites;
  readonly #wheelLights: TexturedSprite;
  readonly #gulls: Gull[] = [];
  readonly #wings: PreparedSpriteFrame[];
  readonly #flocks: TexturedSprites[];
  readonly #balloons: Balloon[] = [];
  #celebrates = 0;
  #turned = 0;

  constructor({sky, coast, coaster, waves, fair}: BackdropAssets, camera: Camera) {
    const strip = (picture: Picture<TileSet<unknown>>) => ({tileSet: picture.frames, colorMap: picture.texture, camera});
    this.#strips = [
      new RepeatedLayer({
        ...strip(sky),
        pattern: [1, 2],
        width: 11000,
        height: 6200,
        bottom: 340,
        z: -6600,
        renderOrder: ORDER.sky,
        haze: false,
      }),
      new RepeatedLayer({
        ...strip(coast),
        pattern: [1, 2],
        width: 8160,
        height: 3400,
        bottom: -1722,
        z: -3600,
        renderOrder: ORDER.coast,
      }),
      new RepeatedLayer({
        ...strip(coaster),
        pattern: [1, 2, 0, 0],
        width: 2900,
        height: 991,
        bottom: -60,
        z: -1900,
        renderOrder: ORDER.coaster,
      }),
      new RepeatedLayer({
        ...strip(waves),
        pattern: [1, 2],
        width: 2900,
        height: 1088,
        bottom: -1220,
        z: -900,
        renderOrder: ORDER.waves,
      }),
      new RepeatedLayer({
        ...strip(waves),
        pattern: [2, 1],
        width: 1400,
        height: 525,
        bottom: -545,
        z: 110,
        renderOrder: ORDER.swell,
      }),
    ];
    for (const {node} of this.#strips) this.node.add(node);

    const frame = (name: string) => {
      const found = fair.frames.frame(name);
      if (found == null) throw new Error(`Backdrop: the atlas "fair" has no frame "${name}"`);
      return found;
    };
    const mesh = (capacity: number, renderOrder: number, glows = false) => {
      const sprites = new FeatureSprites(TexturedSpriteKind, {
        capacity,
        textures: {colorMap: fair.texture},
        transparent: true,
        depthWrite: false,
        ...(glows ? {blending: AdditiveBlending} : {}),
      });
      sprites.renderOrder = renderOrder;
      this.#sprites.push(sprites);
      this.node.add(sprites);
      return sprites;
    };
    const place = (sprites: TexturedSprites, name: string, height: number) => {
      const sprite = sprites.createSprite();
      if (sprite == null) throw new Error(`Backdrop: no room for "${name}"`);
      const {coords} = frame(name);
      sprite.setFrame(frame(name));
      sprite.setSize((height * coords.width) / coords.height, height);
      return sprite;
    };

    // the rim turns, and the gondolas hang from it, upright wherever they are
    const wheel = mesh(WHEEL.gondolas + 2, ORDER.wheel);
    this.#rim = place(wheel, 'rim', WHEEL.size);
    this.#rim.setPosition(WHEEL.x, WHEEL.y, WHEEL.z);
    const legs = place(wheel, 'legs', WHEEL.size * 0.72);
    legs.setPosition(WHEEL.x, WHEEL.y - legs.height * 0.45, WHEEL.z);
    for (let i = 0; i < WHEEL.gondolas; i++) this.#gondolas.push(place(wheel, 'gondola', WHEEL.gondola));
    this.#wheelGlow = mesh(1, ORDER.wheelLights, true);
    this.#wheelLights = place(this.#wheelGlow, 'glow', WHEEL.size * 1.35);
    this.#wheelLights.setPosition(WHEEL.x, WHEEL.y, WHEEL.z);

    // back to front, so that a booth covers the one behind it
    const fairground = mesh(FAIRGROUND.length, ORDER.fairground);
    const lights = mesh(FAIRGROUND.length, ORDER.fairgroundLights, true);
    const pools = mesh(FAIRGROUND.length, ORDER.pools, true);
    for (const {frame: name, x, z, height, deck} of [...FAIRGROUND].sort((a, b) => a.z - b.z)) {
      const booth = place(fairground, name, height);
      const y = deck + 205;
      booth.setPosition(x, y + height / 2, z);
      const light = place(lights, 'glow', height * 1.5);
      light.setPosition(x, y + height * 0.55, z);
      light.setColorValues(1, 0.55, 0.25, 0.2);

      // what falls out of the booth onto the planks before it, on the plane of the pier
      const pool = place(pools, 'glow', 330);
      pool.setSize(820, 330);
      pool.setPosition(x + 40, deck + 170, 0);
      pool.setColorValues(1, 0.6, 0.3, 0.3);
    }

    // back to front here as well
    const foreground = mesh(FOREGROUND.length, ORDER.foreground);
    const globes = mesh(FOREGROUND.length * 2, ORDER.foreground + 1, true);
    for (const {frame: name, x, z, deck} of [...FOREGROUND].sort((a, b) => a.z - b.z)) {
      const height = name === 'lamp' ? 640 : name === 'bollard' ? 560 : 150;
      const thing = place(foreground, name, height);
      const bottom = name === 'lamp' ? -190 : name === 'bollard' ? -480 : 500;
      thing.setPosition(x, deck + bottom + height / 2, z);
      if (name === 'lamp') {
        for (const side of [-1, 1]) {
          const globe = place(globes, 'glow', 200);
          globe.setPosition(x + side * thing.width * 0.34, deck + bottom + height * 0.94, z);
          globe.setColorValues(1, 0.72, 0.4, 0.4);
        }
        continue;
      }
      // against the light: what is close is dark
      thing.setColorValues(0.09, 0.07, 0.12, 1);
    }

    const random = new SeededRandom(1909);
    this.#wings = [prepareSpriteFrame(frame('gull-0')), prepareSpriteFrame(frame('gull-1'))];
    this.#flocks = [mesh(9, ORDER.farLife), mesh(6, ORDER.nearLife), mesh(2, ORDER.foreground + 1)];
    const depths: readonly (readonly [number, number])[] = [
      [-3000, -2100],
      [-1000, -450],
      [120, 260],
    ];
    this.#flocks.forEach((flock, i) => {
      const [far, near] = depths[i] ?? [0, 0];
      for (let n = 0; n < flock.spritePool!.capacity; n++) {
        const z = random.range(far, near);
        const sprite = place(flock, 'gull-0', i === 2 ? 74 : random.range(64, 90));
        if (i === 2) sprite.setColorValues(0.2, 0.18, 0.26, 1);
        this.#gulls.push({
          sprite,
          x: random.range(-1000, 11500),
          y: i === 0 ? random.range(900, 1700) : random.range(520, 860),
          z,
          speed: random.range(90, 190),
          beat: random.range(3.2, 5),
        });
      }
    });

    // balloons that somebody let go of, between the wheel and the booths
    const balloons = mesh(7, ORDER.nearLife);
    for (let i = 0; i < 7; i++) {
      const sprite = place(balloons, 'balloon', 150);
      this.#balloons.push({
        sprite,
        x: 900 + i * 1500 + random.range(-300, 300),
        y: random.range(0, 1400),
        z: random.range(-1000, -420),
        phase: random.range(0, 6),
      });
      const tint = [
        [1, 0.35, 0.3],
        [0.35, 0.85, 0.85],
        [1, 0.85, 0.5],
      ][i % 3];
      if (tint != null) sprite.setColorValues(tint[0]!, tint[1]!, tint[2]!, 1);
    }
  }

  /** All the lights of the wheel, for the one who rang the bell. */
  celebrate(on: boolean): void {
    this.#celebrates = on ? 1 : 0;
  }

  update(now: number, seconds: number, cameraX: number, night: number): void {
    // the sun goes down behind the haze: the sky and the sea lose their light, the layers between go by the fog
    this.#strips.forEach(({tint}, i) => tint.copy(DAY).lerp(i === 0 ? NIGHT_SKY : NIGHT_SEA, night));
    for (const strip of this.#strips) strip.update();

    this.#turned += seconds * (this.#celebrates > 0 ? 0.3 : 0.05);
    this.#rim.rotation = -this.#turned;
    this.#gondolas.forEach((gondola, i) => {
      const angle = (i / this.#gondolas.length) * Math.PI * 2 - this.#turned;
      const reach = WHEEL.size * 0.475;
      gondola.setPosition(WHEEL.x + Math.cos(angle) * reach, WHEEL.y + Math.sin(angle) * reach - WHEEL.gondola * 0.42, WHEEL.z);
      gondola.rotation = Math.sin(now * 1.3 + i) * 0.05;
    });
    const pulse = this.#celebrates > 0 ? 0.55 + 0.3 * Math.sin(now * 5) : 0.1 + night * 0.2;
    this.#wheelLights.setColorValues(1, 0.5, 0.35, pulse);
    this.#wheelGlow.spritePool?.touchVO(this.#wheelLights, 'color');

    for (const gull of this.#gulls) {
      gull.x += gull.speed * seconds;
      // the sky over the pier is as long as the pier: a gull that has left it comes in again behind
      if (gull.x > cameraX + 5200) gull.x = cameraX - 5200;
      if (gull.x < cameraX - 5300) gull.x = cameraX + 5100;
      const beat = now * gull.beat;
      const glides = Math.sin(now * 0.6 + gull.speed) > 0.35;
      gull.sprite.setPosition(gull.x, gull.y + Math.sin(now * 0.9 + gull.speed) * 24, gull.z);
      const wings = this.#wings[!glides && beat % 1 > 0.5 ? 1 : 0];
      if (wings != null) gull.sprite.setPreparedFrame(wings);
    }
    for (const flock of this.#flocks) flock.geometry?.touch('texCoords');

    for (const balloon of this.#balloons) {
      balloon.y += 34 * seconds;
      if (balloon.y > 1900) balloon.y = -200;
      balloon.sprite.setPosition(balloon.x + Math.sin(now * 0.5 + balloon.phase) * 40, balloon.y, balloon.z);
      balloon.sprite.rotation = Math.sin(now * 0.8 + balloon.phase) * 0.08;
    }

    for (const sprites of this.#sprites) sprites.update();
  }

  dispose(): void {
    for (const strip of this.#strips) strip.dispose();
    for (const sprites of this.#sprites) sprites.dispose();
    this.node.removeFromParent();
  }
}
