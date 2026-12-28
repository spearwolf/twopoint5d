import {
  AtlasFrame,
  defineSprite,
  Fade,
  FeatureSprites,
  type FeatureSpritesOf,
  InstancePosition,
  QuadBase,
  QuadSize,
  SegmentEnd,
  type SpriteOf,
  segmentPlacement,
  type TextureAtlas,
  TextureColor,
  Tint,
} from '@spearwolf/twopoint5d';
import {Color, type Scene, type Texture, Vector3} from 'three/webgpu';
import {atlasFrame} from '../utils/atlasFrame';
import {SeededRandom} from '../utils/seededRandom';
import {type Course, headway, TOP_SPEED} from './drive';

/** A painted splash that lies along the way it flies, turned about it to the camera. */
const Splash = defineSprite({
  base: QuadBase,
  features: [InstancePosition, SegmentEnd, segmentPlacement({facing: 'camera'}), QuadSize, AtlasFrame, TextureColor, Tint, Fade],
});

const TORN = ['sheet-1', 'sheet-2', 'sheet-3', 'sheet-4', 'jet-1', 'jet-2'];
const CLOTS = ['slime-1', 'slime-2', 'slime-3', 'slime-4'];

/** How the water of an age flies: its colour, how high it is thrown, how fast it falls, and how thick it holds together. */
interface Thrown {
  readonly deep: Color;
  readonly bright: Color;
  /** How much of the neon around it takes on. */
  readonly neon: number;
  readonly throw: number;
  readonly gravity: number;
  readonly thick: number;
  /** The pictures of what is torn out at the stern, and at the bow. */
  readonly sheets: readonly string[];
  readonly bow: string;
  /** Streaks of drops to a sheet of water. */
  readonly drops: number;
}

const WATERS: readonly Thrown[] = [
  // black water that catches the signs
  {
    deep: new Color('#17183f'),
    bright: new Color('#7f8af0'),
    neon: 1.1,
    throw: 1,
    gravity: 9.8,
    thick: 1,
    sheets: TORN,
    bow: 'crown',
    drops: 2.4,
  },
  // slime: heavy lumps that rise less, hang together, and drop
  {
    deep: new Color('#7ea30e'),
    bright: new Color('#dcfb4a'),
    neon: 0,
    throw: 0.72,
    gravity: 9,
    thick: 1.9,
    sheets: CLOTS,
    bow: 'slime-1',
    drops: 0,
  },
  // clear water in the sun
  {
    deep: new Color('#7fdcea'),
    bright: new Color('#ffffff').multiplyScalar(1.15),
    neon: 0,
    throw: 1.12,
    gravity: 9.8,
    thick: 1,
    sheets: TORN,
    bow: 'crown',
    drops: 2.8,
  },
];

interface Drop {
  readonly sprite: SpriteOf<typeof Splash>;
  /** A sheet hangs on to the water it was torn from; a streak flies free. */
  sheet: boolean;
  readonly from: Vector3;
  readonly velocity: Vector3;
  age: number;
  life: number;
  thickness: number;
  gravity: number;
}

const COUNT = 220;
/** the two turbines, beside the stern, and the shoulders of the bow, in metres from the middle of the boat */
const TURBINE = {aside: 1.45, astern: 2.5};
const BOW = {aside: 0.8, ahead: 1.2};
/** how long a streak is, as the time a drop takes to fly along it */
const EXPOSURE = 0.085;

/**
 * The water the boat throws up. Sheets of it are torn out of the surface by the turbines and the bow, fan out, and fall
 * back into it; between them fly streaks of drops, each as long as it is fast. Every one of them is a painted picture laid
 * between two points, its foot and its tip, so that it stretches along its own flight.
 */
export class Spray {
  readonly sprites: FeatureSpritesOf<typeof Splash>;
  readonly #drops: Drop[];
  readonly #atlas: TextureAtlas;
  readonly #random = new SeededRandom(99);
  readonly #color = new Color();
  readonly #head = new Vector3();
  readonly #tail = new Vector3();
  #next = 0;
  /** what is owed of the sheets, the streaks and the crowns at the bow */
  readonly #due = [0, 0, 0];

