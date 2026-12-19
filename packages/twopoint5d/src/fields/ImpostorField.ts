import {type Camera, Group, type Material, Sphere, type Vector2} from 'three/webgpu';
import {FeatureMeshes, type FeatureMeshesOptions} from '../meshes/FeatureMeshes.js';
import type {SpriteApiOf} from '../sprites/defineSprite.js';
import type {InstancePosition} from '../sprites/features/InstancePosition.js';
import type {InstanceScale} from '../sprites/features/InstanceScale.js';
import type {Visible} from '../sprites/features/Visible.js';
import type {Yaw} from '../sprites/features/Yaw.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import type {SpriteFeature} from '../sprites/SpriteFeature.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeValue} from '../utils/describeValue.js';
import {isRecord} from '../utils/isRecord.js';
import {throwCollected} from '../utils/throwCollected.js';
import {createHandleClass, type FieldHandle, type HandleHost} from './fieldHandle.js';
import {copyPlan, type ImpostorFieldCopy, type ImpostorFieldKinds, impostorFieldKinds} from './impostorFieldKinds.js';
import {SpriteField, type SpriteFieldHandle} from './SpriteField.js';

const WHERE = 'ImpostorField';
const NEW = 'new ImpostorField()';
const ADD = 'ImpostorField#addSpecies()';
const SPECIES = 'ImpostorField#species()';
const PLANT = 'ImpostorField#plant()';
const CREATE = 'ImpostorField#createInstance()';
const UPDATE = 'ImpostorField#update()';

const PLACE = '{x, y, z, yaw?, scale?}';

// the species index of an object is kept in a Uint16Array
const MAX_SPECIES = 2 ** 16;
// the first size of the object cache, doubled whenever it is full
const FIRST_CACHE_SIZE = 16;

// a shadow up to two heights long — a sun above about 27° — stays inside the culled sphere of a chunk
const SHADOW_EXTENT = 3;

type BaseFeatures = typeof InstancePosition | typeof Yaw | typeof InstanceScale | typeof Visible;

/**
 * The API of a handle of an {@link ImpostorField} whose `features` are `Features`: `setPosition()`,
 * `x`, `y`, `z`, `yaw`, `scale` and `visible`, and the API of the features.
 */
export type ImpostorFieldApiOf<Features extends SpriteFeature> = SpriteApiOf<readonly (BaseFeatures | Features)[]>;

/** Where an object of an {@link ImpostorField} stands: its foot, its turn about the up axis and its size. */
export interface ImpostorFieldPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The turn about the up axis, in radians; 0 by default. */
  readonly yaw?: number;
  /** The size as a factor of the species' model; 1 by default, 0 or more. */
  readonly scale?: number;
}

/**
 * An object of an {@link ImpostorField}: the API of the field's mesh kind, written into the sprite of
 * the object, `alive` — `false` once the object is freed — and the name of its `species`.
 */
export type ImpostorFieldHandle<Api extends object = object> = Api & {readonly alive: boolean; readonly species: string};

/** The options of an {@link ImpostorField}. */
export interface ImpostorFieldOptions<Features extends SpriteFeature = SpriteFeature> {
  /** Listed once, run on the sprite and on the model; refused if one cannot run on both. */
  readonly features?: readonly Features[];
  /** The light of the impostor, in the place of `ImpostorLight`: the sprite's alone. */
  readonly spriteFeatures?: readonly SpriteFeature[];
  /** The side of a square of the ground, in units of the scene; a finite number above 0. */
  readonly chunkSize: number;
  /** How many objects are drawn as models at a time, over all species; a whole number of 1 or more. */
  readonly nearLimit: number;
  /**
   * How many device pixels a texel of a sheet may cover before its object becomes a model; a finite
   * number above 0, 1 by default. Refused beside `reach`.
   */
  readonly texelZoom?: number;
  /** A fixed distance at which an object becomes a model, as a multiple of its radius; a finite number above 0. */
  readonly reach?: number;
  /** The impostor shadow of every object, near ones included; `false` by default. */
  readonly shadow?: boolean;
}

