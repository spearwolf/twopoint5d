// The base of the three shapes of texture resource. The modules of the shapes import this one, and so
// does `TextureResource.ts`, which brings the base and its shapes together and hands the base the
// classes of its shapes; everything else imports from `TextureResource.ts`.

import {emitSafe, emitStrict, type EventizedObject, eventize, off, retain, retainClear} from '@spearwolf/eventize';
import type {Signal} from '@spearwolf/signalize';
import {batch, createEffect, createSignal, SignalGroup} from '@spearwolf/signalize';
import type {WebGPURenderer} from 'three/webgpu';
import {ImageLoader, type Texture} from 'three/webgpu';
import {articleOf, describeValue} from '../utils/describeValue.js';
import {throwCollected} from '../utils/throwCollected.js';
import type {AtlasTextureResource} from './AtlasTextureResource.js';
import {FrameBasedAnimations} from './FrameBasedAnimations.js';
import {cmpAnimationsData} from './cmpAnimationsData.js';
import type {ImageTextureResource} from './ImageTextureResource.js';
import {
  changeRefCount,
  imageSource,
  type ImageLease,
  loadFailureFor,
  shapeContext,
  subTypesOutOfReach,
  type TextureImageSource,
  type TextureResourceLoadFailure,
} from './internals.js';
import type {TextureAtlas} from './TextureAtlas.js';
import {TextureCoords} from './TextureCoords.js';
import {TextureFactory, type TextureOptionClasses} from './TextureFactory.js';
import {announceTextureArrival} from './textureArrivals.js';
import type {TileSet, TileSetOptions} from './TileSet.js';
import type {TileSetTextureResource} from './TileSetTextureResource.js';
import type {FrameBasedAnimationsData, FrameBasedAnimationsDataMap} from './types.js';

type FrameBasedAnimationsDataShape = 'frameNameQuery' | 'tileIds' | 'firstTileId';

/**
 * Which of the three forms of animation data this entry carries, or `undefined` for an
 * entry that carries none of them. An entry that is no object — `null`, a number, a string
 * out of the catalog json — carries none of them either.
 *
 * @internal
 */
export const animationDataShape = (data: unknown): FrameBasedAnimationsDataShape | undefined => {
  if (typeof data !== 'object' || data === null) return undefined;
  if ('frameNameQuery' in data) return 'frameNameQuery';
  if ('tileIds' in data) return 'tileIds';
  if ('firstTileId' in data) return 'firstTileId';
  return undefined;
};

export type TextureResourceType = 'image' | 'atlas' | 'tileset';
export type TextureResourceSubType = 'imageCoords' | 'atlas' | 'tileSet' | 'texture' | 'frameBasedAnimations';

/**
 * Constants for the subtypes emitted by `TextureResource` (and accepted by `TextureStore.on(id, type, ...)`).
 *
 * Prefer these over raw string literals when subscribing — the values are
 * declared as a `const`-typed record so they remain assignable to
 * `TextureResourceSubType`.
 */
export const TextureResourceSubtypes = {
  ImageCoords: 'imageCoords',
  Atlas: 'atlas',
  TileSet: 'tileSet',
  Texture: 'texture',
  FrameBasedAnimations: 'frameBasedAnimations',
} as const satisfies Record<string, TextureResourceSubType>;

/**
 * The payload of an `error` event of a {@link TextureResource}, one shape per `source`;
 * {@link TextureResourceEvents} says when each goes out.
 */
export type TextureResourceErrorEvent =
  | {readonly source: 'image'; readonly url: string; readonly error: unknown}
  | {readonly source: 'atlas'; readonly url: string; readonly status?: number; readonly error: unknown}
  | {readonly source: 'texture'; readonly id: string; readonly error: unknown}
  | {readonly source: 'frameBasedAnimations'; readonly id: string; readonly animation: string; readonly error: unknown};

/**
 * Public event-name constants emitted by `TextureResource`.
 *
 * - `imageCoords`, `atlas`, `tileSet`, `texture` and `frameBasedAnimations` carry the values of the
 *   resource and are retained: a late subscriber sees the latest value.
 *   - A value the resource takes back is not announced: rather than carrying `undefined`, its
 *     retained event is cleared, and a subscriber that arrives later waits for the next value.
 *     {@link TextureResource} lists when a value is taken back.
 *   - A subscriber that throws keeps the value from no one: every other subscriber is called and
 *     the retained value is written before the throw goes on.
 * - `error` carries a {@link TextureResourceErrorEvent}, one shape per `source`:
 *   - `{source: 'image', url, error}` — an image that does not load. The failure comes out of the
 *     loader promise and has no status to name.
 *   - `{source: 'atlas', url, status, error}` — an atlas request that answered with a status
 *     instead of a body.
 *   - `{source: 'atlas', url, error}`, with no `status` — a fetch of the atlas json that failed; a
 *     response that is no texture atlas json; a json that names no image and was given no
 *     `overrideImageUrl` to fall back on, or whose `overrideImageUrl` is cleared again. Such a
 *     response was a 200, so there is no status to name.
 *   - `{source: 'texture', id, error}`, with no `url`, since none has failed — a failure behind an
 *     image that loaded successfully:
 *     - the texture cannot be built, or a value derived from it, such as an atlas or a tile set;
 *     - a throw raised while the resource publishes what it loaded — its image, its atlas json and
 *       what is built from them —, or a listener of the `dispose` event of a texture the resource
 *       lets go of — one a new image replaced, or one taken back with its image —, each reported as
 *       an event of its own. The value stays published, and `TextureStore#getAsync()` does not
 *       reject on it;
 *     - a tile set that `TileSet` refuses, whether the image arrives or the `tileSetOptions`
 *       change. The write that changed them does not throw;
 *     - an `atlasJson` that its atlas adapter cannot read, as soon as the image it names is there;
 *     - an `atlasJson` whose `meta` is no object, beside an `overrideImageUrl` as well, or whose
 *       `meta.image` is set but is no string while no `overrideImageUrl` takes its place, once it is
 *       written: it names no image to wait for. The write of neither throws.
 *   - `{source: 'frameBasedAnimations', id, animation, error}` — an animation entry that is skipped.
 *     Every other entry of the same map is registered all the same. An entry is skipped
 *     - whose data is no object or does not fit this kind of resource;
 *     - whose data does not let the animation be built: no `duration` and no `frameRate`, timing
 *       that gives more than one of `duration`, `frameRate` and `durations`, a `frameRate` of 0,
 *       `tileIds` that are no array, a tile id, a `firstTileId` or a `tileCount`
 *       that `FrameBasedAnimations#add()` refuses, a `frameNameQuery` that is neither a string nor
 *       a `RegExp`, or a string that is no valid regular expression — the `SyntaxError` names the
 *       animation;
 *     - whose frames come out empty: a `frameNameQuery` that matches nothing or an empty list of
 *       `tileIds`.
 *   - A listener that throws takes the event from no other listener: eventize reports the throw on
 *     the console, and the resource goes on as it would without it — the other entries of an
 *     animation map are registered, and a `TextureStore#getAsync()` that waits on the resource
 *     hears the failure.
 * - `dispose` fires once at the start of `dispose()`. Every listener hears it, even behind one that
 *   throws.
 */
