import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {deepFreeze} from '../utils/deepFreeze.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isRecord} from '../utils/isRecord.js';

/** A number, or the range `[min, max]` a value is drawn from evenly; a number is a range of one value. */
export type ParticleRange = number | readonly [min: number, max: number];

/** Three numbers along x, y and z of the space of the emitter. */
export type ParticleVec3 = readonly [x: number, y: number, z: number];

/**
 * One kind of particle and how it is emitted: plain data, so a content file can hold it. It names
 * exactly one way to emit — `rate`, `puffs` or `burst`. Units are those of the space of the emitter,
 * seconds and radians.
 */
export interface ParticleDef {
  /** Particles a second, evenly, while the emitter is held. */
  rate?: number;
  /**
   * `count` particles at once when the emitter is held, then one puff after each interval of `every` seconds. An
   * interval begun runs on while the emitter is let go, and the next puff waits for its end.
   */
  puffs?: {count: number; every: ParticleRange};
  /** `count` particles spread over `seconds` (default 0), `delay` seconds (default 0) after a rising edge of the hold or a `fire()`. */
  burst?: {count: number; seconds?: number; delay?: number};

  /** The life of a particle in seconds. */
  life: ParticleRange;
  /** The height of a particle in units; its width follows the aspect of its frame. */
  size: ParticleRange;
  /** The size at the end of the life, as a factor of the size at its birth; default 1. */
  grow?: number;

  /** Half extents of the box around the origin particles are born in; default `[0, 0, 0]`. */
  area?: ParticleVec3;
  /** Units a second; default `[0, 0, 0]`. */
  velocity?: ParticleVec3;
  /** A value of ±`spread` per axis added to the velocity; default `[0, 0, 0]`. */
  spread?: ParticleVec3;
  /** Units a second²; a number is an acceleration along +y; default 0. */
  gravity?: number | ParticleVec3;
  /** Radians a second, drawn in ±`spin`, with a start angle drawn in a full turn; default 0: upright. */
  spin?: number;

  /** The alpha between the fades, 0 … 1; default 1. */
  opacity?: number;
  /** Shares of the life faded in and faded out, each 0 … 1, together 1 at most; default `[0, 0]`. */
  fade?: readonly [fadeIn: number, fadeOut: number];
  /**
   * `'#rgb'` or `'#rrggbb'`; default white. It multiplies the picture as **linear** light, its digits taken as
   * they are and not decoded from sRGB, so a color picked by eye comes out paler: `'#808080'` halves the light,
   * which the screen shows at about 0.74 of the brightness. For the color as you see it in a picker, write
   * `` `#${new Color('#ff8a3c').getHexString(LinearSRGBColorSpace)}` ``, with `Color` and `LinearSRGBColorSpace`
   * of three.js. The colors of {@link emission} are taken the same way.
   */
  tint?: string;
  /**
   * The glow over the life of a particle, as stops `[t, color, intensity]`: `t` is the share of the
   * life from 0 to 1, `color` is `'#rgb'` or `'#rrggbb'`, `intensity` a factor of 0 or more. The ramp
   * is linear between stops, holds the first before it and the last after it; one stop is constant.
   * `t` never falls below the `t` before it. The emission is the color of the particle — its atlas
   * frame times `tint` — times the stop color times the intensity. Without `emission` a particle does
   * not glow.
   */
  emission?: readonly (readonly [t: number, color: string, intensity: number])[];

  /** A frame of the atlas of the emitter. */
  frame?: string;
  /** Frames of the atlas, stepped by the age of a particle; not beside `frame`. */
  frames?: readonly string[];
  /** Frames a second in a loop, only beside `frames`; without it the frames are spread once over the life. */
  fps?: number;

  /** Droplets born where a particle lands, `drop` units along the gravity from its birth. */
  splash?: {
    drop: number;
    count: number;
    size: ParticleRange;
    life: ParticleRange;
    /** Units a second, in a random direction against the gravity. */
    speed: number;
    /** The frame of a droplet; default the first frame of the particle. */
    frame?: string;
  };
}