/** A species of an {@link ImpostorField}: a sheet baked from the object and the parts of its model. */
export interface ImpostorSpeciesOptions {
  /** The impostor of the object; it stays the caller's. */
  readonly sheet: ImpostorSheet;
  /** The model, as `FeatureMeshes` takes it; it stays the caller's. */
  readonly parts: FeatureMeshesOptions['parts'];
  /** One source material per part, or one for all, in the place of the materials of the parts; they stay the caller's. */
  readonly materials?: Material | readonly Material[];
}

/** A species as {@link ImpostorField.species} answers it, read only. */
export interface ImpostorFieldSpecies {
  readonly name: string;
  readonly sheet: ImpostorSheet;
  readonly parts: FeatureMeshesOptions['parts'];
}

// a handle keeps its object under symbol keys, which no name of a sprite API meets
const indexKey = Symbol('index');
const spriteKey = Symbol('sprite');
const speciesKey = Symbol('species');
const writtenKey = Symbol('written');

interface Species {
  readonly view: ImpostorFieldSpecies;
  readonly index: number;
  readonly sprites: SpriteField<object>;
  readonly meshes: FeatureMeshes<object>;
  // what a model instance is filled with from the sprite, by attribute
  readonly copies: readonly ImpostorFieldCopy[];
  // |sheet.center| + sheet.radius: the reach of the object out of its foot at scale 1
  readonly size: number;
  // the largest scale planted or written so far, at least 1
  maxScale: number;
  // built at the first plant, from the prototype of the handles of the species' sprite field
  Handle: (new () => Planted) | undefined;
}

// the placement a handle of the sprite field reads, with the names of the mesh kind
interface Placement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  visible: number;
}

type Planted = FieldHandle<object> & {
  alive: boolean;
  readonly species: string;
  // the slot of the object in the object cache
  [indexKey]: number;
  // the handle of its sprite, which reads the last values once freed
  [spriteKey]: SpriteFieldHandle<Placement>;
  [speciesKey]: Species;
  // whether the handle stands in the list of the handles written since the last update()
  [writtenKey]: boolean;
};

/**
 * Standing objects of one's own models, each drawn as an impostor of its species far off: a `Group`
 * that holds, per species, a `SpriteField` of the field's impostor kind over the species' sheet and a
 * `FeatureMeshes` of the field's mesh kind of `nearLimit` instances. Every object has its sprite all the
 * time, and its handle writes into it: the sprite is the truth.
 *
 * The field owns its sprite fields, its meshes and every material it derived; a sheet, a part and a
 * material handed in stay the caller's. Call {@link update} once per frame before rendering.
 */
export class ImpostorField<
  Features extends SpriteFeature = never,
  Api extends object = ImpostorFieldApiOf<Features>,
