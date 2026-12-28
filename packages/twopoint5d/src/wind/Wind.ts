import {add, clamp, dot, float, mul, sub, texture, uniform, vec2} from 'three/tsl';
import {DataTexture, LinearFilter, type Node, RepeatWrapping, RGFormat, UnsignedByteType, Vector2, Vector3} from 'three/webgpu';
import type {WindRange} from '../sprites/features/windAt.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {unfilledInternal} from '../utils/unfilledInternal.js';
import {GUST_CELLS, GUST_TEXELS, gustNoise, sampleGustNoise} from './gustNoise.js';

const NEW = 'new Wind()';
const UPDATE = 'Wind#update()';
const GUST_AT = 'Wind#gustAt()';
const GUST_NODE = 'Wind#gustNode()';

// the fronts and the ripples that break them up: their cells as shares of `size`, along and across the
// wind, what each adds to the sum, and how much faster than the fronts the ripples run
const FRONT_ACROSS = 2.2;
const RIPPLE_ALONG = 0.23;
const RIPPLE_ACROSS = 0.45;
const FRONT_SHARE = 0.68;
const RIPPLE_SHARE = 0.32;
const RIPPLE_SPEED = 1.35;

// The turn of the noise across the wind at the origin of the world. What stands still sees one line of the noise
// pass by, again and again, and lines differ: this one has about as many gusts as the land has on average, so
// that a stage around the origin gets its share.
const LANE = 0.5;

// the sum a gust starts at and is at its crest at, in a breeze, and how far a storm lowers each: a tenth
// of the land lies in gusts in a breeze, a third in a storm
const START = 0.62;
const START_DROP = 0.22;
const CREST = 0.88;
const CREST_DROP = 0.12;

// the turn of the sway in radians a second, in a breeze and in a storm
const SWAY_BREEZE = 1.4;
const SWAY_STORM = 3;

/** The options of {@link Wind}. `WindOptions` are those of `windAt()`. */
export interface WindSettings {
  /** Where the wind blows to, over the ground as x and z, of any length above 0; `[1, 0]` by default. */
  readonly direction?: readonly [x: number, z: number];
  /** How hard it blows, from 0, a breeze, to 1, a storm; 0.5 by default. */
  readonly strength?: number;
  /** How fast the gusts travel in a breeze and in a storm, in units a second; `[4, 13]` by default. */
  readonly speed?: WindRange;
  /**
   * About how far the gusts follow each other along the wind, in units; 45 by default, for a land in metres.
   * A gust itself is about half as long, shorter in a breeze and longer in a storm, and twice as wide as it
   * is long. Fit it to the stage: 10 on a roof, 400 in a side view of pixels.
   */
  readonly size?: number;
}

/** The bridge from `bendByWind()` and the ground shadows to the state of a wind. @internal */
export const WindInternals: {
  isDisposed(wind: Wind): boolean;
  /** The angle of the sway in radians, one for all that stands in the wind. */
  swayNode(wind: Wind): Node<'float'>;
  /** A count that goes up whenever what bends in the wind stands otherwise than before. */
  revision(wind: Wind): number;
} = {
  isDisposed: unfilledInternal('WindInternals.isDisposed()'),
  swayNode: unfilledInternal('WindInternals.swayNode()'),
  revision: unfilledInternal('WindInternals.revision()'),
};

/**
 * One wind for all that stands in it: gusts that travel over the ground, the same at the same place and
 * time for the shader and for the page. Grass, trees and banners bend by {@link bendByWind}, a material of
 * your own reads {@link Wind.gustNode}, and what the CPU moves — a cape, smoke, a glider, the volume of a
 * howl — reads {@link Wind.gustAt}.
 *
 * ```ts
 * const wind = new Wind({direction: [0.86, 0.51], strength: 0.4});
 *
 * const Reed = defineSprite({
 *   base: gridBase({columns: 1, rows: 4}),
 *   features: [InstancePosition, AxisBillboardPlacement, QuadSize, Anchor, TextureColor, bendByWind(wind)],
 * });
 *
 * // once per frame, before what reads the wind
 * wind.strength = storm;
 * wind.update(deltaTime);
 * const push = 1.2 + 3.4 * wind.gustAt(rider.x, rider.z);
 * cape.push(wind.x * push, wind.z * push);
 * ```
 *
 * A gust is a place in a noise that drifts along the wind, a front wider across the wind than along it.
 * A stronger wind has more gusts, and they travel faster. The way they have come, {@link Wind.drift}, is added
 * up by {@link Wind.update}, so a change of the strength moves nothing by itself: it may follow a slider or a
 * storm that comes up.
 *
 * The direction is fixed, since the fronts lie across it: turning them would sweep the whole pattern around
 * the origin of the world.
 */