/** @internal The splash of a {@link CheckedParticleDef}. */
export interface CheckedSplash {
  readonly drop: number;
  readonly count: number;
  readonly sizeMin: number;
  readonly sizeMax: number;
  readonly lifeMin: number;
  readonly lifeMax: number;
  readonly speed: number;
  readonly frame: string | undefined;
}

/** @internal A def checked and spelled out, every default filled in. */
export interface CheckedParticleDef {
  readonly def: Readonly<ParticleDef>;
  readonly mode: 'rate' | 'puffs' | 'burst';
  readonly rate: number;
  /** The count of a puff or a burst. */
  readonly count: number;
  readonly everyMin: number;
  readonly everyMax: number;
  readonly burstSeconds: number;
  readonly burstDelay: number;
  readonly lifeMin: number;
  readonly lifeMax: number;
  readonly sizeMin: number;
  readonly sizeMax: number;
  readonly grow: number;
  readonly area: ParticleVec3;
  readonly velocity: ParticleVec3;
  readonly spread: ParticleVec3;
  readonly gravity: ParticleVec3;
  readonly spin: number;
  readonly opacity: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly tint: readonly [r: number, g: number, b: number];
  /** Five numbers per stop of the emission ramp — `t, r, g, b, intensity`; empty without a ramp. */
  readonly emission: Float64Array;
  readonly frames: readonly string[];
  readonly fps: number;
  readonly splash: CheckedSplash | undefined;
}

const DEF_KEYS = [
  'rate',
  'puffs',
  'burst',
  'life',
  'size',
  'grow',
  'area',
  'velocity',
  'spread',
  'gravity',
  'spin',
  'opacity',
  'fade',
  'tint',
  'emission',
  'frame',
  'frames',
  'fps',
  'splash',
] as const satisfies readonly (keyof ParticleDef)[];
const PUFFS_KEYS = ['count', 'every'] as const;
const BURST_KEYS = ['count', 'seconds', 'delay'] as const;
const SPLASH_KEYS = ['drop', 'count', 'size', 'life', 'speed', 'frame'] as const;
const MODES = ['rate', 'puffs', 'burst'] as const;
const TINT = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

// the fields of an object checked against `keys`, read by those names alone
type Fields<K extends string> = {readonly [key in K]?: unknown};

function record<K extends string>(value: unknown, subject: string, name: string, keys: readonly K[]): Fields<K> {
  if (!isRecord(value)) throw new TypeError(`${subject}: ${name} must be an object, got ${describeValue(value)}`);
  for (const key of Object.keys(value)) {
    if (!(keys as readonly string[]).includes(key)) {
      throw new TypeError(`${subject}: ${name} has no field ${describeValue(key)}`);
    }
  }
  return value as Fields<K>;
}

const isTriple = (value: unknown): value is ParticleVec3 =>
  Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);

function range(value: unknown, subject: string, name: string): readonly [number, number] {
  if (typeof value === 'number') {
    assertPositiveFinite(value, subject, name);
    return [value, value];
  }
  if (!Array.isArray(value) || value.length !== 2) {
    throw new RangeError(`${subject}: ${name} must be a finite number or a pair [min, max] above 0, got ${describeValue(value)}`);
  }
  const [min, max] = value as unknown[];
  assertPositiveFinite(min, subject, `${name}[0]`);
  assertPositiveFinite(max, subject, `${name}[1]`);
  if ((min as number) > (max as number)) {
    throw new RangeError(`${subject}: ${name} must be a range whose min is at most its max, got ${describeValue(value)}`);
  }
  return [min as number, max as number];
}

function vec3(value: unknown, subject: string, name: string): ParticleVec3 {
  if (value === undefined) return [0, 0, 0];
  if (!isTriple(value)) {
    throw new RangeError(`${subject}: ${name} must be three finite numbers, got ${describeValue(value)}`);
  }
  return [value[0], value[1], value[2]];
}

