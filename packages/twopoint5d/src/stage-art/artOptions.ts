import type {Texture, WebGPURenderer} from 'three/webgpu';

import type {SpriteFeature} from '../sprites/SpriteFeature.js';
import type {FeatureSpritesMaterialParameters} from '../sprites/FeatureSprites/FeatureSpritesMaterial.js';
import type {IProjection} from '../stage/IProjection.js';
import {ProjectionPlane, type ProjectionPlaneDescription} from '../stage/ProjectionPlane.js';
import type {DynamicAtlasFilter} from '../texture/DynamicAtlas.js';
import {TextureAtlas} from '../texture/TextureAtlas.js';
import {TextureStore} from '../texture/TextureStore.js';
import {describeThreeValue} from '../utils/describeThreeValue.js';
import {describeValue} from '../utils/describeValue.js';
import {isObject} from '../utils/isObject.js';
import {isRecord} from '../utils/isRecord.js';
import {artFrameOf} from './artLayout.js';
import {ART_FEATURE_NAMES, stageArtKind} from './stageArtKind.js';
import {
  type ArtLayerDef,
  type ArtLayerOptions,
  checkArtSourceOptions,
  checkLayerDefs,
  layerFileName,
  readLayerFiles,
} from './artSources.js';

/**
 * Where an art takes its layers from: an atlas item of a `TextureStore` — an Aseprite sheet with
 * split layers or a trimmed atlas —, or the same, already loaded, as an atlas and its texture. An
 * art of a store item follows it: a sheet parsed again under the id reaches the running art. With
 * `layers` the layers are loose: each takes the frames and the place its definition gives it.
 * `files` lists full-canvas PNGs of a paint tool, one per layer, bottom first, under `baseUrl` —
 * the query of a url goes out with the request and is no part of the layer's name —, or `File`s —
 * dropped on a page, named by their `name` and never fetched —: the art loads, trims and packs them
 * itself, into an atlas it reads with `filter` — `'linear'` by default, `'nearest'` for pixel art,
 * which wants every texel whole. The art may be handed a promise of a source as well.
 */
export type StageArtSource =
  | {readonly store: TextureStore; readonly id: string; readonly layers?: readonly ArtLayerDef[]}
  | {readonly atlas: TextureAtlas<unknown>; readonly texture: Texture; readonly layers?: readonly ArtLayerDef[]}
  | {readonly files: readonly (string | File)[]; readonly baseUrl?: string; readonly filter?: DynamicAtlasFilter};

/** A source of an atlas item of a store, with loose layers or without. */
export type StoreSource = Extract<StageArtSource, {readonly store: TextureStore}>;
/** A source of an atlas and its texture, already loaded, with loose layers or without. */
export type AtlasSource = Extract<StageArtSource, {readonly atlas: TextureAtlas<unknown>}>;
/** A source of full-canvas layer files. */
export type FilesSource = Extract<StageArtSource, {readonly files: readonly (string | File)[]}>;

