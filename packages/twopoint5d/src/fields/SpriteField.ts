import {Group, Sphere, type Texture, type Vector4} from 'three/webgpu';
import type {SpriteUniformSource} from '../sprites/bindings/SpriteUniformSource.js';
import {packTileCoords} from '../map2d/packedTileKey.js';
import {checkAttributeUsage} from '../sprites/attributeUsage.js';
import {checkSpriteKind, type SpriteKind} from '../sprites/defineSprite.js';
import {FeatureSprites, type FeatureSpritesOptions, MAX_SPRITES_PER_MESH} from '../sprites/FeatureSprites/FeatureSprites.js';
import type {FeatureSpritesGeometry} from '../sprites/FeatureSprites/FeatureSpritesGeometry.js';
import type {SpriteUniformNode} from '../sprites/FeatureSprites/SpriteResources.js';
import {FeatureSpritesMaterial} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import {InstancePosition, type InstancePositionApi} from '../sprites/features/InstancePosition.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {expectDefined} from '../utils/expectDefined.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';
import {unfilledInternal} from '../utils/unfilledInternal.js';
import type {TypedArray, VO} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {VOUtils} from '../vertex-objects/VOUtils.js';
import {createHandleClass, type FieldHandle, type HandleHost} from './fieldHandle.js';

const WHERE = 'SpriteField';
const NEW = 'new SpriteField()';
const PLANT = 'SpriteField#plant()';
const CREATE = 'SpriteField#createInstance()';
const WITHIN = 'SpriteField#forEachWithin()';
const UPDATE = 'SpriteField#update()';
const EXTENT = 'SpriteField#extent';

// the capacity of a chunk built for one sprite — by createInstance() or a move —, which grows from there
const GROWING_CAPACITY = 64;

// packTileCoords() keys the squares in [-2^25, 2^25 - 1] apart and folds every other onto one of them
const SQUARE_MIN = -(2 ** 25);
const SQUARE_MAX = 2 ** 25 - 1;
const OUTSIDE_SQUARES = `outside the squares a field tells apart — floor(x / chunkSize) and floor(z / chunkSize) must lie within [${SQUARE_MIN}, ${SQUARE_MAX}]`;

const isSquare = (col: number, row: number): boolean =>
  col >= SQUARE_MIN && col <= SQUARE_MAX && row >= SQUARE_MIN && row <= SQUARE_MAX;

// the options a field decides for every chunk itself
const FIELD_OPTIONS = ['geometry', 'material', 'capacity', 'grow', 'maxCapacity'] as const;

/** Where a sprite of a {@link SpriteField} stands: its foot, in the local space of the field. */
export interface SpriteFieldPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * A sprite of a {@link SpriteField}: the API of its kind, forwarded to the sprite wherever it lives
 * now, and `alive` — `false` once the sprite is freed.
 */
export type SpriteFieldHandle<Api extends object> = Api & {readonly alive: boolean};

/**
 * The options of a {@link SpriteField}: those of `FeatureSprites` that every chunk shares, beside
 * `chunkSize` and `extent`. `geometry`, `material`, `capacity`, `grow` and `maxCapacity` are the
 * field's: it builds, sizes and grows its chunks itself.
 */
export interface SpriteFieldOptions<Api extends object>
  extends Omit<FeatureSpritesOptions<Api>, 'geometry' | 'material' | 'capacity' | 'grow' | 'maxCapacity'> {
  /** The side of a square of the ground, in units of the scene; a finite number above 0. */
  chunkSize: number;
  /**
   * How far a sprite reaches out of its foot, leaning and swaying — and what a pass draws of it, the
   * length of a shadow: the passes of a chunk are culled with its sphere; a finite number above 0.
   */
  extent: number;
  /**
   * Every attribute of the kind is static on every chunk — a feature that is dynamic by default as
   * well, `Fade`, `Flash`, `Rotation` — so that a frame without a write uploads nothing: a write
   * through a handle marks its sprite. An attribute or usage word named in `dynamic` or `stream` is
   * uploaded with every `update()` instead, for a value written straight into a sprite of a chunk.
   */
  attributeUsage?: FeatureSpritesOptions<Api>['attributeUsage'];
}

// a handle keeps its place under symbol keys, which no name of a sprite API meets
const chunkKey = Symbol('chunk');
const spriteKey = Symbol('sprite');
const lastValuesKey = Symbol('lastValues');
const writtenKey = Symbol('written');

interface Chunk<Api extends object> {
  readonly key: number;
  readonly col: number;
  readonly row: number;
  readonly sprites: FeatureSprites<Api>;
  readonly handles: Set<Planted<Api>>;
  // the sphere around the feet of the sprites, widened by extent, and the geometry it was set on: a
  // growth puts another geometry into the slot
  readonly sphere: Sphere;
  sphereGeometry: FeatureSpritesGeometry<Api> | undefined;
  boundsDirty: boolean;
}

// the values of a freed sprite: one array per attribute over the slots of its chunk — a clear() copies
// each chunk out once —, and the slot of the sprite in them
interface LastValues {
  readonly arrays: Record<string, TypedArray | undefined>;
  readonly slot: number;
}