  constructor(scene: Scene, {atlas, texture}: {atlas: TextureAtlas; texture: Texture}) {
    this.#atlas = atlas;
    this.sprites = new FeatureSprites(Splash, {
      capacity: COUNT,
      textures: {colorMap: texture},
      // the slots are used again and again: what a new sprite is given once is written anew with every throw
      attributeUsage: {dynamic: ['color', 'texCoords', 'size']},
      transparent: true,
      depthWrite: false,
    });
    this.sprites.frustumCulled = false;
    this.sprites.renderOrder = 80; // after the water, which would else be drawn over it
    this.#drops = Array.from({length: COUNT}, () => {
      const sprite = this.sprites.createSprite()!;
      sprite.setSize(0, 0);
      return {sprite, sheet: false, from: new Vector3(), velocity: new Vector3(), age: 1, life: 0, thickness: 0, gravity: 0};
    });
    scene.add(this.sprites);
  }

  /**
   * `age` is the age whose water it is, `heightAt` that water; `neon` the light of the signs around the boat; `share`
   * thins it all out, down to 0; what flies past the `eye` fades, or it would stand before the picture.
   */
  update(
    course: Course,
    age: number,
    heightAt: (x: number, z: number) => number,
    neon: Color,
    share: number,
    eye: Vector3,
    seconds: number,
  ): void {
    const speed = Math.max(0, headway(course)) / TOP_SPEED;
    const lively = speed < 0.08 ? 0 : share;
    const water = WATERS[age]!;
    // a turn throws more of it up, and more to the outside
    const turning = Math.min(1, Math.abs(course.spin) * speed);
    const due = this.#due;
    due[0]! += (9 + 26 * speed + 14 * turning) * lively * seconds;
    due[1]! += (14 + 34 * speed) * water.drops * lively * seconds;
    due[2]! += 34 * Math.max(0, speed - 0.2) * lively * seconds;
    for (; due[0]! >= 1; due[0]!--) this.#throw(course, speed, water, heightAt, neon, 'sheet');
    for (; due[1]! >= 1; due[1]!--) this.#throw(course, speed, water, heightAt, neon, 'streak');
    for (; due[2]! >= 1; due[2]!--) this.#throw(course, speed, water, heightAt, neon, 'crown');

    for (const drop of this.#drops) {
      if (drop.age >= drop.life) continue;
      drop.age += seconds;
      const {sprite, age: t, life, thickness, sheet} = drop;
      if (t >= life) {
        sprite.setSize(0, 0);
        continue;
      }
      this.#flight(drop, t, this.#head);
      if (sheet)
        this.#tail
          .copy(drop.from)
          .addScaledVector(drop.velocity, t * 0.22)
          .setY(drop.from.y);
      else this.#flight(drop, Math.max(0, t - EXPOSURE), this.#tail);
      const {x, y, z} = this.#tail;
      sprite.setPosition(x, y, z);
      sprite.setSegmentEnd(this.#head.x, Math.max(this.#head.y, drop.from.y - 0.1), this.#head.z);
      // a sheet opens as it rises and tears as it falls
      const open = sheet ? 0.45 + 0.75 * Math.min(1, (t / life) * 1.6) : 1;
      sprite.setSize(0, thickness * open);
      const near = Math.min(1, Math.max(0, (Math.hypot(x - eye.x, y - eye.y, z - eye.z) - 2.6) / 2.6));
      sprite.fade = near * Math.min(1, t * 22) * Math.min(1, (1 - t / life) * (sheet ? 2.6 : 4));
    }
    this.sprites.update();
  }

  dispose(): void {
    this.sprites.removeFromParent();
    this.sprites.dispose();
  }

  #flight({from, velocity, gravity}: Drop, t: number, into: Vector3): void {
    into.copy(from).addScaledVector(velocity, t);
    into.y -= 0.5 * gravity * t * t;
  }

  #throw(
    {x, z, yaw, vx, vz, spin}: Course,
    speed: number,
    {deep, bright, neon: takes, throw: lift, gravity, thick, sheets, bow: bowPicture}: Thrown,
    heightAt: (x: number, z: number) => number,
    neon: Color,
    kind: 'sheet' | 'streak' | 'crown',
  ): void {
    const random = this.#random;
    const drop = this.#drops[this.#next]!;
    this.#next = (this.#next + 1) % COUNT;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const side = random.next() < 0.5 ? -1 : 1;
    const bow = kind === 'crown';
    const aside = (bow ? BOW.aside : TURBINE.aside + random.range(-0.45, 0.45)) * side;
    const ahead = bow ? BOW.ahead + random.range(-0.5, 0.7) : -TURBINE.astern - random.range(0, 0.7);
    const [px, pz] = [x - sin * ahead + cos * aside, z - cos * ahead - sin * aside];
    // up, astern and to the side it was thrown from; a turn pushes it outwards
    const up = (bow ? random.range(2, 3.4) : random.range(3.2, 7)) * (0.4 + speed * 0.8) * lift;
    const back = bow ? -1 : random.range(-0.4, 2) * (0.4 + speed);
    const out = (bow ? random.range(0.4, 1.2) : random.range(0.5, 4.2)) * side * (0.5 + speed * 0.6) + spin * speed * 2.2;
    const carried = bow ? 0.75 : 0.55;
    drop.velocity.set(vx * carried + sin * back + cos * out, up, vz * carried + cos * back - sin * out);
    drop.gravity = gravity;
    drop.sheet = kind !== 'streak';
    drop.age = 0;
    // it is gone as it meets the water again
    drop.life = Math.min(1.3, (2 * up) / gravity + 0.06);
    const {sprite} = drop;
    const picture = kind === 'streak' ? 'drops' : bow ? bowPicture : sheets[Math.floor(random.next() * sheets.length)]!;
    sprite.setFrame(atlasFrame(this.#atlas, 'Spray', picture));
    const size = kind === 'streak' ? random.range(0.16, 0.55) : bow ? random.range(0.9, 1.6) : random.range(0.8, 1.7);
    drop.thickness = size * thick;
    // the straight foot of the painting stays under the water
    const sunk = kind === 'streak' ? 0.05 : drop.thickness * 0.2;
    drop.from.set(px, heightAt(px, pz) - sunk, pz);
    const color = this.#color.copy(deep).lerp(bright, random.next() ** 1.4);
    if (takes > 0) {
      // now one sign is in it, now another: a glint, not a wash
      const glint = random.next() ** 2 * 2.4 * takes;
      color.r += neon.r * glint;
      color.g += neon.g * glint;
      color.b += neon.b * glint;
    }
    sprite.setColor(color);
  }
}