export class Wind {
  readonly #direction: Vector2;
  readonly #directionNode: Node<'vec2'>;
  readonly #strength = uniform(0.5);
  /**
   * How far the fronts and the ripples have come, in turns of the noise from 0 to 1, and the angle of the
   * sway: wrapped, so that a wind that has blown for hours still moves by exact steps on the GPU.
   */
  readonly #run = uniform(new Vector3());
  readonly #speed: WindRange;
  // one turn of the noise, in units: along and across the wind, of the fronts and of the ripples
  readonly #frontAlong: number;
  readonly #frontAcross: number;
  readonly #rippleAlong: number;
  readonly #rippleAcross: number;
  readonly #noise = gustNoise();
  readonly #texture: DataTexture;
  #drift = 0;
  #revision = 0;
  #disposed = false;

  static {
    WindInternals.isDisposed = (wind) => wind.#disposed;
    WindInternals.swayNode = (wind) => wind.#run.z as unknown as Node<'float'>;
    WindInternals.revision = (wind) => wind.#revision;
  }

  /**
   * @throws a `TypeError` for options that are no object, and for a `direction` or a `speed` that is no
   *   pair; a `RangeError` for a `direction` that is not finite or of length 0, a `strength` outside 0 to 1,
   *   a `speed` that is not finite or below 0 and a `size` that is not finite or not above 0
   */
  constructor(options: WindSettings = {}) {
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object, got ${describeValue(options)}`);
    }
    const {direction = [1, 0], strength = 0.5, speed = [4, 13], size = 45} = options;
    assertPair(direction, 'direction', '[x, z]');
    const x = assertFinite(direction[0], NEW, 'direction[0]');
    const z = assertFinite(direction[1], NEW, 'direction[1]');
    // hypot, not a sum of squares: neither a tiny nor a huge direction leaves the range of a double
    const length = Math.hypot(x, z);
    if (!(length > 0 && Number.isFinite(length))) {
      throw new RangeError(`${NEW}: direction must have a length above 0, got ${describeValue(direction)}`);
    }
    assertPair(speed, 'speed', '[breeze, storm]');
    this.#speed = [assertFiniteAtLeast(speed[0], NEW, 'speed[0]', 0), assertFiniteAtLeast(speed[1], NEW, 'speed[1]', 0)];
    assertPositiveFinite(size, NEW, 'size');
    this.#strength.value = assertStrength(strength, NEW);

    this.#direction = new Vector2(x / length, z / length);
    this.#directionNode = uniform(this.#direction) as unknown as Node<'vec2'>;
    this.#frontAlong = size * GUST_CELLS;
    this.#frontAcross = this.#frontAlong * FRONT_ACROSS;
    this.#rippleAlong = this.#frontAlong * RIPPLE_ALONG;
    this.#rippleAcross = this.#frontAlong * RIPPLE_ACROSS;

    this.#texture = new DataTexture(this.#noise, GUST_TEXELS, GUST_TEXELS, RGFormat, UnsignedByteType);
    this.#texture.name = 'twopoint5d.Wind.gusts';
    this.#texture.wrapS = this.#texture.wrapT = RepeatWrapping;
    this.#texture.minFilter = this.#texture.magFilter = LinearFilter;
    this.#texture.needsUpdate = true;
  }

  /** The x of the direction, of length 1: `water.setWind(wind.x, wind.z, wind.strength)`. */
  get x(): number {
    return this.#direction.x;
  }

  /** The z of the direction, of length 1. */
  get z(): number {
    return this.#direction.y;
  }

  /**
   * How hard it blows, from 0, a breeze, to 1, a storm. Written at any time, every frame if you like: more
   * of the land lies in gusts, they travel faster from the next `update()` on, and all that stands in the
   * wind leans farther, without a jump.
   *
   * @throws a `RangeError` for a value that is no number from 0 to 1; the strength stays as it was
   */
  get strength(): number {
    return this.#strength.value;
  }

  set strength(strength: number) {
    if (strength === this.#strength.value) return;
    this.#strength.value = assertStrength(strength, 'Wind');
    this.#revision++;
  }

  /**
   * How far the gusts have come along the direction since the wind was built, in units: 0 at first, and never
   * less than before. What drifts along with them without being bent — mist, the shadows of clouds, a texture
   * that scrolls — lies at its place plus `wind.x * wind.drift` and `wind.z * wind.drift`, or at a share of it
   * where it should lag behind. It keeps growing; wrap it by the length after which your picture repeats before it
   * goes into a uniform.
   */
  get drift(): number {
    return this.#drift;
  }

  /** The direction as a node, of length 1: x is the x of the world, y its z. */
  get directionNode(): Node<'vec2'> {
    return this.#directionNode;
  }

  /** The strength as a node; it follows every write. */
  get strengthNode(): Node<'float'> {
    return this.#strength as unknown as Node<'float'>;
  }

  /**
   * Moves the gusts on by `seconds`, as fast as the strength of this moment has them. Call it once per
   * frame; a wind not updated stands still, and what bends in it stays bent.
   *
   * @throws a `RangeError` for seconds that are not finite or below 0
   */
  update(seconds: number): void {
    assertFiniteAtLeast(seconds, UPDATE, 'seconds', 0);
    if (seconds === 0) return;
    const strength = this.#strength.value;
    const way = seconds * (this.#speed[0] + (this.#speed[1] - this.#speed[0]) * strength);
    const turn = seconds * (SWAY_BREEZE + (SWAY_STORM - SWAY_BREEZE) * strength);
    this.#drift += way;
    const run = this.#run.value;
    run.x = (run.x + way / this.#frontAlong) % 1;
    run.y = (run.y + (way * RIPPLE_SPEED) / this.#rippleAlong) % 1;
    run.z = (run.z + turn) % (2 * Math.PI);
    this.#revision++;
  }

  /**
   * The gust at a place of the world, from 0, calm, to 1, its crest: what {@link Wind.gustNode} answers in
   * the shader, within 0.02. It builds no object, so a page may ask it for every figure and every puff.
   *
   * @throws a `RangeError` for a place that is not finite
   */
  gustAt(x: number, z: number): number {
    assertFinite(x, GUST_AT, 'x');
    assertFinite(z, GUST_AT, 'z');
    const {x: dx, y: dz} = this.#direction;
    const along = x * dx + z * dz;
    const across = z * dx - x * dz;
    const run = this.#run.value;
    const fronts = sampleGustNoise(this.#noise, along / this.#frontAlong - run.x, across / this.#frontAcross + LANE, 0);
    const ripples = sampleGustNoise(this.#noise, along / this.#rippleAlong - run.y, across / this.#rippleAcross, 1);
    const strength = this.#strength.value;
    const start = START - START_DROP * strength;
    const crest = CREST - CREST_DROP * strength;
    const t = Math.min(1, Math.max(0, (fronts * FRONT_SHARE + ripples * RIPPLE_SHARE - start) / (crest - start)));
    return t * t * (3 - 2 * t);
  }

  /**
   * The gust at `xz`, a place of the world, from 0 to 1, as a node for the vertex and the fragment stage:
   * `positionWorld.xz` on a ground, the foot of an instance for what should bend as one. It reads a small
   * texture twice.
   *
   * @throws a `TypeError` for an `xz` that is no TSL node; an `Error` once disposed
   */
  gustNode(xz: Node<'vec2'>): Node<'float'> {
    if (this.#disposed) throw new Error(`${GUST_NODE}: the wind is disposed`);
    if ((xz as {isNode?: unknown} | null | undefined)?.isNode !== true) {
      throw new TypeError(`${GUST_NODE}: xz must be a TSL node, got ${describeThreeValue(xz, 'isNode')}`);
    }
    const direction = this.#directionNode;
    const along = dot(xz, direction) as Node<'float'>;
    const across = sub(mul(xz.y, direction.x), mul(xz.x, direction.y)) as Node<'float'>;
    // level 0 by name: the vertex stage has no other, and both stages answer the same
    const read = (u: Node<'float'>, v: Node<'float'>) => texture(this.#texture, vec2(u, v)).level(float(0));
    const fronts = read(sub(mul(along, 1 / this.#frontAlong), this.#run.x), add(mul(across, 1 / this.#frontAcross), LANE)).x;
    const ripples = read(sub(mul(along, 1 / this.#rippleAlong), this.#run.y), mul(across, 1 / this.#rippleAcross)).y;
    const field = add(mul(fronts, FRONT_SHARE), mul(ripples, RIPPLE_SHARE)) as Node<'float'>;
    const start = sub(START, mul(this.strengthNode, START_DROP));
    const crest = sub(CREST, mul(this.strengthNode, CREST_DROP));
    const t = clamp(field.sub(start).div(crest.sub(start)), 0, 1);
    return mul(mul(t, t), sub(3, mul(2, t))) as unknown as Node<'float'>;
  }

  /**
   * Releases the texture of the noise. Dispose what bends in the wind first. `gustNode()` and
   * `bendByWind()` refuse the wind from then on; everything else reads plain numbers and goes on
   * answering. A second call does nothing.
   */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#texture.dispose();
  }
}

function assertPair(value: unknown, name: string, shape: string): void {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new TypeError(`${NEW}: ${name} must be a pair ${shape} of numbers, got ${describeValue(value)}`);
  }
}

function assertStrength(value: unknown, subject: string): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw new RangeError(`${subject}: strength must be a finite number from 0 to 1, got ${describeValue(value)}`);
  }
  return value;
}