type Planted<Api extends object> = FieldHandle<Api> & {
  alive: boolean;
  [chunkKey]: Chunk<Api> | undefined;
  [spriteKey]: (Api & VO) | undefined;
  [lastValuesKey]: LastValues | undefined;
  // whether the handle stands in the list of the handles written since the last update()
  [writtenKey]: boolean;
};

// the answer of liveSpriteOf(), overwritten by each call: an impostor field reads it on every write to a near object
const live: {sprite: unknown; pool: unknown} = {sprite: undefined, pool: undefined};

/**
 * @internal The live sprite of a handle of any {@link SpriteField} and the pool it lives in;
 * `undefined` for a freed handle. The pool is read at each call: a growth replaces it. One record,
 * overwritten by the next call — read it before calling again.
 */
export function liveSpriteOf<Api extends object>(
  handle: SpriteFieldHandle<Api>,
): {readonly sprite: Api & VO; readonly pool: VertexObjectPool<Api & VO>} | undefined {
  const planted = handle as unknown as Planted<Api>;
  const sprite = planted[spriteKey];
  if (sprite === undefined) return undefined;
  live.sprite = sprite;
  live.pool = planted[chunkKey]!.sprites.spritePool;
  return live as {sprite: Api & VO; pool: VertexObjectPool<Api & VO>};
}

/**
 * What the neighbours read and call of a {@link SpriteField}, filled in by its `static` block. Not part of the public API.
 * @internal
 */
export const SpriteFieldInternals: {
  /** The uniform nodes of the field's reference chunk: every value `setUniform()` wrote; `undefined` once disposed. */
  uniformsOf(field: SpriteField<object>): Readonly<Record<string, SpriteUniformNode>> | undefined;
  /** Whether `dispose()` has run on the field. */
  isDisposed(field: SpriteField<object>): boolean;
  /**
   * `freeInstance()` of each of `handles`, none named twice; a chunk they fill alone goes in one piece, for a tenth
   * of the time and less.
   */
  free(field: SpriteField<object>, handles: readonly SpriteFieldHandle<object>[]): void;
} = {
  free: unfilledInternal('SpriteFieldInternals.free()'),
  uniformsOf: unfilledInternal('SpriteFieldInternals.uniformsOf()'),
  isDisposed: unfilledInternal('SpriteFieldInternals.isDisposed()'),
};

/**
 * Standing sprites of one kind, cut into squares of the ground — the XZ plane of the field, whatever
 * the height of a sprite. The sprites of a square are drawn by one `FeatureSprites`, a chunk, culled
 * against the view; without `passes` every chunk draws with one material the field builds, so the
 * shader is built once. Every sprite is reached through a handle, an object of the field that
 * forwards the API of the kind to the sprite.
 *
 * Every attribute is static unless `attributeUsage` names it `dynamic` or `stream`: a frame without
 * a write uploads nothing.
 *
 * The field owns its chunks and the material it built; a texture handed in stays the caller's.
 * Call {@link update} once per frame before rendering.
 */
export class SpriteField<Api extends object> extends Group {
  /** The sprite kind every chunk draws, handed to the constructor. */
  readonly kind: SpriteKind<Api>;
  /** The side of a square of the ground, in units of the scene. */
  readonly chunkSize: number;

  #extent: number;
  readonly #chunks = new Map<number, Chunk<Api>>();
  // the same chunks in a dense array, for the loops of every frame: a loop over the map builds an iterator
  readonly #chunkList: Chunk<Api>[] = [];
  // what every chunk is built with beside its capacity
  readonly #chunkOptions: FeatureSpritesOptions<Api>;
  // the material every chunk shares; undefined with passes, where each chunk builds its own
  #material: FeatureSpritesMaterial<Api> | undefined;
  // a chunk of one sprite that never joins the field: it holds the material of the field — the shared one,
  // or with passes one of its own — so that setUniform() and the others refuse in the words of
  // FeatureSprites with no chunk built, and getTexture() answers then
  #reference: FeatureSprites<Api> | undefined;
  // with passes every chunk has a material of its own: the last uniform values and textures by name, and
  // the bindings, which live on the sprites in either case; a chunk built later starts with them
  readonly #uniformValues = new Map<string, [number, number?, number?, number?]>();
  readonly #textures = new Map<string, Texture>();
  readonly #bindings = new Map<string, SpriteUniformSource>();
  readonly #Handle: new () => Planted<Api>;

  static {
    SpriteFieldInternals.uniformsOf = (field) => field.#reference?.uniforms;
    SpriteFieldInternals.isDisposed = (field) => field.#disposed;
    SpriteFieldInternals.free = (field, handles) => field.#freeAll(handles);
  }
  // the handles written to since the last update(), each once: the first #writtenCount entries. A
  // Set's clear() lets go of its table, and the writes of the next frame would allocate it anew
  readonly #written: (Planted<Api> | undefined)[] = [];
  #writtenCount = 0;
  // a pool of one slot on the layout of every chunk, plain memory without a gpu side: a freed handle
  // reads the values it had out of its sprite here, which outlives dispose()
  readonly #scratch: VertexObjectPool<Api & VO>;
  readonly #scratchSprite: Api & VO;
  #scratchHolds: Planted<Api> | undefined;
  #disposed = false;

