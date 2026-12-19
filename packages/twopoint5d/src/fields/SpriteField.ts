import {Group} from 'three/webgpu';
import {packTileCoords} from '../map2d/packedTileKey.js';
import {checkAttributeUsage} from '../sprites/attributeUsage.js';
import {checkSpriteKind, type SpriteKind} from '../sprites/defineSprite.js';
import {FeatureSprites, type FeatureSpritesOptions} from '../sprites/FeatureSprites/FeatureSprites.js';
import {FeatureSpritesMaterial} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import {InstancePosition, type InstancePositionApi} from '../sprites/features/InstancePosition.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {describeValue} from '../utils/describeValue.js';
import {expectDefined} from '../utils/expectDefined.js';
import {isRecord} from '../utils/isRecord.js';
import type {TypedArray, VO} from '../vertex-objects/types.js';
import {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {VOUtils} from '../vertex-objects/VOUtils.js';
import {createHandleClass, type FieldHandle, type HandleHost} from './fieldHandle.js';

const WHERE = 'SpriteField';
const NEW = 'new SpriteField()';
const PLANT = 'SpriteField#plant()';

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
export type SpriteFieldHandle<Api extends object> = FieldHandle<Api>;

/**
 * The options of a {@link SpriteField}: those of `FeatureSprites` that every chunk shares, beside
 * `chunkSize` and `extent`. `geometry`, `material`, `capacity`, `grow` and `maxCapacity` are the
 * field's: it builds, sizes and grows its chunks itself.
 */
export interface SpriteFieldOptions<Api extends object>
  extends Omit<FeatureSpritesOptions<Api>, 'geometry' | 'material' | 'capacity' | 'grow' | 'maxCapacity'> {
  /** The side of a square of the ground, in units of the scene; a finite number above 0. */
  chunkSize: number;
  /** How far a sprite reaches out of its foot, leaning and swaying; a finite number above 0. */
  extent: number;
}

// a handle keeps its place under symbol keys, which no name of a sprite API meets
const chunkKey = Symbol('chunk');
const spriteKey = Symbol('sprite');
const lastValuesKey = Symbol('lastValues');

interface Chunk<Api extends object> {
  readonly key: number;
  readonly sprites: FeatureSprites<Api>;
  readonly handles: Set<Planted<Api>>;
}

type Planted<Api extends object> = FieldHandle<Api> & {
  alive: boolean;
  [chunkKey]: Chunk<Api> | undefined;
  [spriteKey]: (Api & VO) | undefined;
  // the values of the sprite when it was freed, one array per attribute
  [lastValuesKey]: Record<string, TypedArray | undefined> | undefined;
};

/**
 * Standing sprites of one kind, cut into squares of the ground — the XZ plane of the field, whatever
 * the height of a sprite. The sprites of a square are drawn by one `FeatureSprites`, a chunk, culled
 * against the view; without `passes` every chunk draws with one material the field builds, so the
 * shader is built once. Every sprite is reached through a handle, an object of the field that
 * forwards the API of the kind to the sprite.
 *
 * The field owns its chunks and the material it built; a texture handed in stays the caller's.
 * Call {@link update} once per frame before rendering.
 */
export class SpriteField<Api extends object> extends Group {
  /** The sprite kind every chunk draws, handed to the constructor. */
  readonly kind: SpriteKind<Api>;
  /** The side of a square of the ground, in units of the scene. */
  readonly chunkSize: number;
  /** How far a sprite reaches out of its foot, leaning and swaying. */
  readonly extent: number;

  readonly #chunks = new Map<number, Chunk<Api>>();
  // the same chunks in a dense array, for the loops of every frame: a loop over the map builds an iterator
  readonly #chunkList: Chunk<Api>[] = [];
  // what every chunk is built with beside its capacity
  readonly #chunkOptions: FeatureSpritesOptions<Api>;
  // the material every chunk shares; undefined with passes, where each chunk builds its own
  #material: FeatureSpritesMaterial<Api> | undefined;
  readonly #Handle: new () => Planted<Api>;
  // the handles written to since the last update()
  readonly #written = new Set<Planted<Api>>();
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
    // a sprite of a field stands still
    const usage = {...attributeUsage, static: [...(attributeUsage?.static ?? []), 'position']};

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
    probe.dispose();

    super();
    this.name = 'twopoint5d.SpriteField';
    this.kind = kind;
    this.chunkSize = chunkSize;
    this.extent = extent;
    this.#material = material;
    this.#chunkOptions = chunkOptions;
    this.#scratch = new VertexObjectPool<Api & VO>(descriptor, 1);
    this.#scratchSprite = expectDefined(this.#scratch.createVO(), 'the scratch sprite');

    const host: HandleHost<Api> = {
      spriteOf: (handle) => this.#spriteOf(handle as Planted<Api>),
      spriteToWrite: (handle) => this.#spriteToWrite(handle as Planted<Api>),
      written: (handle) => {
        this.#written.add(handle as Planted<Api>);
      },
    };
    const Base = createHandleClass<Api>(descriptor.voPrototype, host) as unknown as new () => object;
    this.#Handle = class extends Base {
      [chunkKey]: Chunk<Api> | undefined = undefined;
      [spriteKey]: (Api & VO) | undefined = undefined;
      [lastValuesKey]: Record<string, TypedArray | undefined> | undefined = undefined;
    } as unknown as new () => Planted<Api>;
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
   *   that is no function, a `RangeError` for a place whose `x`, `y` or `z` is no finite number —
   *   each before anything is planted —, and what `FeatureSprites` refuses of a chunk, with nothing
   *   of this call left built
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
    const counts = new Map<number, number>();
    for (let i = 0; i < places.length; i++) {
      const place: unknown = places[i];
      if (!isRecord(place)) {
        throw new TypeError(`${PLANT}: places[${i}] must be an object {x, y, z}, got ${describeValue(place)}`);
      }
      const x = assertFinite(place['x'], PLANT, `places[${i}].x`);
      assertFinite(place['y'], PLANT, `places[${i}].y`);
      const z = assertFinite(place['z'], PLANT, `places[${i}].z`);
      const key = this.#squareOf(x, z);
      keys[i] = key;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    if (this.#disposed) return [];

    const built: Chunk<Api>[] = [];
    try {
      for (const [key, count] of counts) {
        if (!this.#chunks.has(key)) built.push(this.#createChunk(key, count));
      }
    } catch (error) {
      for (const chunk of built) this.#dropChunk(chunk);
      throw error;
    }

    const handles = places.map((place, i) => this.#plantAt(this.#chunks.get(keys[i]!)!, place));
    if (init !== undefined) {
      for (let i = 0; i < handles.length; i++) init(handles[i]!, places[i]!, i);
    }
    return handles;
  }

  /**
   * Takes the sprite of `handle` away; the handle reads the values the sprite had and refuses every
   * write from then on, its `alive` is `false`. The chunk the sprite leaves empty is disposed. Does
   * nothing for a freed handle and for a handle of another field.
   */
  freeInstance(handle: SpriteFieldHandle<Api>): void {
    if (!(handle instanceof this.#Handle) || !handle.alive) return;
    const chunk = handle[chunkKey]!;
    const sprite = handle[spriteKey]!;
    this.#retire(handle);
    chunk.handles.delete(handle);
    if (chunk.handles.size === 0) this.#dropChunk(chunk);
    else chunk.sprites.freeSprite(sprite);
  }

  /**
   * Takes every sprite away and disposes every chunk, for a field planted anew; every handle is
   * freed. Unlike `Object3D#clear()`, which it overrides, it leaves a child the caller added.
   */
  override clear(): this {
    for (const chunk of this.#chunkList) {
      for (const handle of chunk.handles) this.#retire(handle);
      chunk.sprites.dispose();
    }
    this.#chunks.clear();
    this.#chunkList.length = 0;
    return this;
  }

  /** Updates every chunk — see `FeatureSprites#update()`. Call it once per frame, before rendering. */
  update(): void {
    const chunks = this.#chunkList;
    for (let i = 0; i < chunks.length; i++) chunks[i]!.sprites.update();
    this.#written.clear();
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
    this.#material?.dispose();
    this.#material = undefined;
  }

  #squareOf(x: number, z: number): number {
    return packTileCoords(Math.floor(x / this.chunkSize), Math.floor(z / this.chunkSize));
  }

  #createChunk(key: number, capacity: number): Chunk<Api> {
    const sprites = new FeatureSprites(this.kind, {...this.#chunkOptions, capacity, grow: true});
    sprites.frustumCulled = true;
    const chunk: Chunk<Api> = {key, sprites, handles: new Set()};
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

  #plantAt(chunk: Chunk<Api>, place: SpriteFieldPlace): Planted<Api> {
    // a chunk grows and never refuses below its maxCapacity of 2 ** 24 sprites
    const sprite = expectDefined(chunk.sprites.createSprite(), 'a sprite of the chunk');
    (sprite as unknown as InstancePositionApi).setInstancePosition(place.x, place.y, place.z);
    const handle = new this.#Handle();
    handle[chunkKey] = chunk;
    handle[spriteKey] = sprite;
    chunk.handles.add(handle);
    return handle;
  }

  // frees the handle, keeping the values of its sprite; the sprite itself stays in its chunk
  #retire(handle: Planted<Api>): void {
    const sprite = handle[spriteKey]!;
    const {buffer} = handle[chunkKey]!.sprites.spritePool!;
    const slot = VOUtils.getIndex(sprite);
    handle[lastValuesKey] = buffer.toAttributeArrays(buffer.attributeNames as string[], slot, slot + 1);
    handle[chunkKey] = undefined;
    handle[spriteKey] = undefined;
    handle.alive = false;
    this.#written.delete(handle);
  }

  #spriteOf(handle: Planted<Api>): Api & VO {
    const sprite = handle[spriteKey];
    if (sprite !== undefined) return sprite;
    if (this.#scratchHolds !== handle) {
      this.#scratch.buffer.copyAttributes(handle[lastValuesKey] as Record<string, TypedArray>, 0);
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