export const TextureResourceEvents = {
  ImageCoords: TextureResourceSubtypes.ImageCoords,
  Atlas: TextureResourceSubtypes.Atlas,
  TileSet: TextureResourceSubtypes.TileSet,
  Texture: TextureResourceSubtypes.Texture,
  FrameBasedAnimations: TextureResourceSubtypes.FrameBasedAnimations,
  Dispose: 'dispose',
  Error: 'error',
} as const;

const cmpTexClasses = (
  a: readonly TextureOptionClasses[] | undefined,
  b: readonly TextureOptionClasses[] | undefined,
): boolean => {
  if (a === b) {
    return true;
  }
  return `${a?.join() ?? ''}` === `${b?.join() ?? ''}`;
};

// Compares every own enumerable field of both objects, so a field added to TextureCoords
// or TileSetOptions is part of the comparison the day it appears. The two key sets are
// unioned because an optional field that was never assigned is not an own key under
// `useDefineForClassFields: false` — `TextureCoords#parent` is exactly that case.
/** @internal */
export const cmpShallow = <T extends object>(a: T | undefined, b: T | undefined): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if ((a as Record<string, unknown>)[key] !== (b as Record<string, unknown>)[key]) return false;
  }
  return true;
};

const OnDispose = TextureResourceEvents.Dispose;
const OnError = TextureResourceEvents.Error;

// every error event of a resource goes out here, so that its payload is held to the type; at module
// level, because the classes of the three shapes need it as well and reach no # method of the base
/** @internal */
export const reportError = (resource: TextureResource, event: TextureResourceErrorEvent): void => {
  emitSafe(resource, OnError, event);
};

// three dispatches the `dispose` event of the texture in here, and a listener of it that throws is
// no failure of the step that let the texture go: its value is published by then. The throw is
// handed back to be reported, rather than taking the place of an error that step still has to report
const disposeCaught = (texture: Texture | undefined): {error: unknown} | undefined => {
  try {
    texture?.dispose();
    return undefined;
  } catch (error) {
    return {error};
  }
};

// Everything derived from an image runs before the bridges that carry the values out as
// events, which have no priority and sit at 0. The image effect writes the coordinates and
// the texture in one batch, so by the time a subscriber is called for the texture, the
// atlas or the tile set built from the same image is on the resource. Without a priority
// the flush would fall back to the order the effects were queued in — the order of three
// lines inside one callback, which no one reading them would take for a promise.
// The tile set effect is the one the suite can tell apart: it hangs off `#imageCoords`
// alone and is registered after the bridge that carries the coordinates out, so without
// the priority the bridge goes first. The atlas effect also reads `#imageUrlOfCoords`,
// the first write of the batch, which queues it ahead of every bridge on its own — its
// priority is what keeps the promise once those three lines are ever reordered.
/** @internal */
export const DERIVED_FROM_IMAGE_PRIORITY = 100;

type LoadStep = 'image' | 'atlasFetch' | 'atlasImage' | 'tileSet' | 'atlasJson' | 'atlasParse';

const ALL_SUBTYPES: readonly TextureResourceSubType[] = Object.values(TextureResourceSubtypes);

// what a step that ended in a failure keeps from arriving: an image, an atlas json or a
// texture that is not there takes everything with it, while a tile set or an atlas json
// that is refused leaves the texture and the coordinates of the image standing — and so does
// an atlas json that cannot be read at all, beside the image an override supplies
const SUBTYPES_HELD_BACK_BY_STEP: Record<LoadStep, readonly TextureResourceSubType[]> = {
  image: ALL_SUBTYPES,
  atlasFetch: ALL_SUBTYPES,
  atlasImage: ALL_SUBTYPES,
  tileSet: ['tileSet', 'atlas', 'frameBasedAnimations'],
  atlasJson: ['atlas', 'frameBasedAnimations'],
  atlasParse: ['atlas', 'frameBasedAnimations'],
};

// what each type of resource builds at all: activate() registers the image effect alone for an
// image, the tile set effects set `tileSet` and `atlas` and register the animations, and the atlas
// effects set `atlas` and register the animations, but never a `tileSet`
const SUBTYPES_BUILT_BY_TYPE: Record<TextureResourceType, readonly TextureResourceSubType[]> = {
  image: ['imageCoords', 'texture'],
  tileset: ['imageCoords', 'texture', 'tileSet', 'atlas', 'frameBasedAnimations'],
  atlas: ['imageCoords', 'texture', 'atlas', 'frameBasedAnimations'],
};

// An animation entry that carries the data of another kind of resource is skipped — a tile
// range on an atlas, a frame name query on a tile set, or an entry that names no frames at
// all — and this is the error it is skipped with.
/** @internal */
export const wrongAnimationDataError = (resource: TextureResource, animation: string, shape: string | undefined): TypeError =>
  new TypeError(
    `TextureResource: animation ${describeValue(animation)} of resource ${describeValue(resource.id)} carries ${shape ?? 'no known'} data, ` +
      `which a ${describeValue(resource.type)} resource cannot use`,
  );

// Only the shape of resource a property belongs to carries the signal behind it. TypeScript refuses
// the write, since no type of another shape names the property; JavaScript would quietly create an
// own property the resource never reads, and reading it back would answer the value written, leaving
// the caller with no sign that the value never arrived. The accessors of `refuseInputsOfOtherShapes()`
// throw this instead.
const wrongShapeError = (resource: TextureResource, property: string): TypeError => {
  return new TypeError(
    `TextureResource ${describeValue(resource.id)} is ${articleOf(resource.type)} ${describeValue(resource.type)} resource and has no ${describeValue(property)}`,
  );
};