  /**
   * @throws a `TypeError` for a kind that did not come from `defineSprite()`, for a kind without
   *   `InstancePosition`, for options that are no object or that hold `geometry`, `material`,
   *   `capacity`, `grow` or `maxCapacity`, and for an `attributeUsage` that is no object; a
   *   `RangeError` for a `chunkSize` or an `extent` that is no finite number above 0; and what
   *   `FeatureSprites` and `FeatureSpritesMaterial` refuse of the options, in their words. A
   *   constructor that throws leaves nothing built.
   */
  constructor(kind: SpriteKind<Api>, options: SpriteFieldOptions<Api>) {
    checkSpriteKind(kind, NEW);
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object, got ${describeValue(options)}`);
    }
    if (!kind.features.includes(InstancePosition)) {
      throw new TypeError(`${NEW}: the kind has no InstancePosition — a field places its sprites by their foot`);
    }
    const {chunkSize, extent, attributeUsage, baseArgs, passes, ...materialParameters} = options;
    assertPositiveFinite(chunkSize, NEW, 'chunkSize');
    assertPositiveFinite(extent, NEW, 'extent');
    const taken = FIELD_OPTIONS.filter((name) => (options as unknown as Record<string, unknown>)[name] !== undefined);
    if (taken.length > 0) {
      throw new TypeError(
        `${NEW}: ${taken.join(', ')} ${taken.length === 1 ? 'is' : 'are'} the field's — it sizes and grows its chunks itself`,
      );
    }
    checkAttributeUsage(attributeUsage, NEW);
    // a sprite of a field stands still, and a frame without a write uploads nothing: every attribute is
    // static, a feature's dynamic default included; a name in dynamic or stream wins over static
    const usage = {...attributeUsage, static: [...(attributeUsage?.static ?? []), ...Object.keys(kind.description.attributes)]};

    // FeatureSprites refuses a material handed in beside passes, so with passes every chunk builds its own
    const material = passes == null || passes.length === 0 ? new FeatureSpritesMaterial(kind, materialParameters) : undefined;
    const chunkOptions: FeatureSpritesOptions<Api> =
      material != null
        ? {attributeUsage: usage, baseArgs, material}
        : {...materialParameters, attributeUsage: usage, baseArgs, passes};
    let probe: FeatureSprites<Api>;
    try {
      // a chunk of one sprite, built before the field holds anything: it refuses what every chunk
      // would refuse, in the words of FeatureSprites
      probe = new FeatureSprites(kind, {...chunkOptions, capacity: 1, grow: true});
    } catch (error) {
      material?.dispose();
      throw error;
    }
    // every chunk cuts its sprites to a descriptor of its own on the same kind and usage, so the
    // layout of the probe — its accessors, its attribute names — is the layout of every chunk
    const descriptor = probe.spritePool!.descriptor;

    super();
    this.name = 'twopoint5d.SpriteField';
    this.kind = kind;
    this.chunkSize = chunkSize;
    this.#extent = extent;
    this.#material = material;
    this.#reference = probe;
    this.#chunkOptions = chunkOptions;
    this.#scratch = new VertexObjectPool<Api & VO>(descriptor, 1);
    this.#scratchSprite = expectDefined(this.#scratch.createVO(), 'the scratch sprite');

    const host: HandleHost<Api> = {
      spriteOf: (handle) => this.#spriteOf(handle as Planted<Api>),
      spriteToWrite: (handle) => this.#spriteToWrite(handle as Planted<Api>),
      written: (handle) => this.#noteWrite(handle as Planted<Api>),
    };
    const Base = createHandleClass<Api>(descriptor.voPrototype, host) as unknown as new () => object;
    this.#Handle = class extends Base {
      [chunkKey]: Chunk<Api> | undefined = undefined;
      [spriteKey]: (Api & VO) | undefined = undefined;
      [lastValuesKey]: LastValues | undefined = undefined;
      [writtenKey] = false;
    } as unknown as new () => Planted<Api>;
  }

  /**
   * How far a sprite reaches out of its foot, leaning and swaying, and what a pass draws of it. Set
   * it later when a larger sprite is planted: the next {@link update} sets every sphere anew.
   *
   * @throws a `RangeError` for a value that is no finite number above 0; the old value stays
   */
  get extent(): number {
    return this.#extent;
  }

  set extent(value: number) {
    assertPositiveFinite(value, EXTENT, 'extent');
    this.#extent = value;
    for (const chunk of this.#chunkList) chunk.boundsDirty = true;
  }

  /**
   * The uniform nodes of the field's sprites, the ones {@link setUniform} writes — present from
   * construction, before the first plant, so a ground that reads them (`lightPatchesAt(positionWorld,
   * field.uniforms!)`) can be built first and follows every `setUniform()`; `undefined` once disposed.
   */
  get uniforms(): Readonly<Record<string, SpriteUniformNode>> | undefined {
    return this.#reference?.uniforms;
  }

  /** The chunks of the field now, one `FeatureSprites` per square that holds sprites: a fresh frozen array per read. */
  get chunks(): readonly FeatureSprites<Api>[] {
    return Object.freeze(this.#chunkList.map((chunk) => chunk.sprites));
  }

  /**
   * Plants a sprite at each place, in the chunk of its square: a square without a chunk gets one
   * with the capacity of its places, and every chunk is built before the first sprite. Then `init`
   * is called with each handle, its place and its index, in the order of `places`. Once disposed it
   * plants nothing and answers an empty list.
   *
   * @returns the handles, in the order of `places`
   * @throws a `TypeError` for `places` that are no list, a place that is no object and an `init`
   *   that is no function, a `RangeError` for a place whose `x`, `y` or `z` is no finite number, for
   *   a place outside the squares a field tells apart — `floor(x / chunkSize)` and
   *   `floor(z / chunkSize)` within [-33554432, 33554431] — and for a square that would hold more
   *   sprites than a chunk holds, 2^24 — each before anything is planted —, what
   *   `FeatureSprites` refuses of a chunk, with nothing of this call left built, and what `init`
   *   throws, as it throws: `init` is called no further, every sprite stays planted, and the handles
   *   `init` was not handed are reached through {@link forEachWithin} alone
   */
  plant(
    places: readonly SpriteFieldPlace[],
    init?: (handle: SpriteFieldHandle<Api>, place: SpriteFieldPlace, index: number) => void,
  ): SpriteFieldHandle<Api>[] {
    if (!Array.isArray(places)) {
      throw new TypeError(`${PLANT}: places is a list of {x, y, z}, got ${describeValue(places)}`);
    }
    if (init !== undefined && typeof init !== 'function') {
      throw new TypeError(`${PLANT}: init must be a function, got ${describeValue(init)}`);
    }
    const keys = new Array<number>(places.length);
    const squares = new Map<number, {col: number; row: number; count: number}>();
    for (let i = 0; i < places.length; i++) {
      const place: unknown = places[i];
      if (!isRecord(place)) {
        throw new TypeError(`${PLANT}: places[${i}] must be an object {x, y, z}, got ${describeValue(place)}`);
      }
      const x = assertFinite(place['x'], PLANT, `places[${i}].x`);
      const y = assertFinite(place['y'], PLANT, `places[${i}].y`);
      const z = assertFinite(place['z'], PLANT, `places[${i}].z`);
      // the square of the foot as stored, in float32, where update() and forEachWithin() read it
      const col = Math.floor(Math.fround(x) / this.chunkSize);
      const row = Math.floor(Math.fround(z) / this.chunkSize);
      if (!isSquare(col, row)) {
        throw new RangeError(`${PLANT}: places[${i}] lies ${OUTSIDE_SQUARES}, got ${describeValue({x, y, z})}`);
      }
      const key = packTileCoords(col, row);
      keys[i] = key;
      const square = squares.get(key);
      if (square === undefined) squares.set(key, {col, row, count: 1});
      else square.count++;
    }
    // a chunk refuses a sprite only beyond its maxCapacity, so plant() refuses before it builds
    for (const [key, {col, row, count}] of squares) {
      const chunk = this.#chunks.get(key);
      const held = (chunk === undefined ? 0 : chunk.sprites.spritePool!.usedCount) + count;
      if (held > MAX_SPRITES_PER_MESH) {
        throw new RangeError(
          `${PLANT}: the square (${col}, ${row}) would hold ${held} sprites, more than the ${MAX_SPRITES_PER_MESH} a chunk holds — give the field a smaller chunkSize`,
        );
      }
    }
    if (this.#disposed) return [];

    const built: Chunk<Api>[] = [];
    try {
      for (const [key, {col, row, count}] of squares) {
        if (!this.#chunks.has(key)) built.push(this.#createChunk(key, col, row, count));
      }
    } catch (error) {
      for (const chunk of built) this.#dropChunk(chunk);
      throw error;
    }

    const handles = places.map(({x, y, z}, i) => this.#plantAt(this.#chunks.get(keys[i]!)!, x, y, z));
    if (init !== undefined) {
      for (let i = 0; i < handles.length; i++) init(handles[i]!, places[i]!, i);
    }
    return handles;
  }

  /**
   * Plants one sprite at `(x, y, z)`, in the chunk of its square: a square without a chunk gets one
   * of 64 sprites, and a full chunk grows to twice its capacity, without a note on the console. Never
   * answers `undefined`.
   *
   * @throws a `RangeError` for an `x`, `y` or `z` that is no finite number, for a place outside the
   *   squares a field tells apart — `floor(x / chunkSize)` and `floor(z / chunkSize)` within
   *   [-33554432, 33554431] — and for a square whose chunk holds 2^24 sprites, the most a chunk
   *   holds; an `Error` once disposed. Nothing is planted then
   */
  createInstance(x: number, y: number, z: number): SpriteFieldHandle<Api> {
    assertFinite(x, CREATE, 'x');
    assertFinite(y, CREATE, 'y');
    assertFinite(z, CREATE, 'z');
    const col = Math.floor(Math.fround(x) / this.chunkSize);
    const row = Math.floor(Math.fround(z) / this.chunkSize);
    if (!isSquare(col, row))
      throw new RangeError(`${CREATE}: the place lies ${OUTSIDE_SQUARES}, got ${describeValue({x, y, z})}`);
    if (this.#disposed) throw new Error(`${CREATE}: the field is disposed`);
    const key = packTileCoords(col, row);
    const chunk = this.#chunks.get(key) ?? this.#createChunk(key, col, row, GROWING_CAPACITY);
    if (chunk.sprites.spritePool!.usedCount >= MAX_SPRITES_PER_MESH) {
      throw new RangeError(
        `${CREATE}: the square (${col}, ${row}) is full — a chunk holds at most ${MAX_SPRITES_PER_MESH} sprites; give the field a smaller chunkSize`,
      );
    }
    return this.#plantAt(chunk, x, y, z);
  }

  /**
   * Calls `callback` with every handle whose foot lies within the circle of `radius` around
   * `(x, z)` on the ground — `(hx − x)² + (hz − z)² ≤ radius²`, whatever the height —, reading only
   * the chunks whose squares the circle touches; a handle written to a new place counts there before
   * {@link update} moves it into the chunk of its square. The order is unspecified. The callback may free,
   * plant and write: it runs once the circle is read, and a handle freed before its turn is left out.
   *
   * @throws a `RangeError` for an `x` or a `z` that is no finite number and a `radius` that is no
   *   finite number above 0, a `TypeError` for a `callback` that is no function
   */
  forEachWithin(x: number, z: number, radius: number, callback: (handle: SpriteFieldHandle<Api>) => void): void {
    assertFinite(x, WITHIN, 'x');
    assertFinite(z, WITHIN, 'z');
    assertPositiveFinite(radius, WITHIN, 'radius');
    if (typeof callback !== 'function') {
      throw new TypeError(`${WITHIN}: callback must be a function, got ${describeValue(callback)}`);
    }
    const size = this.chunkSize;
    const col0 = Math.floor((x - radius) / size);
    const col1 = Math.floor((x + radius) / size);
    const row0 = Math.floor((z - radius) / size);
    const row1 = Math.floor((z + radius) / size);
    const found: Planted<Api>[] = [];
    const chunks = this.#chunkList;
    if ((col1 - col0 + 1) * (row1 - row0 + 1) <= chunks.length && isSquare(col0, row0) && isSquare(col1, row1)) {
      for (let row = row0; row <= row1; row++) {
        for (let col = col0; col <= col1; col++) {
          const chunk = this.#chunks.get(packTileCoords(col, row));
          if (chunk !== undefined) this.#collectWithin(chunk, x, z, radius, found);
        }
      }
    } else {
      // a box of more squares than there are chunks — or beyond the squares told apart — reads the chunks instead
      for (const chunk of chunks) {
        if (chunk.col >= col0 && chunk.col <= col1 && chunk.row >= row0 && chunk.row <= row1) {
          this.#collectWithin(chunk, x, z, radius, found);
        }
      }
    }
    // a handle written across a border stays in the chunk it left until update(): a written handle in a
    // chunk outside the box is tested on its own, one inside was tested with its chunk
    const written = this.#written;
    for (let i = 0; i < this.#writtenCount; i++) {
      const handle = written[i]!;
      if (!handle.alive) continue;
      const {col, row} = handle[chunkKey]!;
      if ((col < col0 || col > col1 || row < row0 || row > row1) && this.#isWithin(handle, x, z, radius)) found.push(handle);
    }
    for (const handle of found) {
      if (handle.alive) callback(handle);
    }
  }

  /**
   * Takes the sprite of `handle` away; its `alive` is `false`, its accessors read the values the
   * sprite had, and every write and every method call — one that only reads included — throws from
   * then on. The chunk the sprite leaves empty is disposed. Does nothing for a freed handle and for a
   * handle of another field.
   */
  freeInstance(handle: SpriteFieldHandle<Api>): void {
    if (!(handle instanceof this.#Handle) || !handle.alive) return;
    const chunk = handle[chunkKey]!;
    const sprite = handle[spriteKey]!;
    const {buffer} = chunk.sprites.spritePool!;
    const slot = VOUtils.getIndex(sprite);
    this.#retire(handle, buffer.toAttributeArrays(buffer.attributeNames as string[], slot, slot + 1), 0);
    chunk.handles.delete(handle);
    if (chunk.handles.size === 0) {
      this.#dropChunk(chunk);
    } else {
      chunk.sprites.freeSprite(sprite);
      chunk.boundsDirty = true;
    }
  }

  /**
   * Takes every sprite away and disposes every chunk, for a field planted anew; every handle is
   * freed. Unlike `Object3D#clear()`, which it overrides, it leaves a child the caller added.
   */
  override clear(): this {
    for (const chunk of this.#chunkList) {
      this.#retireChunk(chunk);
      chunk.sprites.dispose();
    }
    this.#chunks.clear();
    this.#chunkList.length = 0;
    // every handle is freed: the list lets go of them, which forEachWithin() has read before a callback runs
    this.#written.fill(undefined, 0, this.#writtenCount);
    this.#writtenCount = 0;
    return this;
  }

  /**
   * Call it once per frame, before rendering. Moves every sprite written across the border of its
   * square since the last call into the chunk of its new square — a chunk built where missing, the
   * chunk it left disposed where it emptied, its handle the same —, sets the bounding sphere of
   * every chunk whose sprites changed or that grew, then updates every chunk — see
   * `FeatureSprites#update()`. Allocates nothing in a frame without a move.
   *
   * @throws a `RangeError`, once every chunk is updated, for a handle written to a place outside the
   *   squares a field tells apart, or into a square whose chunk holds 2^24 sprites; its sprite stays
   *   in the chunk it was in, and a later write to a place within moves it. What the `update()` of a
   *   chunk throws — a bound source or a `visible` hook of a pass — keeps neither another chunk nor
   *   its own upload from the frame, and comes out with them. Several as an `AggregateError`
   */
  update(): void {
    let errors: unknown[] | undefined;
    const written = this.#written;
    for (let i = 0; i < this.#writtenCount; i++) {
      const handle = written[i]!;
      written[i] = undefined;
      handle[writtenKey] = false;
      // a handle freed since its write has no sprite to move
      if (!handle.alive) continue;
      try {
        errors = this.#follow(handle, errors);
      } catch (error) {
        // a chunk FeatureSprites refuses to build or grow leaves the sprite where it was, as a refused
        // move does; the list, the bounds and the uploads of the frame go on
        (errors ??= []).push(error);
      }
    }
    this.#writtenCount = 0;

    const chunks = this.#chunkList;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]!;
      if (chunk.boundsDirty || chunk.sprites.geometry !== chunk.sphereGeometry) this.#bound(chunk);
    }
    for (let i = 0; i < chunks.length; i++) {
      try {
        chunks[i]!.sprites.update();
      } catch (error) {
        // a chunk throws after its own upload: the chunks after it upload and write their bindings as well
        (errors ??= []).push(error);
      }
    }
    if (errors !== undefined) throwCollected(errors, `${UPDATE}: more than one move was refused or chunk threw`);
  }

  /**
   * Releases every chunk and the material the field built; a texture handed in stays the caller's.
   * Every handle is freed, as by {@link clear}. The field leaves the scene graph first and fires
   * three's `dispose` event. Afterwards `chunks` is empty and `plant()` plants nothing. A second call
   * does nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.removeFromParent();
    super.dispose();
    this.clear();
    this.#reference?.dispose();
    this.#reference = undefined;
    this.#material?.dispose();
    this.#material = undefined;
    this.#uniformValues.clear();
    this.#textures.clear();
    this.#bindings.clear();
  }

  /**
   * Writes a uniform of every chunk at once: without `passes` the chunks share one material and it
   * is written once, with `passes` every chunk is written and a chunk built later starts with the
   * value. A `setUniform()` on a bound name holds until the next {@link update}. Does nothing once
   * disposed.
   *
   * @throws what `FeatureSprites#setUniform()` refuses — a name the kind does not declare, a value
   *   of another type —, in its words, with nothing written
   */
  setUniform(name: string, x: number, y?: number, z?: number, w?: number): void {
    const reference = this.#reference;
    if (reference === undefined) return;
    reference.setUniform(name, x, y, z, w);
    if (this.#material !== undefined) return;
    this.#recordUniform(name, x, y, z, w);
    const chunks = this.#chunkList;
    for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.setUniform(name, x, y, z, w);
  }

  /**
   * Binds the uniform `name` to `source` on every chunk and on every chunk built later: each
   * {@link update} writes it, in the local space of the field — the chunks lie at its origin. A
   * binding of the same name is replaced. The nodes a source reads stay the caller's. Does nothing
   * once disposed.
   *
   * @throws what `FeatureSprites#bindUniform()` refuses, in its words, with nothing bound
   */
  bindUniform(name: string, source: SpriteUniformSource): void {
    const reference = this.#reference;
    if (reference === undefined) return;
    reference.bindUniform(name, source);
    this.#bindings.set(name, source);
    const chunks = this.#chunkList;
    for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.bindUniform(name, source);
  }

  /**
   * Ends the binding of `name` on every chunk; the uniform keeps the value written last, and with
   * `passes` a chunk built later starts with it. Does nothing without one.
   */
  unbindUniform(name: string): void {
    this.#reference?.unbindUniform(name);
    const chunks = this.#chunkList;
    if (this.#bindings.delete(name) && this.#material === undefined && chunks.length > 0) {
      // the binding wrote every chunk alike; without a chunk it wrote none, and the record stands
      const value = chunks[0]!.sprites.uniforms![name]!.value as Vector4;
      this.#recordUniform(name, value.x, value.y, value.z, value.w);
    }
    for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.unbindUniform(name);
  }

  /** The texture `name` as {@link setTexture} set it — also while the field has no chunk; `undefined` while it is unset, and once disposed. */
  getTexture(name: string): Texture | undefined {
    return this.#reference?.getTexture(name);
  }

  /**
   * Sets the texture `name` for every chunk, as {@link setUniform} writes a uniform; it stays the
   * caller's, and `dispose()` leaves it alone. Does nothing once disposed.
   *
   * @throws what `FeatureSprites#setTexture()` refuses — a value that is no three.js Texture,
   *   `undefined` and `null` apart, which unset it; an unknown name —, in its words, with nothing set
   */
  setTexture(name: string, texture: Texture | undefined): void {
    const reference = this.#reference;
    if (reference === undefined) return;
    reference.setTexture(name, texture);
    if (this.#material !== undefined) return;
    if (texture == null) this.#textures.delete(name);
    else this.#textures.set(name, texture);
    const chunks = this.#chunkList;
    for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.setTexture(name, texture);
  }

  /**
   * Re-reads the texture `name` in every chunk once a loader filled in its image or its filters
   * changed; see `FeatureSprites#touchTexture()`. Does nothing once disposed.
   */
  touchTexture(name: string): void {
    this.#reference?.touchTexture(name);
    if (this.#material !== undefined) return;
    const chunks = this.#chunkList;
    for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.touchTexture(name);
  }

  #createChunk(key: number, col: number, row: number, capacity: number): Chunk<Api> {
    const sprites = new FeatureSprites(this.kind, {...this.#chunkOptions, capacity, grow: true});
    sprites.frustumCulled = true;
    // a pass mesh draws the geometry of the chunk, its sphere included, also once a growth replaced it
    for (const mesh of Object.values(sprites.passes)) mesh.frustumCulled = true;
    // the field grows its chunks on purpose: the note is for a page that sized its pool itself
    sprites.muteGrowthNote();
    const chunk: Chunk<Api> = {
      key,
      col,
      row,
      sprites,
      handles: new Set(),
      sphere: new Sphere(),
      sphereGeometry: undefined,
      boundsDirty: true,
    };
    try {
      for (const [name, [x, y, z, w]] of this.#uniformValues) sprites.setUniform(name, x, y, z, w);
      for (const [name, texture] of this.#textures) sprites.setTexture(name, texture);
      for (const [name, source] of this.#bindings) sprites.bindUniform(name, source);
    } catch (error) {
      sprites.dispose();
      throw error;
    }
    this.#chunks.set(key, chunk);
    this.#chunkList.push(chunk);
    this.add(sprites);
    return chunk;
  }

  #dropChunk(chunk: Chunk<Api>): void {
    this.#chunks.delete(chunk.key);
    // the last chunk takes the place of the one that goes
    const list = this.#chunkList;
    const last = list.pop()!;
    if (last !== chunk) list[list.indexOf(chunk)] = last;
    // leaves the field as it goes
    chunk.sprites.dispose();
  }

  #plantAt(chunk: Chunk<Api>, x: number, y: number, z: number): Planted<Api> {
    // a chunk grows and refuses only at its maxCapacity, which every caller checks before
    const sprite = expectDefined(chunk.sprites.createSprite(), 'a sprite of the chunk');
    (sprite as unknown as InstancePositionApi).setInstancePosition(x, y, z);
    const handle = new this.#Handle();
    handle[chunkKey] = chunk;
    handle[spriteKey] = sprite;
    chunk.handles.add(handle);
    chunk.boundsDirty = true;
    return handle;
  }

  // every write through a handle: static attributes reach the gpu only once marked, and update()
  // looks at the square of the handle once
  #noteWrite(handle: Planted<Api>): void {
    handle[chunkKey]!.sprites.spritePool!.touchVO(handle[spriteKey]!);
    if (handle[writtenKey]) return;
    handle[writtenKey] = true;
    this.#written[this.#writtenCount++] = handle;
  }

  // moves the sprite of a written handle into the chunk of the square it stands in now, and marks the
  // bounds that changed; answers the errors with the refusal of a move added
  #follow(handle: Planted<Api>, errors: unknown[] | undefined): unknown[] | undefined {
    const chunk = handle[chunkKey]!;
    const sprite = handle[spriteKey]!;
    chunk.boundsDirty = true;
    // the position straight from the buffer: a getter V8 leaves un-inlined boxes the fraction it answers
    const pool = chunk.sprites.spritePool!;
    const layout = pool.buffer.bufferAttributes.get('instancePosition')!;
    const record = pool.buffer.buffers.get(layout.bufferName)!;
    const positions = record.typedArray!;
    const slot = VOUtils.getIndex(sprite);
    const p = slot * pool.descriptor.vertexCount * record.itemSize + layout.offset;
    const col = Math.floor(positions[p]! / this.chunkSize);
    const row = Math.floor(positions[p + 2]! / this.chunkSize);
    if (col === chunk.col && row === chunk.row) return errors;

    const stays = '; its sprite stays in the chunk it was in';
    if (!isSquare(col, row)) {
      const place = {x: positions[p]!, y: positions[p + 1]!, z: positions[p + 2]!};
      (errors ??= []).push(
        new RangeError(`${UPDATE}: a handle was moved ${OUTSIDE_SQUARES}, got ${describeValue(place)}${stays}`),
      );
      return errors;
    }
    const key = packTileCoords(col, row);
    const target = this.#chunks.get(key) ?? this.#createChunk(key, col, row, GROWING_CAPACITY);
    if (target.sprites.spritePool!.usedCount >= MAX_SPRITES_PER_MESH) {
      (errors ??= []).push(
        new RangeError(
          `${UPDATE}: a handle was moved into the square (${col}, ${row}), which is full — a chunk holds at most ${MAX_SPRITES_PER_MESH} sprites${stays}`,
        ),
      );
      return errors;
    }
    const next = expectDefined(target.sprites.createSprite(), 'a sprite of the chunk');
    // read after createSprite(): a growth replaces the pool of the target
    const into = target.sprites.spritePool!;
    const values = pool.buffer.toAttributeArrays(pool.buffer.attributeNames as string[], slot, slot + 1);
    into.buffer.copyAttributes(values as Record<string, TypedArray>, VOUtils.getIndex(next));
    into.touchVO(next);

    chunk.handles.delete(handle);
    if (chunk.handles.size === 0) this.#dropChunk(chunk);
    else chunk.sprites.freeSprite(sprite);
    target.handles.add(handle);
    target.boundsDirty = true;
    handle[chunkKey] = target;
    handle[spriteKey] = next;
    return errors;
  }

  // the sphere around the feet of the sprites — the centre of the box of their instancePosition and
  // half its diagonal — widened by extent, read straight from the buffer as #follow() reads it
  #bound(chunk: Chunk<Api>): void {
    const geometry = chunk.sprites.geometry!;
    const pool = geometry.instancedPool;
    const layout = pool.buffer.bufferAttributes.get('instancePosition')!;
    const record = pool.buffer.buffers.get(layout.bufferName)!;
    const positions = record.typedArray!;
    const stride = pool.descriptor.vertexCount * record.itemSize;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    // a chunk holds a sprite at least: an empty one is dropped
    for (let i = 0, p = layout.offset; i < pool.usedCount; i++, p += stride) {
      const x = positions[p]!;
      const y = positions[p + 1]!;
      const z = positions[p + 2]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const dx = maxX - minX;
    const dy = maxY - minY;
    const dz = maxZ - minZ;
    const {sphere} = chunk;
    sphere.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    sphere.radius = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2 + this.#extent;
    geometry.boundingSphere = sphere;
    chunk.sphereGeometry = geometry;
    chunk.boundsDirty = false;
  }

  #collectWithin(chunk: Chunk<Api>, x: number, z: number, radius: number, found: Planted<Api>[]): void {
    for (const handle of chunk.handles) {
      if (this.#isWithin(handle, x, z, radius)) found.push(handle);
    }
  }

  #isWithin(handle: Planted<Api>, x: number, z: number, radius: number): boolean {
    const foot = handle[spriteKey] as unknown as InstancePositionApi;
    const dx = foot.x - x;
    const dz = foot.z - z;
    return dx * dx + dz * dz <= radius * radius;
  }

  // the record of the uniform `name`, overwritten in place: setUniform() runs every frame
  #recordUniform(name: string, x: number, y?: number, z?: number, w?: number): void {
    const values = this.#uniformValues.get(name);
    if (values === undefined) {
      this.#uniformValues.set(name, [x, y, z, w]);
    } else {
      values[0] = x;
      values[1] = y;
      values[2] = z;
      values[3] = w;
    }
  }

  // frees the handle, keeping the values of its sprite — `slot` in `arrays`; the sprite itself stays in
  // its chunk
  #retire(handle: Planted<Api>, arrays: Record<string, TypedArray | undefined>, slot: number): void {
    handle[lastValuesKey] = {arrays, slot};
    handle[chunkKey] = undefined;
    handle[spriteKey] = undefined;
    // an entry in the list of the written handles stays until update() or clear(): update() passes over
    // a freed handle
    handle.alive = false;
  }

  // frees every handle of the chunk: the values of all its sprites are read at once and shared by them
  #retireChunk(chunk: Chunk<Api>): void {
    const pool = chunk.sprites.spritePool!;
    const arrays = pool.buffer.toAttributeArrays(pool.buffer.attributeNames as string[], 0, pool.usedCount);
    for (const handle of chunk.handles) this.#retire(handle, arrays, VOUtils.getIndex(handle[spriteKey]!));
  }

  #freeAll(handles: readonly SpriteFieldHandle<Api>[]): void {
    // how many sprites each chunk loses: one that loses all of them moves none into a freed slot
    const losses = new Map<Chunk<Api>, number>();
    for (const handle of handles) {
      if (!(handle instanceof this.#Handle) || !handle.alive) continue;
      const chunk = handle[chunkKey]!;
      losses.set(chunk, (losses.get(chunk) ?? 0) + 1);
    }
    for (const [chunk, lost] of losses) {
      if (lost < chunk.handles.size) continue;
      this.#retireChunk(chunk);
      this.#dropChunk(chunk);
    }
    // what is left stands in a chunk that keeps some of its sprites
    for (const handle of handles) this.freeInstance(handle);
  }

  #spriteOf(handle: Planted<Api>): Api & VO {
    const sprite = handle[spriteKey];
    if (sprite !== undefined) return sprite;
    if (this.#scratchHolds !== handle) {
      const {arrays, slot} = handle[lastValuesKey]!;
      const {descriptor} = this.#scratch;
      const values: Record<string, TypedArray> = {};
      for (const [name, array] of Object.entries(arrays)) {
        const length = descriptor.getAttribute(name)!.size * descriptor.vertexCount;
        values[name] = array!.subarray(slot * length, (slot + 1) * length);
      }
      this.#scratch.buffer.copyAttributes(values, 0);
      this.#scratchHolds = handle;
    }
    return this.#scratchSprite;
  }

  #spriteToWrite(handle: Planted<Api>): Api & VO {
    const sprite = handle[spriteKey];
    if (sprite === undefined) throw new Error(`${WHERE}: the handle was freed — check handle.alive before writing`);
    return sprite;
  }
}