> extends Group {
  /** The side of a square of the ground, in units of the scene. */
  readonly chunkSize: number;
  /** How many objects are drawn as models at a time, over all species. */
  readonly nearLimit: number;

  readonly #kinds: ImpostorFieldKinds;
  readonly #shadow: boolean;
  readonly #species = new Map<string, Species>();
  // the same species in a dense array, for the loops of every frame: a loop over the map builds an iterator
  readonly #speciesList: Species[] = [];
  readonly #host: HandleHost<object>;

  // the object cache, one slot per live object, dense: a freed object's slot takes the last object
  #count = 0;
  #handles: (Planted | undefined)[] = [];
  #x = new Float32Array(FIRST_CACHE_SIZE);
  #y = new Float32Array(FIRST_CACHE_SIZE);
  #z = new Float32Array(FIRST_CACHE_SIZE);
  #yaw = new Float32Array(FIRST_CACHE_SIZE);
  #scale = new Float32Array(FIRST_CACHE_SIZE);
  #visible = new Float32Array(FIRST_CACHE_SIZE);
  #speciesOf = new Uint16Array(FIRST_CACHE_SIZE);

  // the handles written to since the last update(), each once: the first #writtenCount entries, as
  // SpriteField keeps them
  readonly #written: (Planted | undefined)[] = [];
  #writtenCount = 0;
  #disposed = false;

  /**
   * @throws a `TypeError` for options that are no object, for `reach` beside `texelZoom` and for a
   *   `shadow` that is no boolean; a `RangeError` for a `chunkSize`, `texelZoom` or `reach` that is no
   *   finite number above 0 and a `nearLimit` that is no whole number of 1 or more; and what
   *   `impostorFieldKinds()` refuses of `features` and `spriteFeatures`, in its words
   */
  constructor(options: ImpostorFieldOptions<Features>) {
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${NEW}: the options must be an object, got ${describeValue(options)}`);
    }
    const {features, spriteFeatures, chunkSize, nearLimit, texelZoom, reach, shadow} = options;
    assertPositiveFinite(chunkSize, NEW, 'chunkSize');
    assertWholeNumber(nearLimit, NEW, 'nearLimit', 1);
    if (texelZoom !== undefined) assertPositiveFinite(texelZoom, NEW, 'texelZoom');
    if (reach !== undefined) assertPositiveFinite(reach, NEW, 'reach');
    if (texelZoom !== undefined && reach !== undefined) {
      throw new TypeError(`${NEW}: reach and texelZoom exclude each other — give a fixed reach or a texelZoom`);
    }
    if (shadow !== undefined && typeof shadow !== 'boolean') {
      throw new TypeError(`${NEW}: shadow must be true or false, got ${describeValue(shadow)}`);
    }
    const kinds = impostorFieldKinds(features, spriteFeatures);

    super();
    this.name = 'twopoint5d.ImpostorField';
    this.chunkSize = chunkSize;
    this.nearLimit = nearLimit;
    this.#kinds = kinds;
    this.#shadow = shadow ?? false;
    this.#host = {
      spriteOf: (handle) => (handle as Planted)[spriteKey] as never,
      spriteToWrite: (handle) => {
        if (!handle.alive) throw new Error(`${WHERE}: the handle was freed — check handle.alive before writing`);
        return (handle as Planted)[spriteKey] as never;
      },
      written: (handle) => this.#noteWrite(handle as Planted),
    };
  }

  /**
   * Adds a species: a sprite field over `sheet` and a model of `nearLimit` instances over `parts`,
   * children of the field. The sheet, the parts and the materials stay the caller's.
   *
   * @throws a `TypeError` for a name that is no string, options that are no object and a sheet that is
   *   no `ImpostorSheet`; an `Error` for a name taken, a disposed sheet and a disposed field; and what
   *   `FeatureMeshes` refuses of `parts` and `materials`, in its words. Nothing is built then
   */
  addSpecies(name: string, options: ImpostorSpeciesOptions): ImpostorFieldSpecies {
    if (typeof name !== 'string') throw new TypeError(`${ADD}: the name must be a string, got ${describeValue(name)}`);
    if (!isRecord(options as unknown)) {
      throw new TypeError(`${ADD}: the options must be an object {sheet, parts}, got ${describeValue(options)}`);
    }
    if (this.#species.has(name)) throw new Error(`${ADD}: the species ${describeValue(name)} is added already`);
    const {sheet, parts, materials} = options;
    if (!(sheet instanceof ImpostorSheet)) {
      throw new TypeError(`${ADD}: the sheet must be an ImpostorSheet, got ${describeValue(sheet)}`);
    }
    if (this.#disposed) throw new Error(`${ADD}: the field is disposed`);
    if (this.#speciesList.length >= MAX_SPECIES) {
      throw new RangeError(`${ADD}: the field holds ${MAX_SPECIES} species, the most it tells apart`);
    }
    // throws for a disposed sheet, before anything is built
    const sheetOptions = sheet.options;
    const size = sheet.center.length() + sheet.radius;
    const {spriteKind, meshKind, shadowPass} = this.#kinds;

    const sprites = new SpriteField(spriteKind, {
      ...sheetOptions,
      chunkSize: this.chunkSize,
      extent: this.#extentOf(size, 1),
      passes: this.#shadow ? [shadowPass] : undefined,
    });
    let meshes: FeatureMeshes<object> | undefined;
    try {
      meshes = new FeatureMeshes(meshKind, {
        parts,
        capacity: this.nearLimit,
        attributeUsage: {static: Object.keys(meshKind.description.attributes)},
      });
      if (materials !== undefined) meshes.setMaterials(materials);
    } catch (error) {
      meshes?.dispose();
      sprites.dispose();
      throw error;
    }
    // nothing is drawn before an object comes near: every part is culled against a sphere that holds nothing
    for (const mesh of meshes.meshes) {
      mesh.frustumCulled = true;
      mesh.geometry.boundingSphere = new Sphere();
    }
    // the base attributes of the parts: what the geometry of a part holds beside the instance attributes
    const instanceNames = new Set(meshes.instancePool!.descriptor.attributeNames);
    const baseNames = new Set(
      meshes.meshes.flatMap(({geometry}) => Object.keys(geometry.attributes).filter((key) => !instanceNames.has(key))),
    );

    const view: ImpostorFieldSpecies = Object.freeze({name, sheet, parts});
    const species: Species = {
      view,
      index: this.#speciesList.length,
      sprites,
      meshes,
      copies: copyPlan(this.#kinds, baseNames),
      size,
      maxScale: 1,
      Handle: undefined,
    };
    this.#species.set(name, species);
    this.#speciesList.push(species);
    this.add(sprites, meshes);
    return view;
  }

  /**
   * The species `name`: its name, its sheet and its parts, read only.
   *
   * @throws an `Error` for a name not added, listing those that are
   */
  species(name: string): ImpostorFieldSpecies {
    return this.#speciesNamed(name, SPECIES).view;
  }

  /**
   * Plants an object of `species` at each place — `yaw` 0 and `scale` 1 where a place leaves them out
   * —, as `SpriteField#plant()` plants sprites. Once disposed it plants nothing and answers an empty list.
   *
   * @returns the handles, in the order of `places`
   * @throws an `Error` for a species not added, listing those that are; a `TypeError` for `places`
   *   that are no list and a place that is no object; a `RangeError` for a place whose `x`, `y`, `z` or
   *   `yaw` is no finite number or whose `scale` is no finite number of 0 or more; and what
   *   `SpriteField#plant()` refuses, in its words. Nothing is planted then
   */
  plant(species: string, places: readonly ImpostorFieldPlace[]): ImpostorFieldHandle<Api>[] {
    const record = this.#speciesNamed(species, PLANT);
    if (!Array.isArray(places)) throw new TypeError(`${PLANT}: places is a list of ${PLACE}, got ${describeValue(places)}`);
    const yaws = new Array<number>(places.length);
    const scales = new Array<number>(places.length);
    for (let i = 0; i < places.length; i++) {
      const place: unknown = places[i];
      if (!isRecord(place)) throw new TypeError(`${PLANT}: places[${i}] must be an object ${PLACE}, got ${describeValue(place)}`);
      [yaws[i], scales[i]] = this.#checkPlace(place, PLANT, `places[${i}].`);
    }
    if (this.#disposed) return [];

    const sprites = record.sprites.plant(places) as unknown as SpriteFieldHandle<Placement>[];
    this.#reserve(this.#count + sprites.length);
    return sprites.map((sprite, i) => this.#adopt(record, sprite, yaws[i]!, scales[i]!) as unknown as ImpostorFieldHandle<Api>);
  }

  /**
   * Plants one object of `species` at `place`, `yaw` 0 and `scale` 1 where it leaves them out.
   *
   * @throws an `Error` for a species not added, listing those that are, and once disposed; a
   *   `TypeError` for a place that is no object; a `RangeError` for a place whose `x`, `y`, `z` or `yaw`
   *   is no finite number or whose `scale` is no finite number of 0 or more; and what
   *   `SpriteField#createInstance()` refuses, in its words. Nothing is planted then
   */
  createInstance(species: string, place: ImpostorFieldPlace): ImpostorFieldHandle<Api> {
    const record = this.#speciesNamed(species, CREATE);
    if (!isRecord(place as unknown)) {
      throw new TypeError(`${CREATE}: the place must be an object ${PLACE}, got ${describeValue(place)}`);
    }
    const [yaw, scale] = this.#checkPlace(place as unknown as Record<string, unknown>, CREATE, '');
    if (this.#disposed) throw new Error(`${CREATE}: the field is disposed`);

    const sprite = record.sprites.createInstance(place.x, place.y, place.z) as unknown as SpriteFieldHandle<Placement>;
    this.#reserve(this.#count + 1);
    return this.#adopt(record, sprite, yaw, scale) as unknown as ImpostorFieldHandle<Api>;
  }

  /**
   * Takes the object of `handle` away, in both forms; its `alive` is `false`, its accessors read the
   * values it had, and every write and every method call throws from then on. Does nothing for a freed
   * handle and for a handle of another field.
   */
  freeInstance(handle: ImpostorFieldHandle<Api>): void {
    const planted = handle as unknown as Planted | null | undefined;
    const species = planted?.[speciesKey];
    if (species === undefined || this.#speciesList[species.index] !== species || !planted!.alive) return;
    species.sprites.freeInstance(planted![spriteKey]);
    planted!.alive = false;
    this.#release(planted!);
  }

  /**
   * Takes every object away, for a field planted anew; every handle is freed. The species stay. Unlike
   * `Object3D#clear()`, which it overrides, it leaves a child the caller added.
   */
  override clear(): this {
    for (const species of this.#speciesList) species.sprites.clear();
    const handles = this.#handles;
    for (let i = 0; i < this.#count; i++) {
      handles[i]!.alive = false;
      handles[i] = undefined;
    }
    this.#count = 0;
    // every handle is freed: the list lets go of them
    this.#written.fill(undefined, 0, this.#writtenCount);
    this.#writtenCount = 0;
    return this;
  }

  /**
   * Call it once per frame, before rendering: reads what was written through the handles since the
   * last call, widens the reach of a species' chunks where a larger scale was written, then updates
   * every sprite field and every model, each uploading what was marked.
   *
   * @throws what the `update()` of a sprite field or a model throws, once every other ran — several as
   *   an `AggregateError`
   */
  update(_camera: Camera, _renderer?: {getDrawingBufferSize(target: Vector2): Vector2}): void {
    let errors: unknown[] | undefined;
    const written = this.#written;
    for (let i = 0; i < this.#writtenCount; i++) {
      const handle = written[i]!;
      written[i] = undefined;
      handle[writtenKey] = false;
      // a handle freed since its write has left the cache
      if (handle.alive) this.#reread(handle);
    }
    this.#writtenCount = 0;

    const list = this.#speciesList;
    for (let i = 0; i < list.length; i++) {
      const species = list[i]!;
      try {
        species.sprites.update();
      } catch (error) {
        (errors ??= []).push(error);
      }
      try {
        species.meshes.update();
      } catch (error) {
        (errors ??= []).push(error);
      }
    }
    if (errors !== undefined) throwCollected(errors, `${UPDATE}: more than one sprite field or model threw`);
  }

  /**
   * Releases every sprite field, every model and the materials the field derived; a sheet, a part and
   * a material handed in stay the caller's. Every handle is freed, as by {@link clear}. The field leaves
   * the scene graph first and fires three's `dispose` event. Afterwards `plant()` plants nothing and
   * `createInstance()` and `addSpecies()` throw. A second call does nothing.
   */
  override dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.removeFromParent();
    super.dispose();
    this.clear();
    for (const species of this.#speciesList) {
      species.sprites.dispose();
      species.meshes.dispose();
    }
  }

  #speciesNamed(name: string, where: string): Species {
    const species = this.#species.get(name);
    if (species !== undefined) return species;
    const names = [...this.#species.keys()].map((key) => describeValue(key)).join(', ');
    throw new Error(
      `${where}: no species ${describeValue(name)} — ${names === '' ? 'no species is added yet' : `the species are: ${names}`}`,
    );
  }

  // the yaw and the scale of a place, checked with its foot; SpriteField checks the squares
  #checkPlace(place: Record<string, unknown>, where: string, prefix: string): [yaw: number, scale: number] {
    assertFinite(place['x'], where, `${prefix}x`);
    assertFinite(place['y'], where, `${prefix}y`);
    assertFinite(place['z'], where, `${prefix}z`);
    const yaw = place['yaw'] === undefined ? 0 : assertFinite(place['yaw'], where, `${prefix}yaw`);
    const scale = place['scale'] === undefined ? 1 : assertFiniteAtLeast(place['scale'], where, `${prefix}scale`, 0);
    return [yaw, scale];
  }

  #extentOf(size: number, scale: number): number {
    return size * scale * (this.#shadow ? SHADOW_EXTENT : 1);
  }

  // the chunks of a species reach as far as its largest object: a larger scale widens them
  #widen(species: Species, scale: number): void {
    if (scale <= species.maxScale) return;
    species.maxScale = scale;
    species.sprites.extent = this.#extentOf(species.size, scale);
  }

  // a handle of the field for the sprite of a new object, its turn and size written, its slot in the
  // cache taken; the cache holds room for it
  #adopt(species: Species, sprite: SpriteFieldHandle<Placement>, yaw: number, scale: number): Planted {
    sprite.yaw = yaw;
    sprite.scale = scale;
    const Handle = species.Handle ?? this.#handleClassOf(species, sprite);
    const handle = new Handle();
    handle[spriteKey] = sprite;
    handle[speciesKey] = species;
    const index = this.#count++;
    handle[indexKey] = index;
    this.#handles[index] = handle;
    this.#speciesOf[index] = species.index;
    this.#reread(handle);
    return handle;
  }

  // the handle class of a species: the accessors and methods of the handles of its sprite field, limited
  // to the names of the mesh kind's API — a sprite holds fieldNear and the impostor's own, a model not
  #handleClassOf(species: Species, sprite: object): new () => Planted {
    const api: PropertyDescriptorMap = {};
    for (let proto = Object.getPrototypeOf(sprite) as object | null; proto != null && proto !== Object.prototype; ) {
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (this.#kinds.apiNames.has(name) && !Object.hasOwn(api, name)) {
          api[name] = Object.getOwnPropertyDescriptor(proto, name)!;
        }
      }
      proto = Object.getPrototypeOf(proto) as object | null;
    }
    const Base = createHandleClass<object>(Object.create(null, api) as object, this.#host) as unknown as new () => object;
    const {name} = species.view;
    species.Handle = class extends Base {
      readonly species = name;
      [indexKey] = 0;
      [spriteKey]: SpriteFieldHandle<Placement> | undefined = undefined;
      [speciesKey]: Species | undefined = undefined;
      [writtenKey] = false;
    } as unknown as new () => Planted;
    return species.Handle;
  }

  // room for `count` objects in the cache, doubled as often as needed
  #reserve(count: number): void {
    let size = this.#x.length;
    if (count <= size) return;
    while (size < count) size *= 2;
    const grown = <A extends Float32Array | Uint16Array>(array: A, next: A): A => {
      next.set(array);
      return next;
    };
    this.#x = grown(this.#x, new Float32Array(size));
    this.#y = grown(this.#y, new Float32Array(size));
    this.#z = grown(this.#z, new Float32Array(size));
    this.#yaw = grown(this.#yaw, new Float32Array(size));
    this.#scale = grown(this.#scale, new Float32Array(size));
    this.#visible = grown(this.#visible, new Float32Array(size));
    this.#speciesOf = grown(this.#speciesOf, new Uint16Array(size));
  }

  // the placement of an object as its sprite holds it now, into the cache
  #reread(handle: Planted): void {
    const sprite = handle[spriteKey];
    const index = handle[indexKey];
    this.#x[index] = sprite.x;
    this.#y[index] = sprite.y;
    this.#z[index] = sprite.z;
    this.#yaw[index] = sprite.yaw;
    const scale = sprite.scale;
    this.#scale[index] = scale;
    this.#visible[index] = sprite.visible;
    this.#widen(handle[speciesKey], scale);
  }

  // the last object of the cache takes the slot of a freed one
  #release(handle: Planted): void {
    const index = handle[indexKey];
    const last = --this.#count;
    const handles = this.#handles;
    if (index !== last) {
      const moved = handles[last]!;
      handles[index] = moved;
      moved[indexKey] = index;
      this.#x[index] = this.#x[last]!;
      this.#y[index] = this.#y[last]!;
      this.#z[index] = this.#z[last]!;
      this.#yaw[index] = this.#yaw[last]!;
      this.#scale[index] = this.#scale[last]!;
      this.#visible[index] = this.#visible[last]!;
      this.#speciesOf[index] = this.#speciesOf[last]!;
    }
    handles[last] = undefined;
  }

  // every write through a handle: update() reads the object once
  #noteWrite(handle: Planted): void {
    if (handle[writtenKey]) return;
    handle[writtenKey] = true;
    this.#written[this.#writtenCount++] = handle;
  }
}