/** The options of a `StageArt`. Every field is optional. */
export interface StageArtOptions<Features extends SpriteFeature = SpriteFeature> {
  /** The name the messages of the art give it: `StageArt "kitchen": …`. */
  name?: string;
  /** Artwork pixels per unit of the stage. Default 1. */
  pxPerUnit?: number;
  /** The point of the canvas that lands on the origin of the art. Default the middle of the canvas, `[0, 0]` without one. */
  origin?: readonly [number, number];
  /** The point of the canvas the camera looks at in its rest, in artwork pixels. Default `origin`. */
  focus?: readonly [number, number];
  /**
   * The projection of the stage — `stage.projection` —: its plane is the plane of the art, and the
   * distance of the camera of a `ParallaxProjection` compensates the layers at a depth. `art.projection`
   * swaps it.
   */
  projection?: IProjection;
  /** The plane of the art where the projection has none, or without a projection. Default `'xy|bottom-left'`. */
  plane?: ProjectionPlane | ProjectionPlaneDescription;
  /** Whether a layer at a depth is drawn as painted at the rest of a parallax camera. Default `true`. */
  compensateDepth?: boolean;
  /** The layers to take, in this stacking order, bottom first; a name the source lacks stays hidden. */
  only?: readonly string[];
  /** What code says about a layer that the picture cannot, by name. */
  layers?: Readonly<Record<string, ArtLayerOptions>>;
  /**
   * Further sprite features for the kind of the art — `Flash` for a hover glow, `Tint` for a night
   * version, `PaletteSwap` —, after the features of the art itself. Their values are written through
   * `layer.sprite`, which goes past the change detection: report such a write to a `FramePacer`
   * yourself. A feature that takes a slot the art fills — a second frame source, another placement —
   * is refused, and the message names it.
   */
  features?: readonly Features[];
  /**
   * The parameters of the material of the mesh — `transparent` (default `true`), `depthWrite`
   * (default `false`), `depthTest`, `alphaTest`, … The textures, the placement and the mesh around
   * the material — its capacity, geometry and passes — are the art's own.
   */
  material?: Omit<FeatureSpritesMaterialParameters, 'textures' | 'placement' | 'resources' | 'pass'>;
  /**
   * The renderer the art is drawn with. A `files` source packs its pictures into an atlas of the next
   * power of two that holds them, up to the largest texture the device of the renderer allows once
   * it is initialised — 4096 without one. The other sources do not read it. It stays the caller's.
   */
  renderer?: WebGPURenderer;
}

/** An art holds at most this many layers: the index is the low part of `artOrder`, below 2^24 and so exact in a float32. */
export const MAX_LAYERS = 8192;

const OPTION_KEYS: readonly (keyof StageArtOptions)[] = [
  'name',
  'pxPerUnit',
  'origin',
  'focus',
  'projection',
  'plane',
  'compensateDepth',
  'only',
  'layers',
  'features',
  'material',
  'renderer',
];

// the keys of FeatureSprites that are no material parameter, and the material parameters the art sets itself
const OWN_MATERIAL_KEYS: readonly string[] = [
  'capacity',
  'geometry',
  'material',
  'grow',
  'passes',
  'attributeUsage',
  'baseArgs',
  'textures',
  'placement',
  'resources',
  'pass',
];

const PLANE_DESCRIPTIONS: readonly ProjectionPlaneDescription[] = [
  'xy|bottom-left',
  'xy|top-left',
  'xz|bottom-left',
  'xz|top-left',
];

const isProjection = (value: unknown): value is IProjection =>
  isObject(value) &&
  typeof value['updateViewRect'] === 'function' &&
  typeof value['getViewRect'] === 'function' &&
  typeof value['getScaleFactor'] === 'function' &&
  typeof value['createCamera'] === 'function' &&
  typeof value['updateCamera'] === 'function';

/** Throws a `TypeError` under `subject` for a projection that is no `IProjection`; the option and the setter of an art. */
export function checkProjection(subject: string, projection: unknown): asserts projection is IProjection {
  if (!isProjection(projection)) {
    throw new TypeError(
      `${subject}: projection must be an IProjection — stage.projection —, got ${describeThreeValue(projection, 'isObject3D')}`,
    );
  }
}

/** Throws a `TypeError` under `subject` for a plane that is neither a `ProjectionPlane` nor one of its four descriptions. */
export function checkPlane(subject: string, plane: unknown): asserts plane is ProjectionPlane | ProjectionPlaneDescription {
  if (!(plane instanceof ProjectionPlane) && !PLANE_DESCRIPTIONS.includes(plane as ProjectionPlaneDescription)) {
    throw new TypeError(
      `${subject}: plane must be a ProjectionPlane or one of ${PLANE_DESCRIPTIONS.map((description) => describeValue(description)).join(', ')}, got ${describeThreeValue(plane, 'isPlane')}`,
    );
  }
}

const isTexture = (value: unknown): value is Texture => isObject(value) && value['isTexture'] === true;

const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key));

/** The shape of a source: an atlas item of a store, an atlas and its texture, a list of files, or a promise of one. */
export type SourceShape = 'store' | 'atlas' | 'files' | 'promise';

// a list of urls and Files; `File` is guarded for a runtime without one
const isFileList = (value: unknown): value is readonly (string | File)[] =>
  Array.isArray(value) &&
  value.every((entry) => typeof entry === 'string' || (typeof File !== 'undefined' && entry instanceof File));