// What the class of a shape reaches of the base: the signals of the base its inputs and effects
// read and write, and the parts of the load bookkeeping a shape takes part in. The base builds it
// once in its constructor and keeps it under the key `shapeContext` of `internals.ts`, which is not
// in `public-api.ts`, so that nobody outside `src/texture/` can name it.
interface ShapeContext {
  readonly imageUrl: Signal<string | undefined>;
  readonly imageCoords: Signal<TextureCoords | undefined>;
  readonly imageUrlOfCoords: Signal<string | undefined>;
  readonly atlas: Signal<TextureAtlas | undefined>;
  readonly tileSet: Signal<TileSet | undefined>;
  readonly frameBasedAnimations: Signal<FrameBasedAnimations | undefined>;
  readonly adapterAnimations: Signal<FrameBasedAnimations | undefined>;
  readonly frameBasedAnimationsData: Signal<FrameBasedAnimationsDataMap | undefined>;
  isDisposed(): boolean;
  clearFailure(step: LoadStep): void;
  fail(step: LoadStep, failure: TextureResourceLoadFailure): void;
  registerAnimationsEffect<S extends TileSet | TextureAtlas>(
    source: Signal<S | undefined>,
    addEntry: (animations: FrameBasedAnimations, name: string, data: FrameBasedAnimationsData, source: S) => void,
    baseAnimations?: Signal<FrameBasedAnimations | undefined>,
  ): void;
}

// The classes of the three shapes, for the factories below. Each extends the base, so this module
// cannot import them back: entered here, the import would run a shape module first, whose
// `extends` meets a base that is not defined yet. `TextureResource.ts`, the module the rest of the
// library imports all four from, hands them over with `setShapeClasses()` as it loads.
interface ShapeClasses {
  readonly image: new (id: string) => ImageTextureResource;
  readonly tileset: new (id: string) => TileSetTextureResource;
  readonly atlas: new (id: string) => AtlasTextureResource;
}

let shapeClasses: ShapeClasses;

/** @internal */
export const setShapeClasses = (classes: ShapeClasses): void => {
  shapeClasses = classes;
};

export interface TextureResource extends EventizedObject {}

/**
 * A single entry of a `TextureStore`: an image, a tile set or a texture atlas, turned into a
 * `Texture` and whatever else its shape brings with it. The base of the three classes of resource,
 * one per shape:
 *
 * - {@link ImageTextureResource} — an image;
 * - {@link TileSetTextureResource} — an image cut into tiles;
 * - {@link AtlasTextureResource} — a texture atlas json and the image it names.
 *
 * Each class carries the inputs of its shape alone; {@link AnyTextureResource} is their union, and
 * `type` narrows it to the class. Build one with its constructor, or with
 * {@link TextureResource.fromImage}, {@link TextureResource.fromTileSet} or
 * {@link TextureResource.fromAtlas}, which write its first values as well.
 *
 * `TextureResource` is the base of these three alone and is not meant to be extended outside the
 * library: the effects of a shape hang on a member the published types leave out. To add to a
 * shape, extend the class of that shape.
 *
 * **Inputs** of every shape — write these to say how the texture is built:
 *
 * - `textureClasses` — the texture classes the texture is built with;
 * - `textureFactory` — the factory that builds it; a `TextureStore` writes its shared one;
 * - `renderer` — the renderer a resource on its own builds a factory for.
 *
 * The inputs that say what the resource is made of belong to the class of its shape: `imageUrl`,
 * `tileSetOptions`, `atlasUrl`, `atlasJson`, `overrideImageUrl`, `atlasAdapter`, `playback` and
 * `frameBasedAnimationsData`.
 *
 * **Outputs** — read-only, produced by the effects {@link TextureResource.activate} registers. Each
 * of them is also an event of the same name, retained, so a subscriber that arrives late still sees
 * the current value:
 *
 * - `imageCoords` — the coordinates of the whole image;
 * - `texture` — the texture built from the image;
 * - `tileSet` — the tile set of a tile set resource;
 * - `atlas` — the atlas of an atlas resource, and the atlas of the tile set of a tile set resource;
 * - `frameBasedAnimations` — the animations of a tile set or an atlas resource.
 *
 * A shape that never builds an output narrows its getter to `undefined`.
 *
 * **What is taken back, and when.** The getter answers `undefined`, and rather than announcing
 * `undefined` the retained event is cleared, so a subscriber that arrives later waits for the next
 * value.
 *
 * - An image or a tile set resource whose `imageUrl` is cleared takes its `imageCoords` and its
 *   `texture` back, together with everything built from them — the `tileSet`, its `atlas` and the
 *   `frameBasedAnimations` — and releases the texture it built, since a subscriber only borrows it.
 * - An image that is still loading when the url is cleared builds nothing.
 * - An image that fails to load, or whose `imageCoords` or `texture` cannot be built, takes back
 *   what the image before it built — the `imageCoords`, the `texture`, released, and everything
 *   built from them — and goes out as an `error` event. A failure of the image those values were
 *   built from, in a run for other texture classes or another factory, leaves them standing.
 * - An atlas resource whose json names no image — a `meta` that is no object or a `meta.image` that
 *   is no string names none —, with no `overrideImageUrl` to fall back on — never set, or cleared
 *   again —, has no `imageUrl` either and does the same; a json it fetched is taken back with it.
 *   A `meta` that is no object is reported as an `error` with `source: 'texture'`, and so is a
 *   `meta.image` that is set but is no string; a json without `meta.image` is not.
 * - An atlas resource whose `atlasUrl` is cleared takes the json fetched from it back, and with it
 *   the `imageUrl`, the `imageCoords`, the `texture` — released —, the `atlas` and the
 *   `frameBasedAnimations`, as a cleared `imageUrl` does on an image or a tile set resource; an
 *   `atlasJson` written from outside has no url and stays.
 * - An atlas resource whose new `atlasUrl` cannot be fetched, or answers no atlas json, takes back
 *   what the json of another url built, as a cleared `atlasUrl` does, before the `error` event goes
 *   out. A failure of the url the values came from leaves them standing, and so does an `atlasJson`
 *   written from outside.
 * - A tile set resource takes its `tileSet`, `atlas` and `frameBasedAnimations` back while its
 *   `tileSetOptions` are cleared or refused by `TileSet`. The texture stays.
 * - An atlas resource takes its `atlas` and `frameBasedAnimations` back while its `atlasJson` is
 *   cleared, or cannot be read once the image it names is there. The texture stays.
 * - A tile set resource takes its `frameBasedAnimations` back while its `frameBasedAnimationsData`
 *   is cleared, and an atlas resource while that data is cleared and its atlas adapter read no
 *   animations out of the json.
 *
 * A `dispose` listener of a texture released this way may write new values or dispose the resource. A
 * failure these leave behind is neither recorded nor sent as an `error` event. A new `atlasUrl` does
 * not leave the failure of an `atlasJson` written from outside behind: that json stays until the one of
 * the url is there, so its `error` goes out.
 *
 * **Without a texture factory:**
 *
 * - the resource loads its image all the same and publishes its `imageCoords` and what is built
 *   from them — the `atlas`, the `tileSet` and the `frameBasedAnimations`; only the `texture` waits
 *   for a factory;
 * - a factory that is cleared leaves the texture it built standing for as long as the image stays
 *   the same;
 * - a texture built from another image than the one loaded now is taken back and released.
 */
