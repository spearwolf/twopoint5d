import {emitStrict, type EventizedObject, eventize} from '@spearwolf/eventize';
import {
  type BufferGeometry,
  type Camera,
  Group,
  InstancedMesh,
  Matrix4,
  type Material,
  Mesh,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Ray,
  Sphere,
  Vector2,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import {FeatureMeshes, type FeatureMeshesOptions, type FeatureMeshesPart} from '../meshes/FeatureMeshes.js';
import {bakeImpostor, type BakeImpostorOptions} from '../sprites/impostor/bakeImpostor.js';
import type {SpriteApiOf} from '../sprites/defineSprite.js';
import type {InstancePosition} from '../sprites/features/InstancePosition.js';
import type {InstanceScale} from '../sprites/features/InstanceScale.js';
import type {Visible} from '../sprites/features/Visible.js';
import type {Yaw} from '../sprites/features/Yaw.js';
import {ImpostorSheet} from '../sprites/impostor/ImpostorSheet.js';
import {type ImpostorFieldChange, OnFieldChange} from '../events.js';
import type {SpriteUniformSource} from '../sprites/bindings/SpriteUniformSource.js';
import type {SpriteFeature} from '../sprites/SpriteFeature.js';
import {assertFinite} from '../utils/assertFinite.js';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {assertPositiveFinite} from '../utils/assertPositiveFinite.js';
import {assertWholeNumber} from '../utils/assertWholeNumber.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isObject} from '../utils/isObject.js';
import {isRecord} from '../utils/isRecord.js';
import {expectDefined} from '../utils/expectDefined.js';
import {throwCollected} from '../utils/throwCollected.js';
import type {VO} from '../vertex-objects/types.js';
import type {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';
import {VOUtils} from '../vertex-objects/VOUtils.js';
import {copiesOf, placeOfCopy} from './copiesOf.js';
import {createHandleClass, type FieldHandle, type HandleHost} from './fieldHandle.js';
import {copyPlan, type ImpostorFieldCopy, type ImpostorFieldKinds, impostorFieldKinds} from './impostorFieldKinds.js';
import {NearPick, reachOf} from './nearPick.js';
import {ObjectCache} from './objectCache.js';
import {type PickPart, pickPartsOf, raycastParts} from './pickParts.js';
import {liveSpriteOf, SpriteField, type SpriteFieldHandle, SpriteFieldInternals} from './SpriteField.js';
import type {SpriteKind} from '../sprites/defineSprite.js';
import type {SpriteUniformNode} from '../sprites/FeatureSprites/SpriteResources.js';
import {unfilledInternal} from '../utils/unfilledInternal.js';

const WHERE = 'ImpostorField';
const NEW = 'new ImpostorField()';
const ADD = 'ImpostorField#addSpecies()';
const SPECIES = 'ImpostorField#species()';
const PLANT = 'ImpostorField#plant()';
const CREATE = 'ImpostorField#createInstance()';
const PLANT_FROM = 'ImpostorField#plantFrom()';
const PICK = 'ImpostorField#pick()';
const TILTED_NAME = 'twopoint5d.ImpostorField.tilted';
const UPDATE = 'ImpostorField#update()';
const SET_UNIFORM = 'ImpostorField#setUniform()';
const SET_SPECIES_UNIFORM = 'ImpostorFieldSpecies#setUniform()';
const BIND_UNIFORM = 'ImpostorField#bindUniform()';
const UNBIND_UNIFORM = 'ImpostorField#unbindUniform()';
const FOR_EACH = 'ImpostorField#forEach()';
const WITHIN = 'ImpostorField#forEachWithin()';
const FOR_EACH_NEAR = 'ImpostorField#forEachNear()';

// the forms a uniform call reaches, as bits of a number: a call allocates no list
const SPRITE_FORM = 1;
const MODEL_FORM = 2;

const PLACE = '{x, y, z, yaw?, scale?}';

// the species index of an object is kept in a Uint16Array
const MAX_SPECIES = 2 ** 16;

// the near objects are picked again once the camera has moved a twentieth — 5 % — of the shortest
// near distance, so an object becomes a model at most 5 % late, whatever the scale of the scene
const REPICK_SHARE = 20;
// an object whose visible lies below this is hidden, and never near
const SHOWN_FROM = 0.5;

// a shadow up to two heights long — a sun above about 27° — stays inside the culled sphere of a chunk
const SHADOW_EXTENT = 3;

/**
 * The API of a handle of an {@link ImpostorField} whose `features` are the list `Features`: `setPosition()`,
 * `x`, `y`, `z`, `yaw`, `scale` and `visible`, and the API of the features.
 */
export type ImpostorFieldApiOf<Features extends readonly SpriteFeature[]> = SpriteApiOf<
  readonly (typeof InstancePosition | typeof Yaw | typeof InstanceScale | typeof Visible | Features[number])[]
>;

/** What {@link ImpostorField.pick} answers. */
export interface ImpostorFieldHit<Api extends object = object> {
  readonly handle: ImpostorFieldHandle<Api>;
  /** Where the ray meets the model, in world space; a new vector, the caller's. */
  readonly point: Vector3;
  /** How far along the ray, in world units. */
  readonly distance: number;
}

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
export interface ImpostorFieldOptions<Features extends readonly SpriteFeature[] = readonly SpriteFeature[]> {
  /** Listed once, run on the sprite and on the model; refused if one cannot run on both. */
  readonly features?: Features;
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

/** The options of {@link ImpostorField.plantFrom}. */
export interface PlantFromOptions {
  /** A species added before; without it plantFrom() adds one under the name of the object, its sheet baked. */
  readonly species?: string;
  /** A tilted copy: left out — kept tilted, one warning per field; `false` — kept tilted, silent; `true` — stood upright. */
  readonly straighten?: boolean;
  /** What bakeImpostor() bakes the sheet of an added species with; refused beside `species`. */
  readonly bake?: BakeImpostorOptions;
  /**
   * The source materials of the species plantFrom() adds: one per part, in the order of the object's meshes, or
   * one for all, as `addSpecies()` takes them; the tilted copies draw with them too. They stay the caller's.
   * Refused beside `species`.
   */
  readonly materials?: Material | readonly Material[];
}

/**
 * Narrows a uniform call to one form of the objects: the `'sprite'` of the impostors or the `'model'` —
 * for a uniform a feature reads in another space per form, `Dissolve` for one.
 */
export interface UniformReach {
  readonly form?: 'sprite' | 'model';
}

/**
 * A species as {@link ImpostorField.species} answers it: its name, its sheet and its parts, read only,
 * and `setUniform()`, which writes the materials of this species alone — the name, one to four numbers
 * and the reach, which may be left out.
 */
export interface ImpostorFieldSpecies {
  readonly name: string;
  readonly sheet: ImpostorSheet;
  readonly parts: FeatureMeshesOptions['parts'];
  /**
   * The uniform nodes of the species' sprite form: the ones the field's `setUniform()` (without `reach`
   * or with `'sprite'`) and this species' `setUniform()` write, so a ground that reads them, as
   * `lightPatchesAt(positionWorld, field.species('oak').uniforms!)` does, follows every write. Present
   * from `addSpecies()` on; `undefined` once the field is disposed.
   */
  readonly uniforms: Readonly<Record<string, SpriteUniformNode>> | undefined;
  setUniform(name: string, x: number, reach?: UniformReach): void;
  setUniform(name: string, x: number, y: number, reach?: UniformReach): void;
  setUniform(name: string, x: number, y: number, z: number, reach?: UniformReach): void;
  setUniform(name: string, x: number, y: number, z: number, w: number, reach?: UniformReach): void;
}

// a handle keeps its object under symbol keys, which no name of a sprite API meets
const indexKey = Symbol('index');
const spriteKey = Symbol('sprite');
const speciesKey = Symbol('species');
const writtenKey = Symbol('written');
const instanceKey = Symbol('instance');
const nearKey = Symbol('near');

// where the copy of one attribute reads in a sprite pool and writes in the instance pool: the offset
// in the slot and the stride of a slot, the same for every pool of a kind
interface CopyLayout {
  readonly spriteBuffer: string;
  readonly spriteOffset: number;
  readonly spriteStride: number;
  readonly meshBuffer: string;
  readonly meshOffset: number;
  readonly meshStride: number;
  readonly size: number;
}

// what a copy reads of a pool to lay itself out
type PoolLayout = Pick<VertexObjectPool<object>, 'buffer' | 'descriptor'>;

interface Species {
  readonly view: ImpostorFieldSpecies;
  readonly index: number;
  readonly sprites: SpriteField<object>;
  readonly meshes: FeatureMeshes<object>;
  // what a model instance is filled with from the sprite, by attribute
  readonly copies: readonly ImpostorFieldCopy[];
  // the copies resolved against the first sprite pool copied from
  layouts: readonly CopyLayout[] | undefined;
  // |sheet.center| + sheet.radius: the reach of the object out of its foot at scale 1
  readonly size: number;
  // the parts a pick tests, built by the first pick that tests the species
  pickParts: PickPart[] | undefined;
  // the source materials of the model, as addSpecies() had them: what a tilted copy of the species is drawn with
  readonly materials: Material | readonly Material[] | undefined;
  // the sheet plantFrom() baked for the species: the field's own, disposed with it
  ownedSheet: ImpostorSheet | undefined;
  // the bounding sphere of the sheet at scale 1, read once: a sheet may be disposed while the field lives
  readonly centerX: number;
  readonly centerY: number;
  readonly centerZ: number;
  readonly radius: number;
  readonly cellSize: number;
  // the near distance as a multiple of the radius: the fixed reach, or worked out in update() — NaN before
  reach: number;
  // the sphere around the near objects of the species, which each part is culled against
  readonly bound: Sphere;
  // the largest scale planted or written so far, at least 1
  maxScale: number;
  // built at the first plant, from the prototype of the handles of the species' sprite field
  Handle: (new () => Planted) | undefined;
  // whether an object of the species was written to since the last update()
  wrote: boolean;
}

// the numbers of a uniform call, and the record of one name per form: the sprite's and the model's
type UniformValue = [number, number?, number?, number?];
type PerForm<T> = [sprite: T | undefined, model: T | undefined];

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
  // the model instance of a near object: the pool keeps it pointing at its slot when another is freed
  [instanceKey]: VO | undefined;
  // the place of a near object in the list of the near objects
  [nearKey]: number;
};

/**
 * What the ground shadow map and `FieldSquares` read and call of an {@link ImpostorField}, filled in by its
 * `static` block. Not part of the public API.
 * @internal
 */
export const ImpostorFieldInternals: {
  /** The sprite kind of the field's impostors and the features listed for both forms. */
  kindOf(field: ImpostorField<never, object>): {
    readonly spriteKind: SpriteKind<object>;
    readonly features: readonly SpriteFeature[];
  };
  /** What the field's and the species' `setUniform()` wrote for the sprites of species `name`; `undefined` once disposed. */
  spriteUniformsOf(field: ImpostorField<never, object>, name: string): Readonly<Record<string, SpriteUniformNode>> | undefined;
  /** Whether `dispose()` has run on the field. */
  isDisposed(field: ImpostorField<never, object>): boolean;
  /** The names of the species added, in the order they were added. */
  speciesNames(field: ImpostorField<never, object>): readonly string[];
  /** `freeInstance()` of each of `handles`, none named twice, as fast as `SpriteFieldInternals.free()`. */
  free(field: ImpostorField<never, object>, handles: readonly ImpostorFieldHandle[]): void;
} = {
  free: unfilledInternal('ImpostorFieldInternals.free()'),
  kindOf: unfilledInternal('ImpostorFieldInternals.kindOf()'),
  spriteUniformsOf: unfilledInternal('ImpostorFieldInternals.spriteUniformsOf()'),
  isDisposed: unfilledInternal('ImpostorFieldInternals.isDisposed()'),
  speciesNames: unfilledInternal('ImpostorFieldInternals.speciesNames()'),
};

/**
 * @internal The live sprite of an object and its pool — `liveSpriteOf()` of its sprite handle;
 * `undefined` once freed. One record, overwritten by the next call.
 */
export function liveObjectSpriteOf(
  handle: ImpostorFieldHandle,
): {readonly sprite: VO; readonly pool: VertexObjectPool<VO>} | undefined {
  return liveSpriteOf<object>((handle as unknown as Planted)[spriteKey]);
}

export interface ImpostorField<
  Features extends readonly SpriteFeature[] = readonly [],
  // biome-ignore lint/correctness/noUnusedVariables: a merged declaration repeats the type parameters of the class
  Api extends object = ImpostorFieldApiOf<Features>,
> extends EventizedObject {}

/**
 * Standing objects of one's own models, each drawn as an impostor of its species far off: a `Group`
 * that holds, per species, a `SpriteField` of the field's impostor kind over the species' sheet and a
 * `FeatureMeshes` of the field's mesh kind of `nearLimit` instances. Every object has its sprite all the
 * time, and its handle writes into it: the sprite is the truth. While an object is near, the field copies
 * every instance attribute of the mesh kind from its sprite into its model instance, by name, at the
 * hand-over and at every later write. An object whose `visible` lies below 0.5 is never near.
 *
 * The field owns its sprite fields, its meshes and every material it derived; a sheet, a part and a
 * material handed in stay the caller's. Call {@link update} once per frame before rendering.
 *
 * The field is eventized: every `update()` that found a plant, a free, a move, a write of `visible` or a
 * write to a species emits `OnFieldChange` once, after its uploads, with an {@link ImpostorFieldChange}.
 */
export class ImpostorField<
  const Features extends readonly SpriteFeature[] = readonly [],
  Api extends object = ImpostorFieldApiOf<Features>,
> extends Group {
  /** The side of a square of the ground, in units of the scene. */
  readonly chunkSize: number;
  /** How many objects are drawn as models at a time, over all species. */
  readonly nearLimit: number;

  readonly #kinds: ImpostorFieldKinds;

  static {
    ImpostorFieldInternals.kindOf = (field) => ({spriteKind: field.#kinds.spriteKind, features: field.#features});
    ImpostorFieldInternals.spriteUniformsOf = (field, name) =>
      SpriteFieldInternals.uniformsOf(field.#speciesNamed(name, SPECIES).sprites);
    ImpostorFieldInternals.isDisposed = (field) => field.#disposed;
    ImpostorFieldInternals.speciesNames = (field) => [...field.#species.keys()];
    ImpostorFieldInternals.free = (field, handles) => field.#freeAll(handles);
  }

  // the uniforms the sprite form declares: those of the shadow pass only with `shadow`
  readonly #spriteUniforms: ReadonlySet<string>;
  // what the field-level setUniform() and bindUniform() wrote and bound, per form, for a species added later
  readonly #uniformValues = new Map<string, PerForm<UniformValue>>();
  readonly #bindings = new Map<string, PerForm<SpriteUniformSource>>();
  readonly #shadow: boolean;
  // the fixed reach, or undefined for one worked out of texelZoom
  readonly #reach: number | undefined;
  readonly #texelZoom: number;
  readonly #species = new Map<string, Species>();
  // the same species in a dense array, for the loops of every frame: a loop over the map builds an iterator
  readonly #speciesList: Species[] = [];
  readonly #host: HandleHost<object>;
  // the features of the field, to name what a tilted copy lacks
  readonly #features: readonly SpriteFeature[];
  // the copies plantFrom() kept tilted: one InstancedMesh per part and call, children of the field and its own
  readonly #tilted: InstancedMesh[] = [];
  #warnedTilted = false;

  // one slot per live object, dense: a freed object's slot takes the last object
  readonly #cache = new ObjectCache<Planted>();
  readonly #pick: NearPick;
  // the near objects, dense: one that goes off takes the last one into its place
  readonly #near: Planted[] = [];
  // how far the camera moves before the next pick, worked out in update()
  // the field of view and the buffer height the reaches were last worked out for
  #reachFov = Number.NaN;
  #reachHeight = Number.NaN;
  // whether the spheres of the parts are to be set around the near objects again
  #boundsDirty = false;
  readonly #cameraAt = new Vector3();
  readonly #bufferSize = new Vector2();
  readonly #objectSphere = new Sphere();

  // the handles written to since the last update(), each once: the first #writtenCount entries, as
  // SpriteField keeps them
  readonly #written: (Planted | undefined)[] = [];
  #writtenCount = 0;
  // the sprites of the objects, to find an object where a sprite field found its sprite
  readonly #bySprite = new Map<object, Planted>();
  // what happened since the last update(), taken over by the next change event
  #planted: Planted[] = [];
  #freed: Planted[] = [];
  #moved: Planted[] = [];
  #hidden: Planted[] = [];
  #wrote = false;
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
    eventize(this);
    this.name = 'twopoint5d.ImpostorField';
    this.chunkSize = chunkSize;
    this.nearLimit = nearLimit;
    this.#kinds = kinds;
    this.#features = features ?? [];
    this.#shadow = shadow ?? false;
    this.#spriteUniforms = this.#shadow ? kinds.spriteUniforms : kinds.spriteKindUniforms;
    this.#reach = reach;
    this.#texelZoom = texelZoom ?? 1;
    this.#pick = new NearPick(nearLimit);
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
    let copies: readonly ImpostorFieldCopy[];
    try {
      meshes = new FeatureMeshes(meshKind, {
        parts,
        capacity: this.nearLimit,
        attributeUsage: {static: Object.keys(meshKind.description.attributes)},
      });
      if (materials !== undefined) meshes.setMaterials(materials);
      // the base attributes of the parts: what the geometry of a part holds beside the instance attributes
      const instanceNames = new Set(meshes.instancePool!.descriptor.attributeNames);
      const baseNames = new Set(
        meshes.meshes.flatMap(({geometry}) => Object.keys(geometry.attributes).filter((key) => !instanceNames.has(key))),
      );
      copies = copyPlan(this.#kinds, baseNames);
      this.#replay(sprites, meshes);
    } catch (error) {
      meshes?.dispose();
      sprites.dispose();
      throw error;
    }
    // nothing is drawn before an object comes near: every part is hidden, its sphere empty. Hidden, not
    // culled alone: three's frustum lets an empty sphere through where the origin lies inside the view
    for (const mesh of meshes.meshes) {
      mesh.frustumCulled = true;
      mesh.visible = false;
      mesh.geometry.boundingSphere = new Sphere();
    }

    const view: ImpostorFieldSpecies = Object.freeze({
      name,
      sheet,
      parts,
      get uniforms() {
        return SpriteFieldInternals.uniformsOf(sprites);
      },
      setUniform: (
        name: string,
        x: number,
        a?: number | UniformReach,
        b?: number | UniformReach,
        c?: number | UniformReach,
        d?: UniformReach,
      ) => this.#setUniform(SET_SPECIES_UNIFORM, species, name, x, a, b, c, d),
    });
    const species: Species = {
      view,
      index: this.#speciesList.length,
      sprites,
      meshes,
      copies,
      layouts: undefined,
      size,
      materials,
      pickParts: undefined,
      ownedSheet: undefined,
      centerX: sheet.center.x,
      centerY: sheet.center.y,
      centerZ: sheet.center.z,
      radius: sheet.radius,
      cellSize: sheet.cellSize,
      reach: this.#reach ?? Number.NaN,
      bound: new Sphere(),
      maxScale: 1,
      Handle: undefined,
      wrote: false,
    };
    this.#species.set(name, species);
    this.#speciesList.push(species);
    this.add(sprites, meshes);
    return view;
  }

  /**
   * Writes a uniform of the materials of every species, sprite and model alike: one
   * `setUniform('waveAmplitude', …)` sways both forms. Without `reach` the call reaches every form
   * that declares the name; `{form}` narrows it. A species added later takes the value, as a chunk of a
   * sprite field built later does; the call of a species' own `setUniform()` is not kept for it.
   * Does nothing for a species once disposed.
   *
   * @throws a `TypeError` for a name no feature of the field declares — the uniforms of the shadow pass
   *   count with `shadow` only —, for a `form` that declares none of that name and for a `form` that is
   *   neither `'sprite'` nor `'model'`; what `SpriteField#setUniform()` and `FeatureMeshes#setUniform()`
   *   refuse of the value, in their words. Nothing is written then
   */
  setUniform(name: string, x: number, reach?: UniformReach): void;
  setUniform(name: string, x: number, y: number, reach?: UniformReach): void;
  setUniform(name: string, x: number, y: number, z: number, reach?: UniformReach): void;
  setUniform(name: string, x: number, y: number, z: number, w: number, reach?: UniformReach): void;
  setUniform(
    name: string,
    x: number,
    a?: number | UniformReach,
    b?: number | UniformReach,
    c?: number | UniformReach,
    d?: UniformReach,
  ): void {
    this.#setUniform(SET_UNIFORM, undefined, name, x, a, b, c, d);
  }

  /**
   * Binds the uniform `name` to `source` in every form that declares it, or in the form `reach` names:
   * each `update()` of a sprite field and of a model writes it, in the local space of the field — all
   * lie at its origin. A binding of the same name is replaced; the nodes a source reads stay the caller's.
   * A species added later is bound as well.
   *
   * @throws what {@link setUniform} refuses of the name and the form, and what
   *   `SpriteField#bindUniform()` and `FeatureMeshes#bindUniform()` refuse, in their words
   */
  bindUniform(name: string, source: SpriteUniformSource, reach?: UniformReach): void {
    const forms = this.#formsOf(BIND_UNIFORM, name, reach);
    // without a species no form checks the source: the field does, so that the record holds none a species refuses
    if (this.#speciesList.length === 0) this.#assertSource(name, forms, source);
    for (let i = 0; i < this.#speciesList.length; i++) {
      const species = this.#speciesList[i]!;
      if ((forms & SPRITE_FORM) !== 0) species.sprites.bindUniform(name, source);
      if ((forms & MODEL_FORM) !== 0) species.meshes.bindUniform(name, source);
    }
    const record = this.#record(this.#bindings, name);
    if ((forms & SPRITE_FORM) !== 0) record[0] = source;
    if ((forms & MODEL_FORM) !== 0) record[1] = source;
  }

  /**
   * Ends the binding of `name` in every form that declares it, or in the form `reach` names; the
   * uniform keeps the value written last, and a species added later is not bound.
   *
   * @throws what {@link setUniform} refuses of the name and the form
   */
  unbindUniform(name: string, reach?: UniformReach): void {
    const forms = this.#formsOf(UNBIND_UNIFORM, name, reach);
    for (let i = 0; i < this.#speciesList.length; i++) {
      const species = this.#speciesList[i]!;
      if ((forms & SPRITE_FORM) !== 0) species.sprites.unbindUniform(name);
      if ((forms & MODEL_FORM) !== 0) species.meshes.unbindUniform(name);
    }
    const record = this.#bindings.get(name);
    if (record === undefined) return;
    if ((forms & SPRITE_FORM) !== 0) record[0] = undefined;
    if ((forms & MODEL_FORM) !== 0) record[1] = undefined;
    if (record[0] === undefined && record[1] === undefined) this.#bindings.delete(name);
  }

  /**
   * Calls `callback` with every object, in no particular order. The callback may free, plant and write:
   * it runs once the objects are read, and a handle freed before its turn is left out.
   *
   * @throws a `TypeError` for a `callback` that is no function
   */
  forEach(callback: (handle: ImpostorFieldHandle<Api>) => void): void {
    this.#assertCallback(callback, FOR_EACH);
    const {handles, count} = this.#cache;
    this.#visit(handles.slice(0, count) as Planted[], callback);
  }

  /**
   * Calls `callback` with every object whose foot lies in the circle of `radius` about `x`, `z` — in the
   * space of the field —, reading only the chunks the circle touches, over all species. Freedom of the
   * callback as in {@link forEach}.
   *
   * @throws a `RangeError` for an `x` or a `z` that is no finite number and a `radius` that is no
   *   finite number above 0, a `TypeError` for a `callback` that is no function
   */
  forEachWithin(x: number, z: number, radius: number, callback: (handle: ImpostorFieldHandle<Api>) => void): void {
    assertFinite(x, WITHIN, 'x');
    assertFinite(z, WITHIN, 'z');
    assertPositiveFinite(radius, WITHIN, 'radius');
    this.#assertCallback(callback, WITHIN);
    const found: Planted[] = [];
    const collect = (sprite: object) => {
      const handle = this.#bySprite.get(sprite);
      if (handle !== undefined) found.push(handle);
    };
    const list = this.#speciesList;
    for (let i = 0; i < list.length; i++) list[i]!.sprites.forEachWithin(x, z, radius, collect);
    this.#visit(found, callback);
  }

  /**
   * Calls `callback` with every object drawn as a model now. Freedom of the callback as in {@link forEach}.
   *
   * @throws a `TypeError` for a `callback` that is no function
   */
  forEachNear(callback: (handle: ImpostorFieldHandle<Api>) => void): void {
    this.#assertCallback(callback, FOR_EACH_NEAR);
    this.#visit(this.#near.slice(), callback);
  }

  /**
   * The nearest object a world-space `ray` hits, whatever form it is drawn in: each object is tested as
   * its model stands at rest at its place — the swaying and dissolving of the shader are not followed —
   * through three's `Mesh#raycast()`, so the `side` of a material counts. It sees each object where the
   * last {@link update} read it, or where it was planted since; a write counts from the next `update()`.
   * An object hidden through `visible`, one of scale 0 and a tilted copy of {@link plantFrom} are not hit.
   * It runs over every object and allocates: for a click, not for every frame. A disposed field answers
   * `undefined`.
   *
   * @returns the handle, the point in world space and its distance from the origin of the ray
   * @throws a `TypeError` for a `ray` that is no three.js `Ray`, a `RangeError` for one with a coordinate
   *   that is not finite or a direction of length 0
   */
  pick(ray: Ray): ImpostorFieldHit<Api> | undefined {
    const {origin, direction} = (isRecord(ray as unknown) ? ray : {}) as Partial<Ray>;
    if (!origin?.isVector3 || !direction?.isVector3) {
      throw new TypeError(
        `${PICK}: the ray must be a three.js Ray, got ${describeValue(ray)} — of a Raycaster, pass raycaster.ray`,
      );
    }
    if (!origin.toArray().every(Number.isFinite) || !direction.toArray().every(Number.isFinite)) {
      throw new RangeError(
        `${PICK}: the ray must hold finite numbers, got origin ${describeValue(origin.toArray())} and direction ${describeValue(direction.toArray())}`,
      );
    }
    if (direction.lengthSq() === 0) throw new RangeError(`${PICK}: the direction of the ray has a length of 0`);
    if (this.#disposed) return undefined;

    this.updateWorldMatrix(true, false);
    const world = new Ray(origin.clone(), direction.clone().normalize());
    // the sphere test in the space of the field, where the cache keeps the spheres
    const local = world.clone().applyMatrix4(new Matrix4().copy(this.matrixWorld).invert());
    const sphere = this.#objectSphere;
    const cache = this.#cache;
    const place = new Matrix4();
    const yaw = new Quaternion();
    const at = new Vector3();
    const up = new Vector3(0, 1, 0);
    const size = new Vector3();
    let best: {point: Vector3; distance: number} | undefined;
    let bestHandle: Planted | undefined;
    for (let i = 0; i < cache.count; i++) {
      const scale = cache.scale[i]!;
      if (cache.hidden[i] === 1 || scale === 0) continue;
      sphere.center.set(cache.cx[i]!, cache.cy[i]!, cache.cz[i]!);
      sphere.radius = cache.radius[i]!;
      if (!local.intersectsSphere(sphere)) continue;
      const handle = cache.handles[i]!;
      const species = handle[speciesKey];
      species.pickParts ??= pickPartsOf(species.meshes.meshes);
      // the placement of the model: scale, a turn about +Y by yaw, the position — then the field
      place.compose(
        at.set(cache.x[i]!, cache.y[i]!, cache.z[i]!),
        yaw.setFromAxisAngle(up, cache.yaw[i]!),
        size.setScalar(scale),
      );
      place.premultiply(this.matrixWorld);
      const hit = raycastParts(species.pickParts, place, world);
      if (hit !== undefined && (best === undefined || hit.distance < best.distance)) {
        best = hit;
        bestHandle = handle;
      }
    }
    if (best === undefined) return undefined;
    return {handle: bestHandle as unknown as ImpostorFieldHandle<Api>, point: best.point.clone(), distance: best.distance};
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
    this.#cache.reserve(this.#cache.count + sprites.length);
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
    this.#cache.reserve(this.#cache.count + 1);
    return this.#adopt(record, sprite, yaw, scale) as unknown as ImpostorFieldHandle<Api>;
  }

  /**
   * Plants the copies of `object` — an instanced `.glb` node, its group of several materials or linked
   * duplicates — as objects of `species`, each at the place of its copy in the local space of the field:
   * its position, the twist of its turn about +Y as `yaw`, the mean of its axis scales as `scale`. The
   * object leaves its parent and stays the caller's, its geometries and materials never disposed. A copy
   * is tilted when its up axis leans more than 0.5° from +Y, its axis scales differ by more than 0.5 % or
   * it is mirrored: with `straighten` left out it stays tilted, in an `InstancedMesh` per part that is a
   * child of the field and its own — no handle, no feature, no shadow — and the first such call of a
   * field warns once; `straighten: false` keeps it tilted without the warning, `true` stands it upright.
   * Without `species` it adds one under the name of the object, its parts the copy's geometries and
   * materials and its sheet `bakeImpostor(renderer, …, options.bake)`; the field owns that sheet and
   * disposes it. `options.materials` are the source materials of that species, as `addSpecies()` takes them,
   * so its models and its tilted copies draw with them where the sheet is baked of the object's own. Once
   * disposed it plants nothing and answers an empty list, the object left in its parent.
   *
   * @param renderer read only where a sheet is baked
   * @returns the handles of the planted copies, in the order of the copies, tilted ones left out
   * @throws (rejects with) a `TypeError` for `options` that are no object, a `species` that is no string,
   *   a `straighten` that is no boolean, a `bake` or `materials` beside `species`, `materials` that are no
   *   material or list of them, and an object that is none of the three forms — an `InstancedMesh`, a group
   *   of them of one count, `Mesh`es sharing one geometry and material —, or that holds an `InstancedMesh`
   *   with children of its own, a `SkinnedMesh` or a `BatchedMesh`; a `RangeError` for a copy whose matrix is
   *   not finite and a list of `materials` of another length than the parts; an `Error` for a mesh of a group
   *   that is moved, turned or scaled within it, for a species not added, for parts that differ from the
   *   species' — their count, the vertices or the indices of a part —, for an object without a name or one
   *   whose name is a species already; what `bakeImpostor()` and `addSpecies()` refuse; and what `plant()`
   *   refuses. Nothing is planted then, the object stays in its parent; a species added stays where only
   *   `plant()` refused
   */
  async plantFrom(
    renderer: WebGPURenderer,
    object: Object3D,
    options: PlantFromOptions = {},
  ): Promise<ImpostorFieldHandle<Api>[]> {
    if (!isRecord(options as unknown)) {
      throw new TypeError(
        `${PLANT_FROM}: the options must be an object {species, straighten, bake, materials}, got ${describeValue(options)}`,
      );
    }
    const {species, straighten, bake, materials} = options;
    if (species !== undefined && typeof species !== 'string') {
      throw new TypeError(`${PLANT_FROM}: species must be a string, got ${describeValue(species)}`);
    }
    if (straighten !== undefined && typeof straighten !== 'boolean') {
      throw new TypeError(`${PLANT_FROM}: straighten must be true or false, got ${describeValue(straighten)}`);
    }
    if (species !== undefined && bake !== undefined) {
      throw new TypeError(`${PLANT_FROM}: bake bakes the sheet of a species plantFrom() adds — leave it out beside species`);
    }
    const copies = copiesOf(object, PLANT_FROM);
    if (materials !== undefined) this.#checkPlantMaterials(materials, species, copies);
    let record: Species | undefined;
    if (species !== undefined) record = this.#speciesNamed(species, PLANT_FROM);
    else this.#checkNewName(copies.name);
    if (this.#disposed) return [];
    if (record !== undefined) {
      const differs = this.#partsDiffer(copies.parts, record);
      if (differs !== undefined) {
        throw new Error(
          `${PLANT_FROM}: the parts of ${describeValue(copies.name)} differ from the parts of the species ${describeValue(species)}: ${differs}`,
        );
      }
    }

    this.updateWorldMatrix(true, false);
    const fieldInverse = this.matrixWorld.clone().invert();
    const local = copies.matrices.map((matrix) => new Matrix4().multiplyMatrices(fieldInverse, matrix));
    const straight: ImpostorFieldPlace[] = [];
    const kept: Matrix4[] = [];
    local.forEach((matrix) => {
      const {tilted, ...place} = placeOfCopy(matrix);
      if (tilted && straighten !== true) kept.push(matrix);
      else straight.push(place);
    });

    if (record === undefined) {
      const model = new Group();
      for (const {geometry, material} of copies.parts) model.add(new Mesh(geometry, material));
      const sheet = await bakeImpostor(renderer, model, bake);
      try {
        if (this.#disposed) {
          sheet.dispose();
          return [];
        }
        this.#checkNewName(copies.name);
        this.addSpecies(copies.name, {sheet, parts: copies.parts, materials});
      } catch (error) {
        sheet.dispose();
        throw error;
      }
      record = this.#species.get(copies.name)!;
      record.ownedSheet = sheet;
    }

    const handles = straight.length > 0 ? this.plant(record.view.name, straight) : [];
    if (kept.length > 0) {
      this.#keepTilted(copies.parts, record.materials, kept);
      if (straighten === undefined) this.#warnTilted(copies.name, kept.length);
    }
    object.removeFromParent();
    return handles;
  }

  /**
   * Takes the object of `handle` away, in both forms — a model goes back to the pool, and the next
   * `update()` picks the near objects again —; its `alive` is `false`, its accessors read the values it
   * had, and every write and every method call throws from then on. Does nothing for a freed handle and
   * for a handle of another field.
   */
  freeInstance(handle: ImpostorFieldHandle<Api>): void {
    const planted = this.#retire(handle);
    planted?.[speciesKey].sprites.freeInstance(planted[spriteKey]);
  }

  /**
   * Takes every object away, for a field planted anew; every handle is freed. The species stay. Unlike
   * `Object3D#clear()`, which it overrides, it leaves a child the caller added. It also removes and
   * disposes the tilted `InstancedMesh`es of `plantFrom()`.
   */
  override clear(): this {
    for (const mesh of this.#tilted) {
      this.remove(mesh);
      mesh.dispose();
    }
    this.#tilted.length = 0;
    for (const handle of this.#near) {
      handle[speciesKey].meshes.freeInstance(handle[instanceKey]!);
      handle[instanceKey] = undefined;
    }
    this.#near.length = 0;
    for (const species of this.#speciesList) {
      species.sprites.clear();
      species.wrote = false;
      species.bound.makeEmpty();
      for (const mesh of species.meshes.meshes) {
        mesh.visible = false;
        mesh.geometry.boundingSphere?.makeEmpty();
      }
    }
    this.#boundsDirty = false;
    const cache = this.#cache;
    const {handles} = cache;
    for (let i = 0; i < cache.count; i++) {
      handles[i]!.alive = false;
      this.#freed.push(handles[i]!);
      handles[i] = undefined;
    }
    cache.count = 0;
    this.#bySprite.clear();
    this.#pick.near.fill(0);
    this.#pick.invalidate();
    // every handle is freed: the list lets go of them
    this.#written.fill(undefined, 0, this.#writtenCount);
    this.#writtenCount = 0;
    this.#wrote = false;
    return this;
  }

  /**
   * Call it once per frame, before rendering: reads what was written through the handles since the
   * last call, widens the reach of a species' chunks where a larger scale was written, picks the near
   * objects — again only once the camera moved 5 % of the shortest near distance, or after a plant, a
   * free, a move, a hide or a changed reach —, hands over between sprite and model, sets the sphere of
   * every part around the near objects of its species, then updates every sprite field and every
   * model, each uploading what was marked, and emits `OnFieldChange` if anything changed since the last
   * call. Once disposed it does nothing.
   *
   * @param renderer the height of its drawing buffer works the reach out of `texelZoom`; a field of a
   *   fixed `reach` does without it
   * @throws a `TypeError` for a camera that is no three.js `Camera`, and with `texelZoom` for a camera
   *   that is no `PerspectiveCamera` and for a missing renderer, before anything is read; a `RangeError`,
   *   once the frame's work is done, for an object written a scale that is no finite number of 0 or
   *   more — the object stays out of the pick, never a model, until a later write gives it a scale of
   *   0 or more; what the `update()` of a sprite field or a model and a listener of `OnFieldChange`
   *   throw, once every other ran. Several as an `AggregateError`
   */
  update(camera: Camera, renderer?: {getDrawingBufferSize(target: Vector2): Vector2}): void {
    if (this.#disposed) return;
    if ((camera as {isCamera?: unknown} | null | undefined)?.isCamera !== true) {
      throw new TypeError(`${UPDATE}: the camera is no three.js Camera, got ${describeThreeValue(camera, 'isObject3D')}`);
    }
    this.#updateReach(camera, renderer);
    let errors: unknown[] | undefined;
    const written = this.#written;
    for (let i = 0; i < this.#writtenCount; i++) {
      const handle = written[i]!;
      written[i] = undefined;
      handle[writtenKey] = false;
      // a handle freed since its write has left the cache
      if (!handle.alive) continue;
      try {
        if (!this.#reread(handle)) {
          handle[speciesKey].wrote = true;
          this.#wrote = true;
        }
      } catch (error) {
        // a refused scale leaves the object read and out of the pick; the list and the frame go on
        (errors ??= []).push(error);
      }
    }
    this.#writtenCount = 0;

    // the camera in the space of the field, where the objects stand
    const at = this.worldToLocal(camera.getWorldPosition(this.#cameraAt));
    const cache = this.#cache;
    const pick = this.#pick;
    if (pick.pick(at, cache.count, cache.cx, cache.cy, cache.cz, cache.radius, cache.reach, cache.hidden)) {
      // going off first: a full set of models never runs out of instances
      for (let k = 0; k < pick.leftCount; k++) this.#leave(cache.handles[pick.left[k]!]!);
      for (let k = 0; k < pick.enteredCount; k++) this.#enter(cache.handles[pick.entered[k]!]!);
    }
    if (this.#boundsDirty) this.#bound();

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
    if (this.#planted.length + this.#freed.length + this.#moved.length + this.#hidden.length > 0 || this.#wrote) {
      try {
        this.#report();
      } catch (error) {
        (errors ??= []).push(error);
      }
    }
    if (errors !== undefined) {
      throwCollected(errors, `${UPDATE}: more than one scale was refused or sprite field or model threw`);
    }
  }

  /**
   * Releases every sprite field, every model and the materials the field derived; a sheet, a part and
   * a material handed in stay the caller's. Every handle is freed, as by {@link clear}. The field leaves
   * the scene graph first and fires three's `dispose` event. Afterwards `plant()` plants nothing and
   * `createInstance()` and `addSpecies()` throw. A second call does nothing. It also removes and
   * disposes the tilted `InstancedMesh`es of `plantFrom()` and the sheets it baked.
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
      species.ownedSheet?.dispose();
    }
  }

  // the trailing reach is the one argument after the value that is an object, whatever the count of numbers
  #setUniform(
    where: string,
    only: Species | undefined,
    name: string,
    x: number,
    a: number | UniformReach | undefined,
    b: number | UniformReach | undefined,
    c: number | UniformReach | undefined,
    d: UniformReach | undefined,
  ): void {
    let reach: UniformReach | undefined;
    if (typeof d === 'object' && d !== null) reach = d;
    else if (typeof c === 'object' && c !== null) [reach, c] = [c, undefined];
    else if (typeof b === 'object' && b !== null) [reach, b] = [b, undefined];
    else if (typeof a === 'object' && a !== null) [reach, a] = [a, undefined];
    const forms = this.#formsOf(where, name, reach);
    // without a species no form checks the value: the field does, so that the record holds none a species refuses
    if (this.#speciesList.length === 0) this.#assertValue(where, name, forms, x, a as number, b as number, c as number);
    for (let i = 0; i < this.#speciesList.length; i++) {
      const species = this.#speciesList[i]!;
      if (only !== undefined && species !== only) continue;
      if ((forms & SPRITE_FORM) !== 0) species.sprites.setUniform(name, x, a as number, b as number, c as number);
      if ((forms & MODEL_FORM) !== 0) species.meshes.setUniform(name, x, a as number, b as number, c as number);
    }
    if (only === undefined) this.#recordValue(name, forms, x, a as number, b as number, c as number);
  }

  // a source with a write() and the type of the uniform in each form it reaches: vec3 or vec4
  #assertSource(name: string, forms: number, source: SpriteUniformSource): void {
    if (source == null || typeof source.write !== 'function' || (source.type !== 'vec3' && source.type !== 'vec4')) {
      throw new TypeError(
        `${BIND_UNIFORM}: bindUniform(${describeValue(name)}) takes a source with a type of vec3 or vec4 and a write(), got ${describeValue(source)}`,
      );
    }
    for (const [form, sizes] of [
      [SPRITE_FORM, this.#kinds.spriteUniformSizes],
      [MODEL_FORM, this.#kinds.meshUniformSizes],
    ] as const) {
      if ((forms & form) !== 0 && sizes.get(name) !== (source.type === 'vec3' ? 3 : 4)) {
        throw new TypeError(
          `${BIND_UNIFORM}: the uniform ${describeValue(name)} takes ${sizes.get(name)} numbers, and the source bound to it writes a ${source.type}`,
        );
      }
    }
  }

  // the count and the finiteness of the numbers, as the uniforms of the forms would refuse them
  #assertValue(where: string, name: string, forms: number, x: number, y?: number, z?: number, w?: number): void {
    const given = w !== undefined ? 4 : z !== undefined ? 3 : y !== undefined ? 2 : 1;
    const numbers = [x, y, z, w].slice(0, given);
    for (const [form, sizes] of [
      [SPRITE_FORM, this.#kinds.spriteUniformSizes],
      [MODEL_FORM, this.#kinds.meshUniformSizes],
    ] as const) {
      if ((forms & form) === 0) continue;
      const size = sizes.get(name)!;
      if (given !== size || !numbers.every(Number.isFinite)) {
        throw new TypeError(
          `${where}: the uniform ${describeValue(name)} takes ${size === 1 ? 'a finite number' : `${size} finite numbers`}, got ${describeValue(given === 1 ? x : numbers)}`,
        );
      }
    }
  }

  // the record of `name` for the forms of a call, which a species added later replays
  #record<T>(records: Map<string, PerForm<T>>, name: string): PerForm<T> {
    let record = records.get(name);
    if (record === undefined) records.set(name, (record = [undefined, undefined]));
    return record;
  }

  // the numbers of a call, overwritten in place: setUniform() runs every frame
  #recordValue(name: string, forms: number, x: number, y?: number, z?: number, w?: number): void {
    const record = this.#record(this.#uniformValues, name);
    for (let form = 0; form < 2; form++) {
      if ((forms & (SPRITE_FORM << form)) === 0) continue;
      const kept = (record[form] ??= [x]);
      kept[0] = x;
      kept[1] = y;
      kept[2] = z;
      kept[3] = w;
    }
  }

  // what the field wrote and bound so far, into the sprite field and the model of a new species
  #replay(sprites: SpriteField<object>, meshes: FeatureMeshes<object>): void {
    for (const [name, [sprite, model]] of this.#uniformValues) {
      if (sprite !== undefined) sprites.setUniform(name, ...(sprite as [number]));
      if (model !== undefined) meshes.setUniform(name, ...(model as [number]));
    }
    for (const [name, [sprite, model]] of this.#bindings) {
      if (sprite !== undefined) sprites.bindUniform(name, sprite);
      if (model !== undefined) meshes.bindUniform(name, model);
    }
  }

  // the forms a call reaches: those of the reach that declare the name, or all that do without one
  #formsOf(where: string, name: string, reach: UniformReach | undefined): number {
    const form = reach?.form;
    if (form !== undefined && form !== 'sprite' && form !== 'model') {
      throw new TypeError(`${where}: the form must be 'sprite' or 'model', got ${describeValue(form)}`);
    }
    const sprite = this.#spriteUniforms.has(name);
    const model = this.#kinds.meshUniforms.has(name);
    if (form === undefined) {
      if (!sprite && !model) throw new TypeError(`${where}: no feature of the field declares the uniform ${describeValue(name)}`);
      return (sprite ? SPRITE_FORM : 0) | (model ? MODEL_FORM : 0);
    }
    if (!(form === 'sprite' ? sprite : model)) {
      throw new TypeError(`${where}: the ${form} declares no uniform ${describeValue(name)}`);
    }
    return form === 'sprite' ? SPRITE_FORM : MODEL_FORM;
  }

  // the name a species plantFrom() adds takes: the name of the object, free
  #checkNewName(name: string): void {
    if (name === '') {
      throw new Error(`${PLANT_FROM}: the object has no name to name its species after — name it, or give options.species`);
    }
    if (this.#species.has(name)) {
      throw new Error(
        `${PLANT_FROM}: the species ${describeValue(name)} is added already — give species: ${describeValue(name)} to plant into it`,
      );
    }
  }

  // the materials of plantFrom(): none beside a species, a material or a list of one per part
  #checkPlantMaterials(materials: unknown, species: string | undefined, copies: {name: string; parts: readonly unknown[]}): void {
    if (species !== undefined) {
      throw new TypeError(`${PLANT_FROM}: materials are those of a species plantFrom() adds — leave them out beside species`);
    }
    const isMaterial = (value: unknown) => isObject(value) && value['isMaterial'] === true;
    const wanted = 'materials must be a material or a list of one per part';
    if (!Array.isArray(materials)) {
      if (!isMaterial(materials))
        throw new TypeError(`${PLANT_FROM}: ${wanted}, got ${describeThreeValue(materials, 'isMaterial')}`);
      return;
    }
    const at = materials.findIndex((entry) => !isMaterial(entry));
    if (at >= 0) {
      throw new TypeError(
        `${PLANT_FROM}: materials[${at}] must be a material, got ${describeThreeValue(materials[at], 'isMaterial')}`,
      );
    }
    const count = copies.parts.length;
    if (materials.length !== count) {
      throw new RangeError(
        `${PLANT_FROM}: materials lists ${materials.length} ${materials.length === 1 ? 'material' : 'materials'} for the ${count} ${count === 1 ? 'part' : 'parts'} of ${describeValue(copies.name)}`,
      );
    }
  }

  // what differs between the parts of a planted object and the model of a species: their count, then per part
  // the vertices and the indices — undefined where they are alike
  #partsDiffer(parts: readonly {readonly geometry: BufferGeometry}[], species: Species): string | undefined {
    const models = species.meshes.meshes;
    if (parts.length !== models.length)
      return `${parts.length} ${parts.length === 1 ? 'part' : 'parts'} against ${models.length}`;
    const indices = (count: number | undefined) => (count === undefined ? 'no index' : `${count} indices`);
    for (let i = 0; i < parts.length; i++) {
      const {geometry} = parts[i]!;
      const model = models[i]!.geometry;
      const position = geometry.attributes['position'];
      if (position === undefined) return `part ${i} holds no position`;
      const [vertices, modelVertices] = [position.count, model.attributes['position']!.count];
      if (vertices !== modelVertices) return `part ${i} holds ${vertices} vertices against ${modelVertices}`;
      const [index, modelIndex] = [geometry.index?.count, model.index?.count];
      if (index !== modelIndex) return `part ${i} holds ${indices(index)} against ${indices(modelIndex)}`;
    }
    return undefined;
  }

  // the tilted copies, one InstancedMesh per part, drawn with the species' source material of the part where it has one
  #keepTilted(parts: readonly FeatureMeshesPart[], materials: Species['materials'], matrices: readonly Matrix4[]): void {
    parts.forEach(({geometry, material}, i) => {
      const mesh = new InstancedMesh(
        geometry,
        Array.isArray(materials) ? materials[i] : (materials ?? material),
        matrices.length,
      );
      mesh.name = TILTED_NAME;
      matrices.forEach((matrix, j) => mesh.setMatrixAt(j, matrix));
      this.#tilted.push(mesh);
      this.add(mesh);
    });
  }

  #warnTilted(name: string, count: number): void {
    if (this.#warnedTilted) return;
    this.#warnedTilted = true;
    const lacks = this.#features.map(({name}) => (name === 'wave' || name === 'bendByWind' ? 'sway' : name));
    if (this.#shadow) lacks.push('shadow');
    lacks.push('handle');
    const no = lacks.map((word) => `no ${word}`).join(', ');
    const [subject, them] =
      count === 1 ? ['1 copy of', 'is tilted and stays as it is'] : [`${count} copies of`, 'are tilted and stay as they are'];
    // biome-ignore lint/suspicious/noConsole: the warning to the developer is the point
    console.warn(
      `${WHERE}: ${subject} ${describeValue(name)} ${them} — ${no}; plantFrom(…, {straighten: true}) stands ${count === 1 ? 'it' : 'them'} upright in the field, {straighten: false} keeps ${count === 1 ? 'it' : 'them'} tilted without this warning`,
    );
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
    const cache = this.#cache;
    const index = cache.count++;
    handle[indexKey] = index;
    cache.handles[index] = handle;
    this.#bySprite.set(sprite, handle);
    this.#planted.push(handle);
    cache.species[index] = species.index;
    cache.reach[index] = species.reach;
    this.#place(handle);
    // a plant in front of a camera that stands is near in the next update()
    this.#pick.invalidate();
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
      [instanceKey]: VO | undefined = undefined;
      [nearKey] = 0;
    } as unknown as new () => Planted;
    return species.Handle;
  }

  // the reach of every species for this frame — the fixed one, or worked out of texelZoom, the camera
  // and the drawing buffer — and the step of the pick; a reach that changed reaches every object of the
  // species and picks again
  #updateReach(camera: Camera, renderer: {getDrawingBufferSize(target: Vector2): Vector2} | undefined): void {
    let fov = 0;
    let height = 0;
    if (this.#reach === undefined) {
      if ((camera as Partial<PerspectiveCamera> | null)?.isPerspectiveCamera !== true) {
        throw new TypeError(`${UPDATE}: texelZoom needs a PerspectiveCamera — give the field a fixed reach for another camera`);
      }
      if (typeof renderer?.getDrawingBufferSize !== 'function') {
        throw new TypeError(
          `${UPDATE}: texelZoom needs the renderer, for the height of the drawing buffer — give update() the renderer or the field a fixed reach`,
        );
      }
      // the field of view the projection draws with, a zoom of the camera included
      fov = (camera as PerspectiveCamera).getEffectiveFOV();
      height = renderer.getDrawingBufferSize(this.#bufferSize).y;
    }
    const list = this.#speciesList;
    let step = Number.POSITIVE_INFINITY;
    let changed = false;
    // a reach answers a fraction, which a call not inlined boxes: it is worked out again only when
    // the view changed, or for a species added since
    const stale = fov !== this.#reachFov || height !== this.#reachHeight;
    this.#reachFov = fov;
    this.#reachHeight = height;
    for (let i = 0; i < list.length; i++) {
      const species = list[i]!;
      let reach = species.reach;
      if (this.#reach === undefined && (stale || Number.isNaN(reach)))
        reach = reachOf(species.cellSize, fov, height, this.#texelZoom);
      if (reach !== species.reach) {
        species.reach = reach;
        changed = true;
      }
      step = Math.min(step, (reach * species.radius) / REPICK_SHARE);
    }
    this.#pick.step = step;
    if (!changed) return;
    const cache = this.#cache;
    for (let i = 0; i < cache.count; i++) cache.reach[i] = list[cache.species[i]!]!.reach;
    this.#pick.invalidate();
  }

  // the placement of an object as its sprite holds it now, into the cache; a move, a turn, a new size
  // or a hide picks again, and sets the spheres of the parts anew for a near object. Throws, once the
  // object is read, for a scale #place() keeps out of the pick
  #reread(handle: Planted): boolean {
    const sprite = handle[spriteKey];
    const index = handle[indexKey];
    const cache = this.#cache;
    // Object.is: a NaN written once is read once, not again at every later write to the object
    const moved =
      !Object.is(sprite.x, cache.x[index]) ||
      !Object.is(sprite.y, cache.y[index]) ||
      !Object.is(sprite.z, cache.z[index]) ||
      !Object.is(sprite.yaw, cache.yaw[index]) ||
      !Object.is(sprite.scale, cache.scale[index]);
    const shown = !Object.is(sprite.visible, cache.visible[index]);
    if (!moved && !shown) return false;
    if (moved) this.#moved.push(handle);
    if (shown) this.#hidden.push(handle);
    const usable = this.#place(handle);
    this.#pick.invalidate();
    if (handle[instanceKey] !== undefined) this.#boundsDirty = true;
    if (!usable) {
      throw new RangeError(
        `${UPDATE}: an object of the species ${describeValue(handle[speciesKey].view.name)} has a scale of ${describeValue(sprite.scale)} — a scale is a finite number of 0 or more`,
      );
    }
    return true;
  }

  // the placement of an object and its bounding sphere where it stands — the centre of the sheet turned
  // about the up axis and scaled from the foot, as Vector3#applyAxisAngle() turns it — into the cache;
  // answers whether the scale is one the field can use
  #place(handle: Planted): boolean {
    const sprite = handle[spriteKey];
    const species = handle[speciesKey];
    const index = handle[indexKey];
    const cache = this.#cache;
    const {x, y, z, yaw, scale, visible} = sprite;
    cache.x[index] = x;
    cache.y[index] = y;
    cache.z[index] = z;
    cache.yaw[index] = yaw;
    cache.scale[index] = scale;
    cache.visible[index] = visible;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const {centerX, centerY, centerZ} = species;
    cache.cx[index] = x + (centerX * cos + centerZ * sin) * scale;
    cache.cy[index] = y + centerY * scale;
    cache.cz[index] = z + (centerZ * cos - centerX * sin) * scale;
    cache.radius[index] = species.radius * scale;
    // a handle writes its sprite unchecked: a scale that is no finite number of 0 or more keeps the
    // object out of the pick and the chunks as wide as they are. Inline, as update() reads every write
    const usable = scale >= 0 && scale < Number.POSITIVE_INFINITY;
    cache.hidden[index] = visible < SHOWN_FROM || !usable ? 1 : 0;
    if (usable) this.#widen(species, scale);
    return usable;
  }

  // frees the object of `handle` but for its sprite, which the caller frees; `undefined` for what is no live object of this field
  #retire(handle: ImpostorFieldHandle): Planted | undefined {
    const planted = handle as unknown as Planted | null | undefined;
    const species = planted?.[speciesKey];
    if (species === undefined || this.#speciesList[species.index] !== species || !planted!.alive) return undefined;
    // alive is a field anyone may write: only the handle in its own slot is this field's live object
    if (this.#cache.handles[planted![indexKey]] !== planted) return undefined;
    if (planted![instanceKey] !== undefined) this.#leave(planted!);
    planted!.alive = false;
    this.#freed.push(planted!);
    this.#release(planted!);
    return planted!;
  }

  #freeAll(handles: readonly ImpostorFieldHandle[]): void {
    const sprites = new Map<Species, Planted[typeof spriteKey][]>();
    for (const handle of handles) {
      const planted = this.#retire(handle);
      if (planted === undefined) continue;
      const list = sprites.get(planted[speciesKey]);
      if (list === undefined) sprites.set(planted[speciesKey], [planted[spriteKey]]);
      else list.push(planted[spriteKey]);
    }
    for (const [species, list] of sprites) SpriteFieldInternals.free(species.sprites, list);
  }

  // the last object of the cache takes the slot of a freed one, its near flag with it
  #release(handle: Planted): void {
    const index = handle[indexKey];
    const cache = this.#cache;
    this.#bySprite.delete(handle[spriteKey]);
    const last = cache.remove(index);
    if (index !== last) cache.handles[index]![indexKey] = index;
    this.#pick.moveIndex(last, index);
    this.#pick.invalidate();
  }

  // an object comes near: a model instance of its species, filled from the sprite, stands in for it
  #enter(handle: Planted): void {
    // never undefined: those that go off go first, and each species holds nearLimit instances
    handle[instanceKey] = expectDefined(handle[speciesKey].meshes.createInstance(), 'a model instance');
    handle[nearKey] = this.#near.length;
    this.#near.push(handle);
    this.#copy(handle);
    (handle[spriteKey] as unknown as {fieldNear: number}).fieldNear = 1;
    this.#boundsDirty = true;
  }

  // an object goes off: its model instance goes back, its sprite — never out of date — is drawn again
  #leave(handle: Planted): void {
    handle[speciesKey].meshes.freeInstance(handle[instanceKey]!);
    handle[instanceKey] = undefined;
    const near = this.#near;
    const last = near.pop()!;
    if (last !== handle) {
      near[handle[nearKey]] = last;
      last[nearKey] = handle[nearKey];
    }
    (handle[spriteKey] as unknown as {fieldNear: number}).fieldNear = 0;
    this.#boundsDirty = true;
  }

  // every instance attribute of the mesh kind from the sprite of a near object into its model instance,
  // straight from buffer to buffer, as SpriteField#follow() reads a position
  #copy(handle: Planted): void {
    const species = handle[speciesKey];
    const instance = handle[instanceKey]!;
    const live = liveSpriteOf(handle[spriteKey])!;
    const spritePool = live.pool;
    const spriteSlot = VOUtils.getIndex(live.sprite);
    const meshPool = species.meshes.instancePool!;
    const meshSlot = VOUtils.getIndex(instance);
    const layouts = species.layouts ?? this.#layoutsOf(species, spritePool, meshPool);
    const spriteBuffers = spritePool.buffer.buffers;
    const meshBuffers = meshPool.buffer.buffers;
    for (let i = 0; i < layouts.length; i++) {
      const layout = layouts[i]!;
      const from = spriteBuffers.get(layout.spriteBuffer)!.typedArray!;
      const into = meshBuffers.get(layout.meshBuffer)!.typedArray!;
      const f = spriteSlot * layout.spriteStride + layout.spriteOffset;
      const t = meshSlot * layout.meshStride + layout.meshOffset;
      for (let k = 0; k < layout.size; k++) into[t + k] = from[f + k]!;
    }
    meshPool.touchVO(instance);
  }

  // the copies of a species resolved against its pools, once: every pool of a kind lays out alike
  #layoutsOf(species: Species, spritePool: PoolLayout, meshPool: PoolLayout): readonly CopyLayout[] {
    const resolve = (pool: PoolLayout, name: string) => {
      const layout = pool.buffer.bufferAttributes.get(name)!;
      const record = pool.buffer.buffers.get(layout.bufferName)!;
      return {buffer: layout.bufferName, offset: layout.offset, stride: pool.descriptor.vertexCount * record.itemSize};
    };
    species.layouts = species.copies.map(({sprite, mesh, size}) => {
      const from = resolve(spritePool, sprite);
      const into = resolve(meshPool, mesh);
      return {
        spriteBuffer: from.buffer,
        spriteOffset: from.offset,
        spriteStride: from.stride,
        meshBuffer: into.buffer,
        meshOffset: into.offset,
        meshStride: into.stride,
        size,
      };
    });
    return species.layouts;
  }

  // the sphere of each part around the near objects of its species, so three culls the models of each
  // species against the view; a species without a near object hides its parts
  #bound(): void {
    const list = this.#speciesList;
    for (let i = 0; i < list.length; i++) list[i]!.bound.makeEmpty();
    const cache = this.#cache;
    const sphere = this.#objectSphere;
    const near = this.#near;
    for (let i = 0; i < near.length; i++) {
      const handle = near[i]!;
      const index = handle[indexKey];
      sphere.center.set(cache.cx[index]!, cache.cy[index]!, cache.cz[index]!);
      sphere.radius = cache.radius[index]!;
      handle[speciesKey].bound.union(sphere);
    }
    for (let i = 0; i < list.length; i++) {
      const {bound, meshes} = list[i]!;
      const parts = meshes.meshes;
      const shown = !bound.isEmpty();
      for (let j = 0; j < parts.length; j++) {
        parts[j]!.visible = shown;
        parts[j]!.geometry.boundingSphere!.copy(bound);
      }
    }
    this.#boundsDirty = false;
  }

  #assertCallback(callback: unknown, where: string): void {
    if (typeof callback !== 'function')
      throw new TypeError(`${where}: callback must be a function, got ${describeValue(callback)}`);
  }

  // the handles of a list read before, left out once freed: a callback may free any of them
  #visit(list: Planted[], callback: (handle: ImpostorFieldHandle<Api>) => void): void {
    for (let i = 0; i < list.length; i++) {
      if (list[i]!.alive) callback(list[i] as unknown as ImpostorFieldHandle<Api>);
    }
  }

  // emits what changed since the last update(), the lists handed over: a frame without a change builds none
  #report(): void {
    const written = new Set<string>();
    for (const species of this.#speciesList) {
      if (!species.wrote) continue;
      species.wrote = false;
      written.add(species.view.name);
    }
    this.#wrote = false;
    // a handle freed since is reported freed alone
    const alive = ({alive}: Planted) => alive;
    const change = {
      field: this,
      planted: this.#planted.filter(alive),
      freed: this.#freed,
      moved: this.#moved.filter(alive),
      hidden: this.#hidden.filter(alive),
      written,
    } as unknown as ImpostorFieldChange<Api>;
    this.#planted = [];
    this.#freed = [];
    this.#moved = [];
    this.#hidden = [];
    emitStrict(this, OnFieldChange, change);
  }

  // every write through a handle: a near object's model takes it at once, and update() reads the object once
  #noteWrite(handle: Planted): void {
    if (handle[instanceKey] !== undefined) this.#copy(handle);
    if (handle[writtenKey]) return;
    handle[writtenKey] = true;
    this.#written[this.#writtenCount++] = handle;
  }
}