function share(value: unknown, subject: string, name: string): number {
  if (!isFiniteNumber(value) || value < 0 || value > 1) {
    throw new RangeError(`${subject}: ${name} must be a finite number from 0 to 1, got ${describeValue(value)}`);
  }
  return value;
}

function frameName(value: unknown, subject: string, name: string): string {
  if (typeof value !== 'string') throw new TypeError(`${subject}: ${name} must be a string, got ${describeValue(value)}`);
  return value;
}

function tintOf(value: unknown, subject: string): readonly [number, number, number] {
  return value === undefined ? [1, 1, 1] : colorOf(value, subject, 'tint');
}

function colorOf(value: unknown, subject: string, name: string): readonly [number, number, number] {
  if (typeof value !== 'string' || !TINT.test(value)) {
    throw new TypeError(`${subject}: ${name} must be "#rgb" or "#rrggbb", got ${describeValue(value)}`);
  }
  const hex = value.length === 4 ? value.replace(/[0-9a-f]/gi, (digit) => digit + digit) : value;
  return [
    Number.parseInt(hex.slice(1, 3), 16) / 255,
    Number.parseInt(hex.slice(3, 5), 16) / 255,
    Number.parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

function emissionOf(value: unknown, subject: string): Float64Array {
  if (value === undefined) return new Float64Array(0);
  if (!Array.isArray(value) || value.length === 0) {
    throw new TypeError(`${subject}: emission must be a list of one stop or more, got ${describeValue(value)}`);
  }
  const ramp = new Float64Array(value.length * 5);
  value.forEach((stop: unknown, i) => {
    const name = `emission[${i}]`;
    if (!Array.isArray(stop) || stop.length !== 3) {
      throw new TypeError(`${subject}: ${name} must be [t, color, intensity], got ${describeValue(stop)}`);
    }
    const [t, color, intensity] = stop as unknown[];
    share(t, subject, `${name}.t`);
    const before = ramp[(i - 1) * 5]!;
    if (i > 0 && (t as number) < before) {
      throw new RangeError(`${subject}: ${name}.t must be at least the t before it (${before}), got ${describeValue(t)}`);
    }
    const [r, g, b] = colorOf(color, subject, `${name} color`);
    assertFiniteAtLeast(intensity, subject, `${name}.intensity`, 0);
    ramp.set([t as number, r, g, b, intensity as number], i * 5);
  });
  return ramp;
}

function gravityOf(value: unknown, subject: string): ParticleVec3 {
  if (value === undefined) return [0, 0, 0];
  if (isFiniteNumber(value)) return [0, value, 0];
  if (isTriple(value)) return [value[0], value[1], value[2]];
  throw new RangeError(`${subject}: gravity must be a finite number or three of them, got ${describeValue(value)}`);
}

/**
 * @internal Checks a {@link ParticleDef} and spells it out, every default filled in, beside a
 * deep-frozen copy of it. Throws, under `subject`, for every field it cannot take; the frame names are
 * checked against an atlas by the emitter.
 */
export function checkParticleDef(value: unknown, subject: string): CheckedParticleDef {
  const def = record(value, subject, 'a def', DEF_KEYS);

  const named = MODES.filter((mode) => def[mode] !== undefined);
  if (named.length !== 1) {
    const which = named.length === 0 ? '' : `, not ${named.join(' and ')}`;
    throw new TypeError(`${subject}: a def must name one of rate, puffs, burst${which}`);
  }
  const mode = named[0]!;

  let rate = 0;
  let count = 0;
  let every: readonly [number, number] = [0, 0];
  let burstSeconds = 0;
  let burstDelay = 0;
  if (mode === 'rate') {
    rate = assertPositiveFinite(def.rate, subject, 'rate');
  } else if (mode === 'puffs') {
    const puffs = record(def.puffs, subject, 'puffs', PUFFS_KEYS);
    count = assertWholeNumber(puffs.count, subject, 'puffs.count', 1);
    every = range(puffs.every, subject, 'puffs.every');
  } else {
    const burst = record(def.burst, subject, 'burst', BURST_KEYS);
    count = assertWholeNumber(burst.count, subject, 'burst.count', 1);
    if (burst.seconds !== undefined) burstSeconds = assertFiniteAtLeast(burst.seconds, subject, 'burst.seconds', 0);
    if (burst.delay !== undefined) burstDelay = assertFiniteAtLeast(burst.delay, subject, 'burst.delay', 0);
  }

  const life = range(def.life, subject, 'life');
  const size = range(def.size, subject, 'size');
  const grow = def.grow === undefined ? 1 : assertFiniteAtLeast(def.grow, subject, 'grow', 0);
  const area = vec3(def.area, subject, 'area');
  const velocity = vec3(def.velocity, subject, 'velocity');
  const spread = vec3(def.spread, subject, 'spread');
  const gravity = gravityOf(def.gravity, subject);
  const spin = def.spin === undefined ? 0 : assertFiniteAtLeast(def.spin, subject, 'spin', 0);
  const opacity = def.opacity === undefined ? 1 : share(def.opacity, subject, 'opacity');

  let fadeIn = 0;
  let fadeOut = 0;
  if (def.fade !== undefined) {
    const fade = def.fade;
    const ok =
      Array.isArray(fade) &&
      fade.length === 2 &&
      fade.every((value) => isFiniteNumber(value) && value >= 0 && value <= 1) &&
      fade[0] + fade[1] <= 1;
    if (!ok) {
      throw new RangeError(
        `${subject}: fade must be two shares from 0 to 1 that add up to 1 at most, got ${describeValue(fade)}`,
      );
    }
    [fadeIn, fadeOut] = fade as [number, number];
  }

  const tint = tintOf(def.tint, subject);
  const emission = emissionOf(def.emission, subject);

  if (def.frame !== undefined && def.frames !== undefined) {
    throw new TypeError(`${subject}: frame and frames do not go together, name one of them`);
  }
  let frames: readonly string[] = [];
  if (def.frame !== undefined) frames = [frameName(def.frame, subject, 'frame')];
  if (def.frames !== undefined) {
    if (!Array.isArray(def.frames) || def.frames.length === 0) {
      throw new TypeError(`${subject}: frames must be a list of one frame name or more, got ${describeValue(def.frames)}`);
    }
    frames = def.frames.map((name, i) => frameName(name, subject, `frames[${i}]`));
  }
  let fps = 0;
  if (def.fps !== undefined) {
    if (def.frames === undefined) throw new TypeError(`${subject}: fps needs frames`);
    fps = assertPositiveFinite(def.fps, subject, 'fps');
  }

  let splash: CheckedSplash | undefined;
  if (def.splash !== undefined) {
    const value = record(def.splash, subject, 'splash', SPLASH_KEYS);
    if (gravity[0] === 0 && gravity[1] === 0 && gravity[2] === 0) {
      throw new RangeError(`${subject}: splash needs a gravity other than 0, the direction a particle lands in`);
    }
    const splashSize = range(value.size, subject, 'splash.size');
    const splashLife = range(value.life, subject, 'splash.life');
    splash = {
      drop: assertPositiveFinite(value.drop, subject, 'splash.drop'),
      count: assertWholeNumber(value.count, subject, 'splash.count', 1),
      sizeMin: splashSize[0],
      sizeMax: splashSize[1],
      lifeMin: splashLife[0],
      lifeMax: splashLife[1],
      speed: assertFiniteAtLeast(value.speed, subject, 'splash.speed', 0),
      frame: value.frame === undefined ? undefined : frameName(value.frame, subject, 'splash.frame'),
    };
  }

  return {
    def: deepFreeze(structuredClone(value) as ParticleDef),
    mode,
    rate,
    count,
    everyMin: every[0],
    everyMax: every[1],
    burstSeconds,
    burstDelay,
    lifeMin: life[0],
    lifeMax: life[1],
    sizeMin: size[0],
    sizeMax: size[1],
    grow,
    area,
    velocity,
    spread,
    gravity,
    spin,
    opacity,
    fadeIn,
    fadeOut,
    tint,
    emission,
    frames,
    fps,
    splash,
  };
}