export abstract class TextureResource {
  static fromImage(id: string, imageUrl: string, textureClasses?: readonly TextureOptionClasses[]): ImageTextureResource {
    const resource = new shapeClasses.image(id);

    batch(() => {
      resource.imageUrl = imageUrl;
      resource.textureClasses = textureClasses;
    });

    return resource;
  }

  static fromTileSet(
    id: string,
    imageUrl: string | undefined,
    tileSetOptions: TileSetOptions,
    textureClasses?: readonly TextureOptionClasses[],
    frameBasedAnimations?: FrameBasedAnimationsDataMap,
  ): TileSetTextureResource {
    const resource = new shapeClasses.tileset(id);

    batch(() => {
      resource.imageUrl = imageUrl;
      resource.tileSetOptions = tileSetOptions;
      resource.textureClasses = textureClasses;
      resource.frameBasedAnimationsData = frameBasedAnimations;
    });

    return resource;
  }

  static fromAtlas(
    id: string,
    atlasUrl: string,
    overrideImageUrl?: string,
    textureClasses?: readonly TextureOptionClasses[],
    frameBasedAnimations?: FrameBasedAnimationsDataMap,
  ): AtlasTextureResource {
    const resource = new shapeClasses.atlas(id);

    batch(() => {
      resource.atlasUrl = atlasUrl;
      resource.overrideImageUrl = overrideImageUrl;
      resource.textureClasses = textureClasses;
      resource.frameBasedAnimationsData = frameBasedAnimations;
    });

    return resource;
  }

  // outputs sit on every resource, like the texture: a shape that builds no atlas or no tile
  // set leaves them `undefined`
  #atlas = createSignal<TextureAtlas | undefined>(undefined, {attach: this});
  #tileSet = createSignal<TileSet | undefined>(undefined, {attach: this});