/** Whether `source` is a promise of a source — anything with a `then()`. */
export const isPromiseSource = (source: unknown): source is PromiseLike<unknown> =>
  isObject(source) && typeof source['then'] === 'function';

/** Whether `source` is an atlas item of a store; the content of `layers` is checked by `checkLayerDefs()`. */
export const isStoreSource = (source: unknown): source is StoreSource =>
  isRecord(source) &&
  source['store'] instanceof TextureStore &&
  typeof source['id'] === 'string' &&
  hasOnlyKeys(source, ['store', 'id', 'layers']);

/** Whether `source` is an atlas and its texture; the content of `layers` is checked by `checkLayerDefs()`. */
export const isAtlasSource = (source: unknown): source is AtlasSource =>
  isRecord(source) &&
  source['atlas'] instanceof TextureAtlas &&
  isTexture(source['texture']) &&
  hasOnlyKeys(source, ['atlas', 'texture', 'layers']);

/** Whether `source` is a list of layer files, each a url or a `File`, with an optional `baseUrl` and an optional `filter`. */
export const isFilesSource = (source: unknown): source is FilesSource =>
  isRecord(source) &&
  isFileList(source['files']) &&
  (source['baseUrl'] === undefined || typeof source['baseUrl'] === 'string') &&
  (source['filter'] === undefined || source['filter'] === 'linear' || source['filter'] === 'nearest') &&
  hasOnlyKeys(source, ['files', 'baseUrl', 'filter']);

/** The shape of `source`, `undefined` for none — an object with a key no shape has among them. */
export function shapeOf(source: unknown): SourceShape | undefined {
  if (isPromiseSource(source)) return 'promise';
  if (isStoreSource(source)) return 'store';
  if (isAtlasSource(source)) return 'atlas';
  if (isFilesSource(source)) return 'files';
  return undefined;
}

/** The shapes of a source, as a message writes them. */
export const SHAPES =
  "{store, id} or {atlas, texture} — each with layers for loose layers —, {files, baseUrl, filter} — each file a url or File, baseUrl optional, filter 'linear' or 'nearest' —, or a promise of one";

// The options as they are now, in a copy of the art's own: the fields the art reads later and that are
// objects of the caller — only, origin, focus and layers — copied as well, so that a later change to
// them reaches no load and no reload past the checks above. projection, plane, renderer, material and
// features stay the caller's objects; the copy holds only which of them the art takes
function copyOptions(opts: StageArtOptions): StageArtOptions {
  const copy: {-readonly [K in keyof StageArtOptions]: StageArtOptions[K]} = {...opts};
  if (opts.only !== undefined) copy.only = [...opts.only];
  if (opts.origin !== undefined) copy.origin = [opts.origin[0], opts.origin[1]];
  if (opts.focus !== undefined) copy.focus = [opts.focus[0], opts.focus[1]];
  // checked, so made of numbers, strings, pairs, lists, RegExps and poses alone: structuredClone() takes all of them
  if (opts.layers !== undefined) copy.layers = structuredClone(opts.layers);
  return copy;
}

/**
 * Throws what `new StageArt()` refuses of its source and its options (stage-art-layers.md §8), each
 * before anything is built, and answers the options and the subjects:
 * `subject` for the art's messages — `StageArt`, or `StageArt "<name>"` —, `where` for the refusals
 * of the constructor — `new StageArt()` until a name is given —, and for a list of files the names
 * of the layers it lists. The options it answers are a copy of the art's own, taken after the last
 * check, with copies of `only`, `origin`, `focus` and `layers`: a later change to the caller's
 * object reaches the art no more.
 */