  #frameBasedAnimations = createSignal<FrameBasedAnimations | undefined>(undefined, {attach: this});
  // the animations the atlas adapter read out of the json, published beside the atlas; the catalog
  // entries of the resource are added to a copy of them
  #adapterAnimations = createSignal<FrameBasedAnimations | undefined>(undefined, {attach: this});
  // compared by content: the same catalog parsed again writes new objects of the same data, and
  // keeps the animations built from it
  #frameBasedAnimationsData = createSignal<FrameBasedAnimationsDataMap | undefined>(undefined, {
    compare: cmpAnimationsData,
    attach: this,
  });

  #textureClasses = createSignal<readonly TextureOptionClasses[] | undefined>(undefined, {
    compare: cmpTexClasses,
    attach: this,
  });
  // an input of an image and a tile set resource, derived from the json of an atlas resource
  #imageUrl = createSignal<string | undefined>(undefined, {attach: this});
  #imageCoords = createSignal<TextureCoords | undefined>(undefined, {compare: cmpShallow, attach: this});

  // the image url the published `imageCoords` and `texture` were built from, written in the
  // same batch as both of them. The atlas effect holds it against the image its json names,
  // so an atlas and the texture beside it never describe two different files. A signal and
  // not a plain field, because it is what tells that effect to try again: two images of the
  // same size leave `imageCoords` unchanged, and a run the guard skipped would never be
  // taken up again
  #imageUrlOfCoords = createSignal<string | undefined>(undefined, {attach: this});

  #textureFactory = createSignal<TextureFactory | undefined>(undefined, {attach: this});
  #texture = createSignal<Texture | undefined>(undefined, {attach: this});
  #renderer = createSignal<WebGPURenderer | undefined>(undefined, {attach: this});

  /** @internal */
  readonly [shapeContext]: ShapeContext;

  /** The id a `TextureStore` carries this resource under; it still answers after {@link TextureResource.dispose}. */
  readonly id: string;
  /** The shape of this resource; it still answers after {@link TextureResource.dispose}. */
  readonly type: TextureResourceType;

  #refCount = 0;

  /**
   * How many `TextureStore#on()` subscriptions hold this resource, a pending
   * `TextureStore#getAsync()` among them, and every lease of `TextureStore#acquireAsync()` that is
   * not released yet. `TextureStore#clearUnused()` and `TextureStore#parse()` with
   * `{evictMissing: true}` dispose a resource only while this is 0.
   *
   * Read-only: the store that holds the resource keeps the count.
   *
   * Goes on counting once {@link TextureResource.dispose} has run, until the last subscription that
   * holds the resource lets go.
   */
  get refCount(): number {
    return this.#refCount;
  }

  /** @internal */
  [changeRefCount](delta: 1 | -1): void {
    this.#refCount += delta;
  }

  // Every getter of a resource answers `undefined` once dispose() has run, `refCount` aside:
  // that one goes on counting the subscriptions that still hold the resource. A setter needs
  // no guard against a write that arrives too late: once dispose() has returned,
  // SignalGroup.delete(this) has taken the change bridges and the effects down, so nothing
  // reads what such a write would still put into a signal. The setters of the inputs of one
  // shape check the flag all the same, and so do the accessors that refuse the inputs of
  // another shape — those throw, and a disposed resource has to stay silent.

  /**
   * The url of the image the texture is built from: an input of an image and a tile set resource,
   * and on an atlas resource the image its json names — the `overrideImageUrl` while one is set;
   * `undefined` while neither names one.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run.
   */
  get imageUrl(): string | undefined {
    return this.#disposed ? undefined : this.#imageUrl.value;
  }

  /**
   * The coordinates of the whole image, or `undefined` while no image is loaded.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run.
   */
  get imageCoords(): TextureCoords | undefined {
    return this.#disposed ? undefined : this.#imageCoords.value;
  }

  /**
   * The atlas of an atlas resource, or of the tile set of a tile set resource; `undefined` while
   * there is none.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run.
   */
  get atlas(): TextureAtlas | undefined {
    return this.#disposed ? undefined : this.#atlas.value;
  }

  /**
   * The tile set of a tile set resource, or `undefined` while there is none.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run.
   */
  get tileSet(): TileSet | undefined {
    return this.#disposed ? undefined : this.#tileSet.value;
  }

  /**
   * The animations of a tile set or an atlas resource, or `undefined` while there are none.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run.
   */
  get frameBasedAnimations(): FrameBasedAnimations | undefined {
    return this.#disposed ? undefined : this.#frameBasedAnimations.value;
  }

  /**
   * The texture classes the texture is built with; an empty list is stored as `undefined`.
   *
   * The setter stores a frozen copy of what is written: a change to the array handed in does not
   * reach the resource, and writing it again after a change builds the texture with the new
   * classes. The getter answers that copy; to change the classes, write a new array.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get textureClasses(): readonly TextureOptionClasses[] | undefined {
    return this.#disposed ? undefined : this.#textureClasses.value;
  }

  set textureClasses(value: readonly TextureOptionClasses[] | undefined) {
    this.#textureClasses.set(Array.isArray(value) && value.length > 0 ? Object.freeze([...value]) : undefined);
  }

  /**
   * The factory that builds the texture; a `TextureStore` writes its shared one.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get textureFactory(): TextureFactory | undefined {
    return this.#disposed ? undefined : this.#textureFactory.value;
  }

  set textureFactory(value: TextureFactory | undefined) {
    this.#textureFactory.set(value);
  }

  /**
   * The texture this resource built from its image, or `undefined` while there is none.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run.
   */
  get texture(): Texture | undefined {
    return this.#disposed ? undefined : this.#texture.value;
  }

  /**
   * How this resource fetches its image. The store it belongs to injects its shared,
   * de-duplicating cache here; a resource on its own falls back to a plain `ImageLoader`.
   *
   * Every run of the image effect takes one lease and gives it back in its cleanup, which
   * is what lets the store drop a cached image once no resource wants it any more.
   *
   * @internal
   */
  [imageSource]?: TextureImageSource;

  /**
   * The renderer a resource on its own builds its textures with. While no `textureFactory` was
   * written from outside — a `TextureStore` writes its shared one — the resource builds a
   * `TextureFactory` for it that starts from no texture class, as the factory of a store does,
   * and a new one whenever another renderer is written; the texture follows the new factory.
   * Clearing it takes the factory built for it back — a factory written from outside stays —, so
   * the resource no longer holds the renderer; the texture stays for as long as the image stays the
   * same, as with a cleared `textureFactory`, and a new texture waits for a factory.
   *
   * Answers `undefined` once {@link TextureResource.dispose} has run; a write afterwards does nothing.
   */
  get renderer(): WebGPURenderer | undefined {
    return this.#disposed ? undefined : this.#renderer.value;
  }

  set renderer(value: WebGPURenderer | undefined) {
    this.#renderer.set(value);
  }

  // the texture that is currently published on the signal, and therefore the one this
  // resource owns: every texture that reaches the signal was built here, and is released
  // here once its successor has taken its place
  #ownTexture?: Texture;
  // the image url `#ownTexture` was built from: a run without a factory takes back a texture of
  // another image than the one it loaded
  #ownTextureUrl?: string;

  // the failure each step last ended with, until that step runs again: a resource does not
  // try again by itself, and a getAsync() that comes after the failure has to see it all the
  // same. Only a step that ends without its result lands here — a subscriber that throws while
  // a result is published is no failure of the step: the result is there
  #loadFailures = new Map<LoadStep, TextureResourceLoadFailure>();

  #activated = false;
  #disposed = false;

  /**
   * A resource of the given `type`, the shape the class that calls it stands for: an
   * {@link ImageTextureResource}, a {@link TileSetTextureResource} or an
   * {@link AtlasTextureResource}.
   *
   * @throws {TypeError} when it is called for the base itself, which only JavaScript can do
   */
  protected constructor(id: string, type: TextureResourceType) {
    if (new.target === TextureResource) {
      // the fields above have created their signals by now; they go with the instance that is refused
      SignalGroup.delete(this);
      throw new TypeError(
        'new TextureResource(): TextureResource is the base of the three shapes of resource — build an ImageTextureResource, ' +
          'a TileSetTextureResource or an AtlasTextureResource, or call TextureResource.fromImage(), fromTileSet() or fromAtlas()',
      );
    }

    eventize(this);

    this.id = id;
    this.type = type;

    this[shapeContext] = {
      imageUrl: this.#imageUrl,
      imageCoords: this.#imageCoords,
      imageUrlOfCoords: this.#imageUrlOfCoords,
      atlas: this.#atlas,
      tileSet: this.#tileSet,
      frameBasedAnimations: this.#frameBasedAnimations,
      adapterAnimations: this.#adapterAnimations,
      frameBasedAnimationsData: this.#frameBasedAnimationsData,
      isDisposed: () => this.#disposed,
      clearFailure: (step) => {
        this.#loadFailures.delete(step);
      },
      fail: (step, failure) => this.#fail(step, failure),
      registerAnimationsEffect: (source, addEntry, baseAnimations) =>
        this.#registerAnimationsEffect(source, addEntry, baseAnimations),
    };

    retain(this, ['imageCoords', 'atlas', 'tileSet', 'texture', 'frameBasedAnimations']);
  }

  /**
   * Release this resource.
   *
   * Disposes the texture of this resource — it was built here, so it is released here.
   * The atlas, the tile set and the texture factory are left alone.
   *
   * Afterwards every getter of this resource answers `undefined`, while
   * {@link TextureResource.id} and {@link TextureResource.type} still say which resource
   * this was and {@link TextureResource.refCount} how many subscriptions still hold it. A
   * write to any setter, an {@link TextureResource.activate} and a second `dispose()` do
   * nothing — a setter that would throw on the shape of this resource stays silent as well.
   *
   * A listener of the `dispose` event of this resource or of its texture that throws does not
   * hold up the teardown: the resource is torn down whole, and the throw goes on to the caller
   * afterwards — both together as an `AggregateError`, the one of the resource first. A second
   * `dispose()` does nothing and throws nothing.
   *
   * A resource of a `TextureStore` that is disposed directly leaves its store: the next `parse()`
   * that names its id builds a new one, `TextureStore#on()` follows that one, and a
   * `TextureStore#getAsync()` that waits on this one rejects.
   */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;

    // a listener that throws does not hold up the teardown: its error waits until the resource
    // is down, so a caller that catches it holds a disposed resource, not half of one
    const errors: unknown[] = [];

    try {
      // every listener hears it, even behind one that throws
      emitStrict(this, OnDispose);
    } catch (error) {
      errors.push(error);
    }

    // the dispose event above is how subscribers learn this resource is gone; muting
    // keeps the clean-up below from following it with a texture update that would hand
    // a subscriber an undefined where the event type promises a Texture
    this.#texture.muted = true;
    this.#texture.set(undefined);

    // released only after the signal has given it up, so no reader can ever reach a
    // texture that is already freed. three dispatches the dispose event of the texture in
    // here, and a listener of that event may throw as well
    try {
      this.#ownTexture?.dispose();
    } catch (error) {
      errors.push(error);
    }
    this.#ownTexture = undefined;
    this.#ownTextureUrl = undefined;

    this.#loadFailures.clear();

    SignalGroup.delete(this);
    off(this);

    throwCollected(
      errors,
      `TextureResource#dispose(): listeners of the dispose events of resource ${describeValue(this.id)} and of its texture threw`,
    );
  }

  // the record goes in before the event goes out: a listener of the error event reads it
  #fail(step: LoadStep, failure: TextureResourceLoadFailure): void {
    this.#loadFailures.set(step, failure);
    reportError(this, failure);
  }

  /** @internal */
  [loadFailureFor](subTypes: readonly TextureResourceSubType[]): TextureResourceLoadFailure | undefined {
    if (this.#disposed) return undefined;
    for (const [step, failure] of this.#loadFailures) {
      if (SUBTYPES_HELD_BACK_BY_STEP[step].some((subType) => subTypes.includes(subType))) return failure;
    }
    return undefined;
  }

  /**
   * The subtypes of `subTypes` this resource never builds: by its type, and with `'now'` also
   * `frameBasedAnimations` while the data it carries now builds none — a tile set without
   * `frameBasedAnimationsData`, and an atlas without it once its atlas stands and its atlas adapter
   * read no animations out of the json; before the atlas is there, it is open whether the adapter
   * reads any. Answers `[]` once the resource is disposed.
   *
   * @internal
   */
  [subTypesOutOfReach](subTypes: readonly TextureResourceSubType[], scope: 'type' | 'now'): TextureResourceSubType[] {
    if (this.#disposed) return [];
    const built = SUBTYPES_BUILT_BY_TYPE[this.type];
    const outOfReach = subTypes.filter((subType) => !built.includes(subType));
    if (scope === 'now' && subTypes.includes('frameBasedAnimations') && built.includes('frameBasedAnimations')) {
      const noData = this.#frameBasedAnimationsData.value == null;
      const noAnimations =
        this.type === 'tileset'
          ? noData
          : noData && this.#atlas.value !== undefined && this.#adapterAnimations.value === undefined;
      if (noAnimations) outOfReach.push('frameBasedAnimations');
    }
    return outOfReach;
  }

  /**
   * Register the effects that turn the data of this resource into an atlas, a tile set
   * and a texture, and return `this`. Calling it more than once registers them once.
   *
   * Which effects are registered follows the class of the resource, whatever values it holds at
   * the call: a `tileSetOptions` or an `atlasUrl` that is empty now and set later still reaches
   * them. What the resource holds at the call is taken up as if it were written right after it:
   * an `atlasJson` written before builds its atlas once the image it names is there, and the
   * `atlasUrl` is fetched unless an `atlasJson` was written after it.
   *
   * It fetches nothing by itself: the effects do that, once the resource has what they
   * read. `TextureStore#loadAsync()` fetches a catalog and builds its resources without starting
   * them: the store calls this the first time an `on()`, a `getAsync()` or an `acquireAsync()` asks
   * for a value of a resource, and a resource out of `whenResource()` or `onResource()` stays
   * inactive until then, or until this is called.
   *
   * On a disposed resource this does nothing — no effect and no signal is created — and
   * returns `this`.
   */
  activate(): this {
    if (this.#disposed || this.#activated) return this;
    this.#activated = true;

    // A value that is taken back is not announced: a subscriber would get an `undefined`
    // where the event promises a value. The retained event is cleared instead, so a
    // subscriber that arrives later waits for the next value rather than being handed
    // the one that was taken back.
    const publish = <T>(signal: Signal<T | undefined>, event: TextureResourceSubType) => {
      signal.onChange((value) => {
        if (value === undefined) {
          retainClear(this, event);
        } else {
          // every subscriber hears the value and the retained event takes it, even behind
          // one that throws; the throw goes on to the writer afterwards
          emitStrict(this, event, value);
        }
      });
    };

    // these bridges end with the signals they read: the signals are attached to this
    // resource, and SignalGroup.delete(this) in dispose() destroys them
    publish(this.#imageCoords, 'imageCoords');
    publish(this.#atlas, 'atlas');
    publish(this.#tileSet, 'tileSet');
    publish(this.#frameBasedAnimations, 'frameBasedAnimations');
    publish(this.#texture, 'texture');

    this.#registerImageEffect();

    // the class decides which effects run, not the values the resource holds at this call: the
    // inputs of its shape are there from the constructor on, and a value that arrives later
    // reaches the effects that read it
    this.registerShapeEffects();

    // Standalone fallback: a resource on its own — its renderer written directly, with no
    // `TextureStore` around — builds a factory that starts from no texture class, as the factory
    // of a store does. A new renderer brings a new factory, which asks that renderer for its
    // anisotropy maximum at every texture it builds; a factory written from outside, the shared
    // one of a store among them, stays. Clearing the renderer takes the factory built for it back —
    // a factory written from outside stays —, so the resource no longer holds the renderer; the
    // texture stays for as long as the image stays the same, as with a cleared `textureFactory`,
    // and a new texture waits for a factory.

    // the factory this fallback built and the renderer it built it for
    let fallback: {renderer: WebGPURenderer; factory: TextureFactory} | undefined;
    createEffect(
      () => {
        const renderer = this.#renderer.get();
        if (!renderer) {
          // the factory holds the renderer, and every later texture would still be built for the old one
          if (fallback !== undefined && this.#textureFactory.value === fallback.factory) this.textureFactory = undefined;
          fallback = undefined;
          return;
        }
        if (renderer === fallback?.renderer) return;
        const factory = this.#textureFactory.value;
        if (factory && factory !== fallback?.factory) return;
        fallback = {renderer, factory: new TextureFactory(renderer, [])};
        this.textureFactory = fallback.factory;
      },
      {attach: this},
    );

    return this;
  }

  /**
   * Register the effects of the shape of this resource. {@link TextureResource.activate} calls it
   * once, after the image effect and before the fallback of the texture factory.
   *
   * @internal
   */
  protected abstract registerShapeEffects(): void;

  #registerImageEffect(): void {
    // The image a resource on its own fetched last, handed out again to a run that asks for the same
    // url: a run without a factory loads the image, and the run the arriving factory starts asks for
    // it once more. A load that failed is dropped, so the next run tries again, and so is the image
    // once the url is cleared: nothing is built from it any more. A resource of a store fetches
    // through the image cache of the store instead, which shares one image for the same reason
    let standalone: {url: string; image: Promise<HTMLImageElement>} | undefined;
    const loadStandalone = (url: string): Promise<HTMLImageElement> => {
      if (standalone?.url === url) return standalone.image;
      const entry = {url, image: new ImageLoader().loadAsync(url)};
      entry.image.catch(() => {
        if (standalone === entry) standalone = undefined;
      });
      standalone = entry;
      return entry.image;
    };

    // auto-tracking effect (no static deps) so it autoruns at registration
    // — activate() is typically called AFTER `textureFactory` and `imageUrl` are
    // already set on the resource (by the store's parse-time injection), and
    // a static-dep effect would otherwise never fire because no dep changes
    // post-registration.
    createEffect(
      () => {
        // a new run is a new attempt at the image step
        this.#loadFailures.delete('image');
        const factory = this.#textureFactory.get();
        const url = this.#imageUrl.get();
        const classes = this.#textureClasses.get();
        // no url, no image: what was built from the last one is taken back. Without a factory the
        // image is loaded all the same and everything but the texture is published — the
        // coordinates, and what the other effects build from them; the texture of the last factory
        // stays for as long as it was built from this very image
        if (!url) {
          standalone = undefined;
          this.#takeBackImage();
          return;
        }

        // aborted by the cleanup of this run: by the next one, or by dispose()
        const run = new AbortController();

        // one lease per run, given back by the cleanup of exactly this run: a source that is
        // swapped in between cannot make this run give back what it never took
        const lease: ImageLease | undefined = this[imageSource]?.acquire(url);

        // No closing .catch(): neither handler throws. The `error` events go out with emitSafe(),
        // and the release of a texture this run replaces catches a dispose listener of it that
        // throws and reports it. The take-back of a failed image calls no subscriber — the bridges
        // clear the retained events of the values it takes back — and its release of the texture
        // catches a dispose listener that throws
        (lease?.image ?? loadStandalone(url)).then(
          (image) => {
            if (run.signal.aborted) return;
            if (factory) this.#publishImageWithTexture(url, image, factory, classes, run.signal);
            else this.#publishImageWithoutTexture(url, image, run.signal);
          },
          (error) => {
            // the second parameter of .then() sees exactly the rejection of the image load
            // this promise wraps — the one case an `{source: 'image', url}` describes
            if (run.signal.aborted) return;
            this.#failImage(url, {source: 'image', url, error}, run.signal);
          },
        );

        return () => {
          // a texture that reached the signal outlives this run and is released by the run
          // that replaces it, or by dispose() — freeing it here would leave the signal
          // pointing at a texture that is already gone
          run.abort();
          lease?.release();
        };
      },
      {attach: this},
    );
  }

  // What a run with a factory publishes of the image it loaded: the coordinates, the texture it
  // builds of the image with the texture classes of the run, and with them whatever the other
  // effects build out of them — in one batch. The texture this one takes the place of is released
  // after the batch. A failure to build either value is a failure of the image step
  #publishImageWithTexture(
    url: string,
    image: HTMLImageElement,
    factory: TextureFactory,
    classes: readonly TextureOptionClasses[] | undefined,
    run: AbortSignal,
  ): void {
    // the coordinates first, so a throw there leaves no texture behind that nobody
    // releases. There is no failed url to name here, so the resource is reported
    let coords: TextureCoords;
    let texture: Texture;
    try {
      coords = new TextureCoords(0, 0, image.width, image.height);
      texture = factory.create(image, ...(classes ?? []));
    } catch (error) {
      this.#failImage(url, {source: 'texture', id: this.id, error}, run);
      return;
    }
    texture.name = this.id;
    // The resource owns the texture before it publishes it: a subscriber that throws
    // inside the batch, or one that disposes this resource, cannot skip the handover —
    // dispose() releases whatever is owned at that moment. The predecessor stays alive
    // while it is still the published value and is released only after the batch, once
    // the successor is on the signal and no reader can reach it
    const previous = this.#ownTexture;
    this.#ownTexture = texture;
    this.#ownTextureUrl = url;
    let publishError: {error: unknown} | undefined;
    try {
      // one batch: the three values reach their effects together, and the higher
      // priority of everything derived from the image — the atlas among it — puts
      // those runs ahead of the bridge that carries the texture out
      batch(() => {
        this.#imageUrlOfCoords.set(url);
        this.#imageCoords.set(coords);
        this.#texture.set(texture);
      });
    } catch (error) {
      // a subscriber that throws inside the batch lands here: signalize propagates
      // inline, isolates the throw and rethrows it to the writer once delivery ends,
      // several at once as an AggregateError, and the writer is the batch() itself.
      // Every value is published by then and every subscriber has heard it, so the step
      // has its result: the throw is reported without a record that would hold a value
      // back, and whether this run was cut short in the meantime changes nothing
      publishError = {error};
    }
    // a director that draws on demand draws the texture that has arrived
    announceTextureArrival();
    const releaseError = disposeCaught(previous);
    // in the order the two arose, each an event of its own
    if (publishError) {
      reportError(this, {source: 'texture', id: this.id, error: publishError.error});
    }
    if (releaseError) {
      reportError(this, {source: 'texture', id: this.id, error: releaseError.error});
    }
  }

  // What a run without a factory publishes of the image it loaded: the coordinates, and with them
  // whatever the other effects build out of them. A texture built from another image describes
  // something that is no longer there and is taken back, in the same batch and released after it,
  // as #takeBackImage() does; one built from this very image stays — a factory that is cleared, or
  // texture classes that change without one, take nothing away
  #publishImageWithoutTexture(url: string, image: HTMLImageElement, run: AbortSignal): void {
    let coords: TextureCoords;
    try {
      coords = new TextureCoords(0, 0, image.width, image.height);
    } catch (error) {
      this.#failImage(url, {source: 'texture', id: this.id, error}, run);
      return;
    }
    const stale = this.#ownTextureUrl === url ? undefined : this.#ownTexture;
    if (stale) {
      this.#ownTexture = undefined;
      this.#ownTextureUrl = undefined;
    }
    let publishError: {error: unknown} | undefined;
    try {
      batch(() => {
        this.#imageUrlOfCoords.set(url);
        this.#imageCoords.set(coords);
        if (stale) this.#texture.set(undefined);
      });
    } catch (error) {
      // a subscriber that throws inside the batch: every value is published by then, as in the run
      // with a factory, so the throw is reported without a record that would hold a value back
      publishError = {error};
    }
    const releaseError = disposeCaught(stale);
    if (publishError) {
      reportError(this, {source: 'texture', id: this.id, error: publishError.error});
    }
    if (releaseError) {
      reportError(this, {source: 'texture', id: this.id, error: releaseError.error});
    }
  }

  // A cleared image takes back what was built from it: the coordinates and the texture here, and
  // with the coordinates the tile set, its atlas and the animations, in the effects that hang off
  // them. The texture was built here and is released here, once the signal has given it up, so no
  // reader reaches a texture that is already freed. Nothing is announced: the bridges clear the
  // retained events instead of handing a subscriber `undefined`
  #takeBackImage(): void {
    const previous = this.#ownTexture;
    this.#ownTexture = undefined;
    this.#ownTextureUrl = undefined;
    try {
      batch(() => {
        this.#imageUrlOfCoords.set(undefined);
        this.#imageCoords.set(undefined);
        this.#texture.set(undefined);
      });
    } finally {
      const releaseError = disposeCaught(previous);
      if (releaseError) reportError(this, {source: 'texture', id: this.id, error: releaseError.error});
    }
  }

  // A failed image step takes back what was built from another image than the one it failed for —
  // the coordinates, the texture, released, and with the coordinates the tile set, its atlas and the
  // animations —, so nothing on the resource describes a file `imageUrl` no longer names. A failure of
  // the image they were built from, in a run for other texture classes or another factory, leaves them
  // standing. Taken back before the event goes out: an error listener reads the resource as it stays.
  // The release calls the dispose listeners of the texture, and one that starts the next run or
  // disposes the resource leaves this failure behind: it is neither recorded nor reported
  #failImage(url: string, failure: TextureResourceLoadFailure, run: AbortSignal): void {
    if (url !== this.#imageUrlOfCoords.value) this.#takeBackImage();
    if (run.aborted) return;
    this.#fail('image', failure);
  }

  // The animations of the current data, built out of the current tile set or atlas. `addEntry`
  // registers one entry or throws for it: an entry it throws for is skipped and reported, and every
  // other entry of the map is registered all the same. The entries go into a copy of the animations
  // the atlas adapter read out of the json, where there are some
  #registerAnimationsEffect<S extends TileSet | TextureAtlas>(
    source: Signal<S | undefined>,
    addEntry: (animations: FrameBasedAnimations, name: string, data: FrameBasedAnimationsData, source: S) => void,
    baseAnimations?: Signal<FrameBasedAnimations | undefined>,
  ): void {
    createEffect(
      () => {
        const from = source.value;
        const animationsData = this.#frameBasedAnimationsData.value;
        const base = baseAnimations?.value;
        // animations come only out of the current source and the current data or the animations
        // of the adapter; without either of them they are taken back, which clears the retained event
        if (!from || (!animationsData && !base)) {
          this.#frameBasedAnimations.set(undefined);
          return;
        }
        // published as one finished object: a subscriber that reads it in the change
        // callback would otherwise see an animation set that is still filling up. A copy of the
        // animations of the adapter, so that a change of the data never adds to them twice
        const animations = base ? base.clone() : new FrameBasedAnimations();
        for (const [name, data] of Object.entries(animationsData ?? {})) {
          try {
            addEntry(animations, name, data, from);
          } catch (error) {
            // One bad entry skips itself. Without this the throw leaves the effect through the
            // global error channel of signalize, no animation of the whole map is registered,
            // and the caller is told nothing. emitSafe() for the same reason: an error listener
            // that throws would take the rest of the map with it.
            reportError(this, {source: 'frameBasedAnimations', id: this.id, animation: name, error});
          }
        }
        this.#frameBasedAnimations.set(animations);
      },
      baseAnimations ? [source, this.#frameBasedAnimationsData, baseAnimations] : [source, this.#frameBasedAnimationsData],
      {attach: this},
    );
  }
}

/**
 * A resource of any of the three shapes, as `TextureStore` hands it out. Its `type` narrows it to
 * the class of its shape: after `resource.type === 'atlas'` it is an {@link AtlasTextureResource}.
 */
export type AnyTextureResource = ImageTextureResource | TileSetTextureResource | AtlasTextureResource;

// The inputs of one shape stand on the class of that shape alone, and TypeScript refuses a write to
// them on another: no type of that shape names them. JavaScript, the browser tests among it, would
// quietly create an own property the resource never reads, and reading it back would answer the
// value written. These accessors on the prototype of each shape catch it — the getter answers
// `undefined`, the setter throws, and on a disposed resource it stays silent. No type names them.
/** @internal */
export const refuseInputsOfOtherShapes = (shape: {readonly prototype: TextureResource}, inputs: readonly string[]): void => {
  for (const input of inputs) {
    Object.defineProperty(shape.prototype, input, {
      configurable: true,
      get: () => undefined,
      set(this: TextureResource, _value: unknown) {
        if (this[shapeContext].isDisposed()) return;
        throw wrongShapeError(this, input);
      },
    });
  }
};