export function checkStageArt(
  source: unknown,
  options: unknown,
): {options: StageArtOptions; subject: string; where: string; listed?: readonly string[]} {
  if (options !== undefined && !isRecord(options)) {
    throw new TypeError(`new StageArt(): the options must be an object, got ${describeValue(options)}`);
  }
  const opts: StageArtOptions = options ?? {};
  const {name} = opts;
  if (name !== undefined && typeof name !== 'string') {
    throw new TypeError(`new StageArt(): name must be a string, got ${describeValue(name)}`);
  }
  const subject = name === undefined ? 'StageArt' : `StageArt ${describeValue(name)}`;
  const where = name === undefined ? 'new StageArt()' : subject;
  for (const key of Object.keys(opts)) {
    if (!OPTION_KEYS.includes(key as keyof StageArtOptions)) {
      const known = OPTION_KEYS.map((option) => describeValue(option)).join(', ');
      throw new TypeError(`${where}: the options have no key ${describeValue(key)}; their keys are ${known}`);
    }
  }
  // checked here, worked out once the canvas is known
  artFrameOf(where, opts.pxPerUnit, opts.origin, opts.focus, undefined);
  if (opts.compensateDepth !== undefined && typeof opts.compensateDepth !== 'boolean') {
    throw new TypeError(`${where}: compensateDepth must be true or false, got ${describeValue(opts.compensateDepth)}`);
  }
  if (opts.projection !== undefined) checkProjection(where, opts.projection);
  if (opts.plane !== undefined) checkPlane(where, opts.plane);
  checkArtSourceOptions(where, {only: opts.only, layers: opts.layers});
  if (opts.only !== undefined && opts.only.length > MAX_LAYERS) {
    throw new RangeError(`${where}: only names ${opts.only.length} layers, and an art holds at most ${MAX_LAYERS}`);
  }
  const features: unknown = opts.features;
  if (features !== undefined) {
    if (!Array.isArray(features)) {
      throw new TypeError(`${where}: features must be a list of sprite features, got ${describeValue(features)}`);
    }
    for (const feature of features) {
      const name = isRecord(feature) ? feature['name'] : undefined;
      if (typeof name === 'string' && ART_FEATURE_NAMES.includes(name)) {
        throw new TypeError(`${where}: features holds ${describeValue(name)}, which the art brings itself`);
      }
    }
    try {
      stageArtKind(features as readonly SpriteFeature[]);
    } catch (error) {
      // the kind is built here once, before anything else is: what defineSprite() refuses comes out in its words
      // as a TypeError, as the refusal of a value of the wrong kind does, with its own error as the cause
      throw new TypeError(`${where}: features cannot join the features of the art — ${(error as Error).message}`, {
        cause: error,
      });
    }
  }
  const material: unknown = opts.material;
  if (material !== undefined) {
    if (!isRecord(material)) throw new TypeError(`${where}: material must be an object, got ${describeValue(material)}`);
    for (const key of OWN_MATERIAL_KEYS) {
      if (material[key] !== undefined) {
        throw new TypeError(
          `${where}: material.${key} is the art's own — the art builds its mesh for its layers and draws the frames of its source with it; material takes the parameters of the material alone`,
        );
      }
    }
  }

  const renderer: unknown = opts.renderer;
  if (renderer !== undefined && !(isObject(renderer) && 'backend' in renderer)) {
    throw new TypeError(`${where}: renderer must be the WebGPURenderer the art is drawn with, got ${describeValue(renderer)}`);
  }

  const shape = shapeOf(source);
  if (shape === undefined) throw new TypeError(`${where}: the source must be ${SHAPES}, got ${describeValue(source)}`);
  const loose = isStoreSource(source) || isAtlasSource(source) ? source.layers : undefined;
  if (loose !== undefined) {
    if (opts.only !== undefined || opts.layers !== undefined) {
      throw new TypeError(
        `${where}: a source of loose layers names its layers itself — give each its options in the layers list of the source, and leave out only and layers`,
      );
    }
    checkLayerDefs(where, loose);
  }
  if (isFilesSource(source)) {
    // the list names the layers before a file has loaded, and the mesh is built for them
    const listed = readLayerFiles(where, source.files.map(layerFileName), undefined, undefined, {
      only: opts.only,
      layers: opts.layers,
    }).layers.map((layer) => layer.name);
    if (listed.length > MAX_LAYERS) {
      throw new RangeError(
        `${where}: the files name ${listed.length} layers, and an art holds at most ${MAX_LAYERS} — split the files between two arts`,
      );
    }
    return {options: copyOptions(opts), subject, where, listed};
  }
  return {options: copyOptions(opts), subject, where};
}
