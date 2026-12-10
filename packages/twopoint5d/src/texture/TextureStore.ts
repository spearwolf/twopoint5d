import {emitSafe, emitStrict, type EventizedObject, off, on, once, Priority, retain} from '@spearwolf/eventize';
import {createSignal, SignalGroup} from '@spearwolf/signalize';
import type {Texture, WebGPURenderer} from 'three/webgpu';
import {type AtlasAdapter, type AtlasAdapterEntry, builtInAtlasAdapters, pickAtlasAdapter} from './atlasAdapters.js';
import type {FrameBasedAnimations} from './FrameBasedAnimations.js';
import {atlasAdapterPicker, imageSource} from './internals.js';
import {
  assertTextureStoreData,
  listCatalogValues,
  partitionTextureClasses,
  textureResourceDataProblems,
} from './checkTextureStoreData.js';
import {hrefOf, loadCatalog, loadFailedError} from './loadCatalog.js';
import type {TextureAtlas} from './TextureAtlas.js';
import type {TextureCoords} from './TextureCoords.js';
import {TextureFactory, type TextureOptionClasses} from './TextureFactory.js';
import {ResourceFollower} from './ResourceFollower.js';
import {SharedImageCache} from './SharedImageCache.js';
import {TextureStoreSubscriptions} from './TextureStoreSubscriptions.js';
import {
  type AnyTextureResource,
  type TextureResource,
  TextureResourceEvents,
  type TextureResourceSubType,
  type TextureResourceType,
} from './TextureResource.js';
import type {TileSet} from './TileSet.js';
import type {TextureResourceData, TextureStoreData} from './types.js';
import {type CheckedCatalog, type CheckedItem, type ItemRefusal, writeCatalogItems} from './writeCatalogItems.js';
import {articleOf, describeValue} from '../utils/describeValue.js';
import {throwCollected} from '../utils/throwCollected.js';

/**
 * Maps each TextureResourceSubType to its corresponding TypeScript type.
 */
export type TextureResourceSubTypeMap = {
  imageCoords: TextureCoords;
  atlas: TextureAtlas;
  tileSet: TileSet;
  texture: Texture;
  frameBasedAnimations: FrameBasedAnimations;
};

/**
 * A step of {@link MapSubTypes}: maps a tuple of subtypes to the tuple of their values.
 */
type MapTuple<T extends readonly TextureResourceSubType[]> = T extends readonly [
  infer First extends TextureResourceSubType,
  ...infer Rest extends TextureResourceSubType[],
]
  ? [TextureResourceSubTypeMap[First], ...MapTuple<Rest>]
  : [];

/**
 * Maps a subtype to its value, and a list of subtypes to the tuple of their values: the helper of the
 * signatures of {@link TextureStore}, not exported. Name the value of one subtype as
 * `TextureResourceSubTypeMap['atlas']`, and the values of a list as a tuple of them.
 */
type MapSubTypes<T extends keyof TextureResourceSubTypeMap | readonly (keyof TextureResourceSubTypeMap)[]> =
  T extends keyof TextureResourceSubTypeMap
    ? TextureResourceSubTypeMap[T]
    : T extends readonly TextureResourceSubType[]
      ? MapTuple<T>
      : never;

/**
 * The payload of an `error` event of a {@link TextureStore}: a `fetch` that failed or answered
 * with a status, with the url of the request, or a `parse` failure — with the url of the catalog
 * when `loadAsync()` could not parse its body, with the id of the item at fault, or with neither
 * for what belongs to the catalog as a whole. {@link TextureStoreEvents} says when each goes out.
 */
export type TextureStoreErrorEvent =
  | {readonly source: 'fetch'; readonly url: string | URL; readonly status?: number; readonly error: unknown}
  | {readonly source: 'parse'; readonly url?: string | URL; readonly id?: string; readonly error: unknown};

/**
 * Public event-name constants emitted by `TextureStore`.
 *
 * - `Ready` (retained): fires once per `parse()` call after all signals have settled.
 *   Payload: the `TextureStore` instance. Every listener hears it and the retained value is
 *   written, even behind one that throws. A `whenReady()`, `whenResource()`, `getAsync()`,
 *   `acquireAsync()` or `on()` that a listener starts hears this `ready`, behind the last listener.
 * - `RendererChanged` (retained): fires whenever `renderer` is reassigned (incl. `undefined`).
 *   Payload: the new `WebGPURenderer | undefined`. Every listener hears it and the retained
 *   value is written, even behind one that throws; the throw goes on to whoever wrote
 *   `renderer`.
 * - `Resource`: prefix for per-id events emitted as `resource:<id>` with every `parse()` that
 *   names the id. `onResource(id, cb)` gives the resource once, as soon as it is there;
 *   `on(id, type, cb)` follows its values across every `parse()`, a resource that takes the
 *   place of an evicted one included. Whoever wants the raw event subscribes to `resource:<id>`
 *   on the store directly.
 * - `Dispose`: fires once when `dispose()` is called.
 * - `Error`: fires with a {@link TextureStoreErrorEvent}, `{source: 'fetch'|'parse', url?, id?,
 *   status?, error}`. `fetch` covers a request that failed and a response that answered with a
 *   status; `parse` a body that is no JSON, a `parse()` that threw — data without an items object
 *   among it —, an item that builds no resource because it names no source or carries a field of
 *   the wrong type, texture class names no `TextureFactory` knows, which are left out, a field the
 *   type of an item does not read, which is left out, a tile set item without an `imageUrl`, which
 *   is built all the same, a subscriber of a resource that throws while `parse()` writes the
 *   values, and a listener of the `dispose` event of a resource that `evictMissing` disposes that
 *   throws. The `atlas`, `image` and `texture` failures of a resource are emitted by
 *   `TextureResource` and are subscribed there; {@link TextureStore.getAsync} is rejected on those
 *   that keep a value it asks for from arriving, as its TSDoc sets out. An `error` listener that
 *   throws takes the event from no other listener: eventize reports the throw on the console.
 */
export const TextureStoreEvents = {
  Ready: 'ready',
  RendererChanged: 'rendererChanged',
  Resource: 'resource',
  Dispose: 'dispose',
  Error: 'error',
} as const;

const OnReady = TextureStoreEvents.Ready;
const OnRendererChanged = TextureStoreEvents.RendererChanged;
const OnResource = TextureStoreEvents.Resource;
const OnDispose = TextureStoreEvents.Dispose;
const OnError = TextureStoreEvents.Error;

// every error event of the store goes out here, so that its payload is held to the type
const reportError = (store: TextureStore, event: TextureStoreErrorEvent): void => {
  emitSafe(store, OnError, event);
};

// The note on a tile set item without an imageUrl: the placeholder the guide offers, built all the
// same and filled in later through the resource. The static loadAsync() knows it by its class and
// does not count it as a failure of the load. Not exported: the event it goes out with is unchanged
class PlaceholderNote extends Error {}

const refusalOf = (id: string, phrase: string): ItemRefusal => ({
  phrase,
  error: new Error(`TextureStore: item ${describeValue(id)} ${phrase}`),
});

// the fields of an item each type of resource reads; parse() writes no other and reports every
// other one an item names. `texture` is read by every type
const FIELDS_READ_BY_TYPE: Record<TextureResourceType, ReadonlySet<keyof TextureResourceData>> = {
  tileset: new Set(['imageUrl', 'tileSet', 'texture', 'frameBasedAnimations']),
  atlas: new Set(['atlasUrl', 'overrideImageUrl', 'atlasAdapter', 'texture', 'frameBasedAnimations', 'playback']),
  image: new Set(['imageUrl', 'texture']),
};

// every field that one type reads and another does not, in the order a message names them
const TYPE_SPECIFIC_FIELDS = [
  'imageUrl',
  'overrideImageUrl',
  'atlasUrl',
  'atlasAdapter',
  'tileSet',
  'frameBasedAnimations',
  'playback',
] as const;

// one message for a missing id, shared by every method that gives up on one, so the two
// ways of asking for a resource cannot drift apart in what they say; for an id whose item the
// last parse() refused, it says why and carries the error of that parse error as its cause
const noResourceError = (id: string, refusal?: ItemRefusal): Error =>
  refusal
    ? new Error(`TextureStore: no resource with id ${describeValue(id)} — its item ${refusal.phrase}`, {cause: refusal.error})
    : new Error(`TextureStore: no resource with id ${describeValue(id)} — check your TextureStoreData.items keys.`);

// one message for every promise that is cut short, naming the class and the state
const disposedError = (what: string): Error => new Error(`TextureStore: ${what} was cancelled: this store has been disposed`);

/** What {@link TextureStore.acquireAsync} resolves with: the value, and a hold on the resource it came from. */
export interface TextureStoreLease<V> {
  /** The value (or tuple of values) of the subtype(s) asked for. */
  readonly value: V;
  /** Gives the hold back. A second call does nothing. */
  release(): void;
}

export interface TextureStoreParseOptions {
  /**
   * Dispose and remove every resource that the parsed data no longer names and whose
   * `refCount` is 0.
   *
   * `refCount` counts what holds a resource, as `TextureResource#refCount` says: its live
   * {@link TextureStore.on} subscriptions, every {@link TextureStore.getAsync} still pending and
   * every lease of {@link TextureStore.acquireAsync} not released yet. A value a settled
   * `getAsync()` handed out does not raise it: that promise gives its subscription up as it
   * settles, so a texture sitting in a material counts for nothing here. A caller who wants to
   * keep such a value holds it with {@link TextureStore.acquireAsync}, or holds a subscription.
   *
   * Defaults to `false`, which keeps every resource until
   * {@link TextureStore.clearUnused} is called.
   *
   * A resource this disposes is removed even when a listener of its `dispose` event throws;
   * that throw goes out as an `error` event with `source: 'parse'` and the id of the resource.
   */
  evictMissing?: boolean;

  /**
   * The url the relative `imageUrl`, `atlasUrl` and `overrideImageUrl` of the items are
   * resolved against: the url of the catalog, so that a catalog names the files next to
   * it. A relative `baseUrl` is itself resolved against the document, in a worker against
   * its location. An absolute url of an item stays exactly as written.
   *
   * {@link TextureStore.loadAsync} sets it to the url it fetches. Without it `parse()`
   * writes the urls as the data carries them, and the browser resolves them against the
   * document; a base that cannot carry a relative url — a `blob:` or a `data:` url — leaves
   * them as written as well.
   */
  baseUrl?: string | URL;
}

export interface TextureStoreLoadOptions extends TextureStoreParseOptions {
  /**
   * Cuts the load short: the fetch is aborted, nothing is parsed, and the promise rejects
   * with an `AbortError`. A signal that aborts once the parse has begun — from a listener inside
   * it among others — changes nothing: the promise resolves with the store. Nor does a signal
   * that aborts after a step has failed, from a listener of the `error` event: the promise
   * rejects with that error.
   */
  signal?: AbortSignal;
}

export interface TextureStore extends EventizedObject {}

/**
 * The way to load textures, texture atlases and tile sets.
 *
 * A catalog — {@link TextureStoreData} — names the resources: {@link TextureStore.loadAsync}
 * fetches one, {@link TextureStore.parse} takes one that is already at hand, and
 * {@link TextureStore.getAsync} and {@link TextureStore.on} hand out the values the resources
 * build. Every image is fetched once, however many resources name it. Every resource builds
 * its own texture and keeps it; a caller only borrows it, and {@link TextureStore.acquireAsync}
 * holds the resource for as long as the caller needs it.
 */
export class TextureStore {
  /**
   * Build a store, fetch the catalog at `url` into it and resolve with the store once the
   * catalog has parsed.
   *
   * Every failure the attempt reports counts: a `fetch` that fails, a response that answers
   * with a status, a body that is no JSON, a `parse()` that throws — and a catalog item that
   * builds no resource or a texture class name no `TextureFactory` knows, which the instance
   * method {@link TextureStore.loadAsync} leaves to the `error` event. A tile set item without an
   * `imageUrl` is no failure: it is the placeholder an `imageUrl` written to its resource fills in
   * later, and it is built. Nobody can listen to the `error` event on a store before this method
   * hands it out, so this is where the failures are said out loud. The promise rejects with the
   * first of them — naming the url that failed, the id of the item at fault or, for what belongs to
   * the catalog as a whole such as a texture class in its `defaultTextureClasses`, the url of the
   * catalog, with the reported error as its `cause` —, and with an `AbortError` once
   * `options.signal` aborts; the store built for the attempt is disposed by then.
   *
   * The relative urls of the items are resolved against `url`, and a `baseUrl` in `options`
   * takes its place, as in the instance method.
   *
   * The store it hands out has no renderer: it loads the images and builds coordinates, atlases,
   * tile sets and animations, and a `getAsync(id, 'texture')` waits until `store.renderer` is set —
   * once per store, the first subscription that waits for a texture warns on the console.
   */
  static async loadAsync(url: string | URL, options?: TextureStoreLoadOptions): Promise<TextureStore> {
    const store = new TextureStore();

    // the first failure the attempt reports, whether or not it keeps the catalog from parsing
    let failure: Error | undefined;
    const unsubscribeFromError = on(store, OnError, (event: TextureStoreErrorEvent) => {
      // a placeholder is built as the guide offers it: no failure of the load
      if (event.error instanceof PlaceholderNote) return;
      // a failure that names neither a url nor an item — a texture class in the
      // defaultTextureClasses of the catalog — belongs to the catalog as a whole
      failure ??= loadFailedError(
        event.source,
        event.url ?? (event.source === 'parse' ? event.id : undefined) ?? url,
        event.error,
      );
    });

    try {
      await store.loadAsync(url, options);
      if (failure) throw failure;
    } catch (error) {
      // the instance promise is settled by now, so this dispose() rejects nothing that is
      // still waiting
      store.dispose();
      throw error;
    } finally {
      unsubscribeFromError();
    }

    return store;
  }

  /**
   * The texture classes every resource of this store starts from, merged with whatever an
   * item names for itself.
   *
   * {@link TextureStore.parse} reads it: an assignment reaches a resource with the next
   * `parse()` that names that resource, and a `parse()` whose data carries a
   * `defaultTextureClasses` with a known texture class name left in it replaces this value
   * before it reads it. A resource that no later `parse()` names keeps the classes it was
   * given.
   *
   * Keeps its last value once {@link TextureStore.dispose} has run: a configuration array
   * is no resource, and the answer stays right.
   */
  defaultTextureClasses: TextureOptionClasses[] = [];

  #renderer = createSignal<WebGPURenderer | undefined>(undefined, {attach: this});
  #textureFactory = createSignal<TextureFactory | undefined>(undefined, {attach: this});

  /**
   * The renderer this store builds its textures with, or `undefined` while none is set.
   *
   * Without a renderer the store loads its images and builds the coordinates, atlases, tile sets
   * and animations of its resources all the same; only `texture` waits until one is set — once per
   * store, the first subscription that waits for a texture warns on the console.
   *
   * Answers `undefined` once {@link TextureStore.dispose} has run, whatever is written
   * to the setter afterwards.
   */
  get renderer(): WebGPURenderer | undefined {
    return this.#disposed ? undefined : this.#renderer.value;
  }

  set renderer(value: WebGPURenderer | undefined) {
    this.#renderer.set(value);
  }

  /**
   * The shared `TextureFactory` used to materialize textures for every resource
   * managed by this store. Re-created automatically whenever `renderer` changes;
   * consumers should not assign it directly.
   *
   * Answers `undefined` once {@link TextureStore.dispose} has run.
   */
  get textureFactory(): TextureFactory | undefined {
    return this.#disposed ? undefined : this.#textureFactory.value;
  }

  #resources = new Map<string, AnyTextureResource>();

  // why the last parse() refused an item whose id carries no resource; getAsync() and
  // whenResource() say it when they give up on the id
  #refusedItems = new Map<string, ItemRefusal>();

  // Set while ready goes out: what a listener of it books through #onReadyOnce() waits here and
  // hears this ready behind the last listener, ahead of the resource:<id> events. eventize writes
  // the retained ready value only after the last listener, so a once() booked meanwhile would hear
  // the ready of the parse() before at once, and in the first parse(), which has none before it,
  // no ready until the next parse()
  #readyLate: Array<() => void> | undefined;

  // the atlas adapters by name, in the order they were registered: the pick by `meta.app` asks the
  // latest first
  #atlasAdapters: AtlasAdapterEntry[] = builtInAtlasAdapters();

  // what every resource of this store picks an adapter by, while its item names none
  readonly #pickAtlasAdapter = (json: Parameters<typeof pickAtlasAdapter>[1]): AtlasAdapter =>
    pickAtlasAdapter(this.#atlasAdapters, json);

  // the images every resource of this store fetches through: one fetch per url, shared, see
  // SharedImageCache
  #imageSource = new SharedImageCache();

  #disposed = false;

  // aborted by dispose(): every loadAsync() under way listens to it, cuts its fetch short and
  // rejects
  #disposal = new AbortController();

  // cuts short the loadAsync() whose fetch is still under way; a later loadAsync() calls it before
  // it fetches itself, so the catalogs are parsed in the order of the calls
  #loadUnderWay?: () => void;

  // the subscriptions of on(), getAsync() and acquireAsync(): they reach this store only through
  // what it hands them here
  readonly #subscriptions = new TextureStoreSubscriptions({
    isDisposed: () => this.#disposed,
    has: (id) => this.#resources.has(id),
    followerOf: (id) => this.#followerOf(id),
    onReadyOnce: (hear) => this.#onReadyOnce(hear),
    onDispose: (hear) => once(this, OnDispose, hear),
    equip: (resource) => this.#equip(resource),
    textureFactory: () => this.#textureFactory.value,
    disposedError,
    noResourceError: (id) => noResourceError(id, this.#refusedItems.get(id)),
  });

  constructor(renderer?: WebGPURenderer) {
    retain(this, [OnReady, OnRendererChanged]);

    this.#renderer.onChange((renderer) => {
      this.#textureFactory.set(renderer ? new TextureFactory(renderer, []) : undefined);
      // every listener hears it and the retained value is written, even behind one that throws;
      // the throw goes on to whoever wrote `renderer`
      emitStrict(this, OnRendererChanged, renderer);
    });

    this.#textureFactory.onChange((factory) => {
      for (const resource of this.#resources.values()) {
        resource.textureFactory = factory;
      }
    });

    this.renderer = renderer;
  }

  /**
   * Registers an atlas adapter under `name`, or replaces the one registered under it. A catalog item
   * names it with `atlasAdapter: name`; an item that names none is read by the adapter whose `app`
   * matches `meta.app` of its json — the latest registered first — and by `'texturepacker'` when
   * none does. The store starts with `'texturepacker'` (`texturePackerAtlasAdapter`, `app`
   * `/texturepacker|free-tex-packer/i`) and `'aseprite'` (`asepriteAtlasAdapter`, `app`
   * `/aseprite/i`).
   *
   * Register an adapter before the `parse()` or `loadAsync()` whose items name it: a registration
   * reaches the next json a resource reads, a resource that has read its json keeps its atlas. The
   * `app` is copied, so the `RegExp` handed in keeps its `lastIndex`.
   *
   * On a disposed store it still refuses the arguments above and registers nothing.
   *
   * @throws {TypeError} for a name that is no string or the empty string, an adapter that is no
   *   function and an `app` that is no `RegExp`
   */
  registerAtlasAdapter(name: string, adapter: AtlasAdapter, options?: {app?: RegExp}): void {
    if (typeof name !== 'string' || name === '') {
      throw new TypeError(
        `TextureStore: registerAtlasAdapter() got a name of ${describeValue(name)} — an atlas adapter is registered under a name, a string`,
      );
    }
    if (typeof adapter !== 'function') {
      throw new TypeError(
        `TextureStore: registerAtlasAdapter() got an adapter for ${describeValue(name)} that is no function — an adapter is (json, parentCoords, options?) => {atlas, animations?}`,
      );
    }
    const app: unknown = options?.app;
    if (app !== undefined && !(app instanceof RegExp)) {
      throw new TypeError(
        `TextureStore: registerAtlasAdapter() got an app for ${describeValue(name)} that is no RegExp — app is matched against meta.app of the json, as /aseprite/i`,
      );
    }
    if (this.#disposed) return;
    this.#atlasAdapters = [
      ...this.#atlasAdapters.filter((entry) => entry.name !== name),
      {name, adapter, app: app === undefined ? undefined : new RegExp(app)},
    ];
  }

  /**
   * Call `callback` once with the resource `id` — right away if it is already there, otherwise
   * with the first {@link TextureStore.parse} that brings it. A later `parse()` that names the
   * id again does not call it, nor does a resource that takes the place of an evicted one;
   * {@link TextureStore.on} follows the values of a resource. The returned function takes back
   * a callback that is still waiting.
   *
   * The resource is an {@link AnyTextureResource}: its `type` narrows it to the class of its shape
   * before an input of that shape is written — after `resource.type === 'atlas'` it is an
   * `AtlasTextureResource`.
   *
   * The resource is handed out as the store holds it, not started: until
   * {@link TextureResource.activate} runs — the first {@link TextureStore.on},
   * {@link TextureStore.getAsync} or {@link TextureStore.acquireAsync} of its id runs it — it loads
   * nothing, and a listener of its own events or a read of `resource.texture` waits without an error.
   *
   * On a disposed store this does nothing: the callback is never called, and the returned
   * unsubscribe function has nothing to take back.
   */
  onResource(id: string, callback: (resource: AnyTextureResource) => void): () => void {
    if (this.#disposed) return () => {};

    const resource = this.#resources.get(id);
    if (resource) {
      callback(resource);
      return () => {};
    }
    return once(this, `${OnResource}:${id}`, (resource: AnyTextureResource) => callback(resource));
  }

  // a follower of the resource under `id`: the one there now, the next one a parse() announces, and
  // the one that takes the place of an instance disposed directly
  #followerOf(id: string): ResourceFollower {
    return new ResourceFollower(
      () => this.#resources.get(id),
      (announced) => on(this, `${OnResource}:${id}`, announced),
    );
  }

  /**
   * Resolve once this store has parsed its data for the first time.
   *
   * A promise still pending when {@link TextureStore.dispose} runs is rejected, and a
   * call on a store that is already disposed is rejected right away.
   */
  async whenReady(): Promise<TextureStore> {
    await this.#whenReady('whenReady()');
    return this;
  }

  /**
   * Resolve once the resource with the given `id` is available (typically after
   * the first `parse()` call). Rejects if the store has fired `OnReady` and the
   * id is still not present — useful to surface configuration mistakes instead
   * of hanging promises. For an id whose item the last `parse()` refused, the error says why
   * and carries the error of the `error` event of that item as its `cause`.
   *
   * The resource is an {@link AnyTextureResource}: its `type` narrows it to the class of its shape
   * before an input of that shape is written — after `resource.type === 'atlas'` it is an
   * `AtlasTextureResource`.
   *
   * The resource is handed out as the store holds it, not started: until
   * {@link TextureResource.activate} runs — the first {@link TextureStore.on},
   * {@link TextureStore.getAsync} or {@link TextureStore.acquireAsync} of its id runs it — it loads
   * nothing, and a listener of its own events or a read of `resource.texture` waits without an error.
   *
   * A promise still pending when {@link TextureStore.dispose} runs is rejected, and a
   * call on a store that is already disposed is rejected right away.
   */
  async whenResource(id: string): Promise<AnyTextureResource> {
    const existing = this.#resources.get(id);
    if (existing) return existing;
    await this.#whenReady(`whenResource(${describeValue(id)})`);
    const resource = this.#resources.get(id);
    if (!resource) {
      throw noResourceError(id, this.#refusedItems.get(id));
    }
    return resource;
  }

  // once(this, OnReady, …) that also hears the ready that is going out right now
  #onReadyOnce(hear: () => void): () => void {
    const late = this.#readyLate;
    if (late === undefined) return once(this, OnReady, hear);
    late.push(hear);
    return () => {
      const at = late.indexOf(hear);
      if (at >= 0) late.splice(at, 1);
    };
  }

  #whenReady(what: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (this.#disposed) {
        reject(disposedError(what));
        return;
      }
      // dispose() emits before it drops its listeners, so this is the last moment at
      // which a caller waiting for a store that will never be ready can be told
      const unsubscribeDispose = once(this, OnDispose, () => {
        reject(disposedError(what));
      });
      this.#onReadyOnce(() => {
        unsubscribeDispose();
        resolve();
      });
    });
  }

  /**
   * Fetch the catalog at `url`, hand it to {@link TextureStore.parse} and resolve with this
   * store once it has parsed.
   *
   * The promise rejects when the catalog never gets as far as the parse: a `fetch` that fails,
   * a response that answers with a status, a body that is no JSON, a `parse()` that throws.
   * Each of these goes out as an `error` event as well, and the rejection names the step and
   * the url and carries the reported error as its `cause`. An `error` listener that throws
   * changes nothing of this: every listener hears the event, eventize reports the throw on the
   * console, and the promise rejects as described. A listener that starts another
   * `loadAsync()`, aborts the signal or disposes the store changes nothing of it either: a load
   * whose step has failed is over when the event goes out, and its promise rejects with that
   * error. A catalog item that builds no resource and a texture class name no `TextureFactory`
   * knows are `error` events only: the rest of the catalog is parsed, and the promise resolves.
   * A listener of the store or a subscriber of one of its resources that throws inside the parse
   * changes nothing either — the promise resolves with the store.
   *
   * `options.signal` cuts the load short, and so does {@link TextureStore.dispose}: the fetch
   * is aborted, nothing is parsed, and no `error` event goes out. The promise rejects with an
   * `AbortError` for the signal and with the error of a disposed store for `dispose()`. On a
   * store that is already disposed it rejects right away and fetches nothing. Once the parse has
   * begun the load is done: a listener inside `parse()` that aborts the signal or disposes the
   * store changes nothing, and the promise resolves with the store.
   *
   * A later `loadAsync()` on this store cuts short one that is still under way: its fetch is
   * aborted, nothing of it is parsed, no `error` event goes out, and its promise rejects with an
   * `AbortError`. The catalogs are parsed in the order of the calls.
   *
   * With `{evictMissing: true}` the parse step also disposes and removes every resource
   * the new data no longer names and whose `refCount` is 0 — see
   * {@link TextureStoreParseOptions.evictMissing} for what that count covers.
   *
   * The relative `imageUrl`, `atlasUrl` and `overrideImageUrl` of the items are resolved
   * against `url`, so a catalog names the files next to it; a `baseUrl` in `options` takes
   * its place. See {@link TextureStoreParseOptions.baseUrl}.
   */
  loadAsync(url: string | URL, options?: TextureStoreLoadOptions): Promise<this> {
    const what = `loadAsync(${describeValue(hrefOf(url))})`;
    if (this.#disposed) return Promise.reject(disposedError(what));

    // the signal belongs to this call and not to the parse
    const {signal, ...parseOptions} = options ?? {};

    return loadCatalog<this>({
      url,
      what,
      signal,
      disposal: this.#disposal.signal,
      disposedError: () => disposedError(what),
      supersede: (cutShort) => {
        this.#loadUnderWay?.();
        this.#loadUnderWay = cutShort;
      },
      withdraw: (cutShort) => {
        if (this.#loadUnderWay === cutShort) this.#loadUnderWay = undefined;
      },
      report: (event) => reportError(this, event),
      parse: (data) => {
        this.parse(data, {...parseOptions, baseUrl: parseOptions.baseUrl ?? url});
        return this;
      },
    });
  }

  /**
   * Parse texture store data and update resources.
   *
   * This method can be called multiple times. Resources that were previously loaded
   * and now receive new specifications will be updated accordingly.
   *
   * The data is checked before the first item is written, on two levels. What makes the
   * whole unreadable throws a `TypeError`: data that is no object, an `items` that is no
   * object, a `defaultTextureClasses` that is there and no array. So does an item whose type
   * does not match the resource that already carries its id — one error naming all of them.
   * Nothing has been written or emitted by then.
   *
   * A single item that cannot be read builds no resource and goes out as an `error` event
   * with `source: 'parse'` and its id: one that is no object, one with a field of the wrong
   * type — a url that is no string, a `tileSet`, `frameBasedAnimations` or `playback` that is no
   * object, a `texture` that is no array, a `playback` with a value other than `'loop'`, `'once'`
   * and `'pingpong'`; absent is `undefined`, a `null` is a field of the wrong type —, one that
   * names neither a `tileSet`, an `atlasUrl` nor an `imageUrl`, and an atlas item that names an
   * `atlasAdapter` the store does not know (see {@link TextureStore.registerAtlasAdapter}). A
   * resource that already carries that id stays as it is.
   *
   * The type of the resource an item builds is the first of `tileSet` (a tile set), `atlasUrl` (an
   * atlas) and `imageUrl` (an image) it names. Every other field the item names that this type does
   * not read — an `imageUrl` beside an `atlasUrl`, an `atlasAdapter` on a tile set — is left out
   * and reported in one `error` event of the item, with `source: 'parse'` and its id; the item is
   * built without them. A tile set item without an `imageUrl` is reported the same way and built
   * all the same: it loads no image until an `imageUrl` is written to the resource.
   *
   * A texture class name no `TextureFactory` knows, in `texture` or in
   * `defaultTextureClasses`, is left out and reported as an `error` event with
   * `source: 'parse'` — with the id of its item, if it has one; the item is built with the
   * names that are left. Only a `defaultTextureClasses` with a known name left in it
   * replaces {@link TextureStore.defaultTextureClasses}.
   *
   * With `options.baseUrl` the relative `imageUrl`, `atlasUrl` and `overrideImageUrl` of
   * the items are resolved against it — see {@link TextureStoreParseOptions.baseUrl}.
   *
   * The data is configuration, trusted as far as these checks do not reach: a
   * `frameNameQuery` is compiled into a `RegExp` and run against every frame name of its
   * atlas, and a pattern that backtracks catastrophically stalls the page. Check a catalog
   * from a source you do not control before handing it in.
   *
   * With `{evictMissing: true}` every resource this data no longer names and whose
   * `refCount` is 0 is disposed and removed — the same criterion
   * {@link TextureStore.clearUnused} applies, narrowed to the resources that fell out
   * of the data. See {@link TextureStoreParseOptions.evictMissing} for what that count
   * covers, and what it does not.
   *
   * A listener of `ready`, `resource:<id>` or `error` that throws changes nothing of the parse:
   * every listener hears its event, eventize reports the throw on the console, and `parse()` goes
   * on and returns as usual. What a listener of `ready` starts — `whenReady()`, `whenResource()`,
   * `getAsync()`, `acquireAsync()`, `on()` — hears that `ready` behind the last listener
   * of it, ahead of the `resource:<id>` events; should one of them throw as it hears it, the throw
   * is reported on the console as well, and `parse()` goes on. Nor does a subscriber of a resource
   * — of {@link TextureStore.on} among them — that throws while the values are written: every
   * subscriber hears its value, the parse runs to its end, and the throw goes out after
   * `evictMissing` as an `error` event with `source: 'parse'` and no id. `parse()` throws for data
   * it refuses before anything is written or emitted — and for a throw of the loop that writes the
   * items, which leaves the items before it written and emits nothing. A resource that
   * `evictMissing` disposes is removed even when a listener of its `dispose` event throws; that
   * throw goes out as an `error` event with `source: 'parse'` and the id of the resource.
   *
   * On a disposed store this does nothing: no resource is built, and none is updated.
   */
  parse(data: TextureStoreData, options?: TextureStoreParseOptions) {
    if (this.#disposed) return;

    // the shape the steps below read is checked first: data without an items object is
    // refused whole, before anything is written or emitted
    assertTextureStoreData(data);

    const checked = this.#checkItems(data);

    // only a list with a known name left in it replaces the defaults: one that held nothing
    // but typos would otherwise take every default away
    if (checked.defaults?.known.length) {
      this.defaultTextureClasses = checked.defaults.known;
    }

    this.#reportItemProblems(checked);

    const {updatedResources, publishError} = writeCatalogItems(data, checked, {
      resources: this.#resources,
      defaultTextureClasses: this.defaultTextureClasses,
      atlasAdapters: this.#atlasAdapters,
      baseUrl: options?.baseUrl,
      adopt: (id, resource) => this.#adopt(id, resource),
    });

    // before ready: a listener of it that asks getAsync() for a refused item hears why
    this.#refusedItems = this.#refusalsWithoutResource(checked);

    // From here on the data is parsed and written, and a listener that throws changes nothing of
    // it: emitSafe() lets every listener hear its event, reports the throw on the console, and the
    // parse goes on to its end — the ready value is retained, every resource is announced, and
    // evictMissing runs. A throw that reached the caller would tell loadAsync() the catalog had
    // failed to parse
    const late: Array<() => void> = [];
    this.#readyLate = late;
    try {
      emitSafe(this, OnReady, this);
      // the subscriptions a listener of ready booked while it went out hear this ready now, as the
      // ones that were there before it did. One of them may book or give back another, so the list
      // is read until it is empty. A throw goes to the console, as emitSafe() reports the throw of a
      // subscription booked before the parse(), and the next one hears this ready all the same
      while (late.length > 0) {
        try {
          late.shift()?.();
        } catch (error) {
          // biome-ignore lint/suspicious/noConsole: the report emitSafe() gives a subscription booked before the parse()
          console.error(
            'TextureStore: a subscription that a listener of ready started threw as it heard that ready — parse() goes on',
            error,
          );
        }
      }
    } finally {
      this.#readyLate = undefined;
    }

    for (const resource of updatedResources) {
      emitSafe(this, `${OnResource}:${resource.id}`, resource);
    }

    if (options?.evictMissing) {
      this.#evictMissing(updatedResources);
    }

    // last, once the parse is through: the subscriber has heard its value, and its throw belongs
    // to no item
    if (publishError) {
      reportError(this, {source: 'parse', error: publishError.error});
    }
  }

  // Holds every item against what is already there before the first one is written: a parse
  // either runs whole or not at all, instead of leaving half its resources updated and the ready
  // event behind. Throws the TypeError of the conflicts; writes and emits nothing, so nothing is
  // written or emitted before the conflicts are refused
  #checkItems(data: TextureStoreData): CheckedCatalog {
    const conflicts: string[] = [];
    const items = new Map<string, CheckedItem>();

    for (const [id, item] of Object.entries(data.items)) {
      const checked = this.#checkItem(id, item);
      items.set(id, checked);
      if ('refused' in checked) continue;
      const existing = this.#resources.get(id);
      if (existing && existing.type !== checked.type) {
        conflicts.push(
          `${describeValue(id)} is ${articleOf(existing.type)} ${describeValue(existing.type)} resource and cannot become ${describeValue(checked.type)}`,
        );
      }
    }

    if (conflicts.length) {
      throw new TypeError(
        `TextureStore: parse() found ${conflicts.length} item(s) of a conflicting type: ${conflicts.join('; ')}`,
      );
    }

    const defaults = data.defaultTextureClasses === undefined ? undefined : partitionTextureClasses(data.defaultTextureClasses);
    return {defaults, items};
  }

  // What one item builds, or why it builds nothing. The checks come in this order, and the first
  // that refuses decides: the types of its fields, a source, an atlasAdapter this store does not
  // know on an atlas. The type is the first of `tileSet`, `atlasUrl` and `imageUrl` it names
  #checkItem(id: string, item: TextureResourceData): CheckedItem {
    const problems = textureResourceDataProblems(item);
    if (problems.length) {
      return {refused: refusalOf(id, `builds no resource: ${problems.join('; ')}`)};
    }
    const type = item.tileSet ? 'tileset' : item.atlasUrl ? 'atlas' : item.imageUrl ? 'image' : undefined;
    if (type === undefined) {
      return {refused: refusalOf(id, 'names no tileSet, atlasUrl or imageUrl and builds no resource')};
    }
    if (
      type === 'atlas' &&
      item.atlasAdapter !== undefined &&
      !this.#atlasAdapters.some(({name}) => name === item.atlasAdapter)
    ) {
      const known = this.#atlasAdapters.map(({name}) => describeValue(name)).join(', ');
      return {
        refused: refusalOf(
          id,
          `names the atlasAdapter ${describeValue(item.atlasAdapter)}, which this store does not know — known: ${known}; register it with registerAtlasAdapter() before parse()`,
        ),
      };
    }

    const notes: Error[] = [];
    // a field is named when it is there at all, as `undefined` is absent
    const leftOut = TYPE_SPECIFIC_FIELDS.filter((field) => item[field] !== undefined && !FIELDS_READ_BY_TYPE[type].has(field));
    if (leftOut.length) {
      notes.push(
        new Error(
          `TextureStore: item ${describeValue(id)} builds ${articleOf(type)} ${describeValue(type)} resource, which reads no ${leftOut.join(', ')} — left out`,
        ),
      );
    }
    // a getAsync() of its image waits until a later parse() names one or an imageUrl is written to the
    // resource: reported, as a forgotten url would leave that wait unexplained, and built all the same,
    // as a placeholder filled in later
    if (type === 'tileset' && !item.imageUrl) {
      notes.push(
        new PlaceholderNote(
          `TextureStore: item ${describeValue(id)} builds a "tileset" resource without an imageUrl — it loads no image, and a getAsync() of its texture or tile set waits until an imageUrl is written to the resource`,
        ),
      );
    }
    let classes: TextureOptionClasses[] | undefined;
    if (item.texture !== undefined) {
      const {known, unknown} = partitionTextureClasses(item.texture);
      classes = known;
      if (unknown.length) {
        notes.push(
          new Error(
            `TextureStore: item ${describeValue(id)} names ${listCatalogValues(unknown)} in texture, which no TextureFactory knows — left out`,
          ),
        );
      }
    }
    return {type, classes, notes};
  }

  // The error events of the catalog, in the order of the data: the unknown default classes, which
  // belong to the catalog as a whole and name no item, then each item — why it builds nothing, or
  // what it is built without. emitSafe(): a listener that throws takes the event from no other
  #reportItemProblems({defaults, items}: CheckedCatalog): void {
    if (defaults?.unknown.length) {
      reportError(this, {
        source: 'parse',
        error: new Error(
          `TextureStore: defaultTextureClasses names ${listCatalogValues(defaults.unknown)}, which no TextureFactory knows — left out`,
        ),
      });
    }
    for (const [id, checked] of items) {
      if ('refused' in checked) {
        reportError(this, {source: 'parse', id, error: checked.refused.error});
        continue;
      }
      for (const note of checked.notes) {
        reportError(this, {source: 'parse', id, error: note});
      }
    }
  }

  // the image source and the atlas adapter pick of this store, for a resource that has none of its
  // own: a resource built by a parse() gets them as it joins, one handed to a subscription as well
  #equip(resource: AnyTextureResource): void {
    resource[imageSource] ??= this.#imageSource;
    if (resource.type === 'atlas') resource[atlasAdapterPicker] ??= this.#pickAtlasAdapter;
  }

  // A resource built by this parse joins the store
  #adopt(id: string, resource: AnyTextureResource): void {
    // the image source goes in before anything can run the image effect: its first run
    // fetches the image, with or without a factory, and an image source set afterwards
    // would miss that fetch
    this.#equip(resource);
    resource.textureFactory = this.#textureFactory.value;
    // A resource disposed directly leaves the store, so that the next parse() naming its id
    // builds a new one instead of writing into a resource that answers nothing any more. At
    // Priority.Max the map is clean before the followers of on() and getAsync() hear the
    // dispose and follow the id anew. clearUnused() and evictMissing take the resource out
    // before they dispose it, and dispose() of the store sets #disposed first: this listener
    // finds nothing to do then
    once(resource, TextureResourceEvents.Dispose, Priority.Max, () => {
      if (!this.#disposed && this.#resources.get(id) === resource) this.#resources.delete(id);
    });
  }

  // the refusals of this parse whose id carries no resource now: a refused item leaves a resource
  // that already carries its id standing, and a later direct dispose of that one gives no reason
  #refusalsWithoutResource({items}: CheckedCatalog): Map<string, ItemRefusal> {
    const refusals = new Map<string, ItemRefusal>();
    for (const [id, checked] of items) {
      if ('refused' in checked && !this.#resources.has(id)) refusals.set(id, checked.refused);
    }
    return refusals;
  }

  // Disposes and removes every resource this run did not touch whose refCount is 0. The set comes
  // from the resources this run touched, not from the data keys: an item that names no source or
  // carries a field of the wrong type builds no resource, yet leaves an existing one in place —
  // and that one is in `updatedResources`
  #evictMissing(updatedResources: readonly AnyTextureResource[]): void {
    const keep = new Set(updatedResources.map((resource) => resource.id));
    for (const [id, resource] of this.#resources) {
      if (keep.has(id) || resource.refCount > 0) continue;
      // removed before it is disposed: a dispose listener that throws leaves no disposed
      // resource behind in the store, and the throw goes out as an error of this parse
      this.#resources.delete(id);
      try {
        resource.dispose();
      } catch (error) {
        reportError(this, {source: 'parse', id, error});
      }
    }
  }

  /**
   * Subscribe to the given subtype(s) of the resource `id`, for as long as the returned
   * function is not called. The callback fires whenever the value — or, for several
   * subtypes, every value of the tuple — is there. On a store without a renderer, `texture`
   * waits until one is set, and the first call of this store that waits so writes a warning
   * to the console.
   *
   * Only values that are there are delivered: a subtype that is cleared and announces it
   * does not reach the callback, and for several subtypes the callback waits until every
   * one of them has a value again. {@link TextureStore.getAsync} inherits this, so it
   * cannot resolve with an `undefined` where its type promises a value.
   *
   * For several subtypes the callback is called once per tuple, not once per event: values
   * that belong together change in one go, and the events announcing them arrive one after
   * the other. A tuple in which every value is the one the last call already carried is not
   * delivered a second time.
   *
   * A resource that is disposed directly leaves the store, and the subscription follows the
   * resource the next `parse()` builds under the id. A subtype the type of the resource never
   * builds is reported once on the console.
   *
   * On a disposed store this does nothing: the callback is never called, and the returned
   * unsubscribe function has nothing to take back.
   */
  on<const T extends TextureResourceSubType | readonly TextureResourceSubType[]>(
    id: string,
    type: T,
    callback: (val: MapSubTypes<T>) => void,
  ): () => void {
    return this.#subscriptions.subscribe<MapSubTypes<T>>(
      id,
      type,
      (value) => callback(value),
      true,
      `on(${describeValue(id)}, ${describeValue(type)})`,
    );
  }

  /**
   * Resolve with the value (or tuple of values) of the given subtype(s) as soon as the
   * resource `id` has them. On a store without a renderer, `texture` waits until one is set, and
   * the first call of this store that waits so writes a warning to the console.
   *
   * A promise still pending when {@link TextureStore.dispose} runs is rejected, and a
   * call on a store that is already disposed is rejected right away. An id that is
   * still missing once the first `parse()` has gone by is rejected with the same error
   * {@link TextureStore.whenResource} throws, instead of waiting for a later `parse()`. For an id
   * whose item the last `parse()` refused, that error says why and carries the error of the
   * `error` event of that item as its `cause`.
   *
   * It is rejected as well when the resource reports a failure that keeps a value it asks
   * for from arriving: an image that does not load, an atlas json that cannot be fetched or
   * read or that names no image, a texture that cannot be built — and, for `tileSet`,
   * `atlas` and `frameBasedAnimations`, tile set options that `TileSet` refuses or an atlas
   * json that its atlas adapter cannot read. A failure reported before the call counts as
   * well, until a change of what the failed step reads — its url, its options, the texture
   * classes, the renderer — sends that step off again, or an `atlasJson` written to the
   * resource takes the place of one that could not be fetched or is still being fetched. The
   * error names the step and the url, and carries what the resource reported as its `cause`.
   * An animation entry that is skipped does not reject, and neither does a subscriber of the
   * resource that throws: the value it was handed is there.
   *
   * It is rejected for a subtype the resource can never build, too: by its type — an `image`
   * builds `imageCoords` and `texture` alone, an `atlas` builds no `tileSet` — or because it
   * carries no animation data and its atlas adapter reads no animations out of its json. And it is
   * rejected when the resource it waits on is disposed directly.
   *
   * The value is borrowed: the promise gives its hold on the resource back as it settles, so
   * `clearUnused()`, `parse({evictMissing: true})` and a change of the renderer or of the texture
   * classes may release it while it sits in a material. {@link TextureStore.acquireAsync} holds it.
   */
  getAsync<const T extends TextureResourceSubType | readonly TextureResourceSubType[]>(
    id: string,
    type: T,
    options?: {signal?: AbortSignal},
  ): Promise<MapSubTypes<T>> {
    return this.#subscriptions.getOnce<MapSubTypes<T>, false>('getAsync', id, type, options, false);
  }

  /**
   * Resolve as {@link TextureStore.getAsync} does, with a {@link TextureStoreLease}: the value
   * (or tuple of values) of the given subtype(s), and a hold on the resource it came from until
   * `release()` is called. While it is held, {@link TextureStore.clearUnused} and
   * `parse({evictMissing: true})` leave the resource standing. On a store without a renderer,
   * `texture` waits until one is set, and the first call of this store that waits so writes a
   * warning to the console.
   *
   * The resource is held, not the value: a new renderer, other texture classes or another image
   * make it build a new texture and release the old one. Whoever wants to follow that subscribes
   * with {@link TextureStore.on}. {@link TextureStore.dispose} releases everything, held resources
   * among it; a `release()` afterwards does no harm.
   *
   * It is rejected where `getAsync()` is rejected — on a disposed store, for an id that is missing,
   * on an abort, on a failure of the resource, for a subtype the resource never builds and for a
   * resource disposed while it waits —, and its messages name `acquireAsync()`.
   */
  acquireAsync<const T extends TextureResourceSubType | readonly TextureResourceSubType[]>(
    id: string,
    type: T,
    options?: {signal?: AbortSignal},
  ): Promise<TextureStoreLease<MapSubTypes<T>>> {
    return this.#subscriptions.getOnce<MapSubTypes<T>, true>('acquireAsync', id, type, options, true);
  }

  /**
   * Dispose all resources whose `refCount` is 0 and remove them from the store.
   * Returns the number of resources that were cleared.
   *
   * A listener of the `dispose` event of a resource that throws holds up none of the others:
   * every unused resource is disposed and removed, and the throw goes on to the caller
   * afterwards — several as an `AggregateError`.
   *
   * On a disposed store this does nothing and answers 0.
   */
  clearUnused(): number {
    let removed = 0;
    const errors: unknown[] = [];
    for (const [id, resource] of this.#resources) {
      if (resource.refCount <= 0) {
        // removed before it is disposed: a dispose listener that throws leaves no disposed
        // resource behind in the store and keeps the others from nothing
        this.#resources.delete(id);
        removed++;
        try {
          resource.dispose();
        } catch (error) {
          errors.push(error);
        }
      }
    }
    throwCollected(errors, 'TextureStore#clearUnused(): listeners of the dispose events of the resources it cleared threw');
    return removed;
  }

  /**
   * Release this store and every resource it holds.
   *
   * Every promise handed out by {@link TextureStore.getAsync},
   * {@link TextureStore.acquireAsync}, {@link TextureStore.whenReady} and
   * {@link TextureStore.whenResource} that is still pending is rejected. So is every
   * {@link TextureStore.loadAsync} still under way — one whose parse has begun is done and
   * resolves —, and its fetch is aborted: once this call returns, no catalog fetch of this store
   * runs any more. The renderer belongs to whoever handed it in and is not disposed. A second call
   * does nothing.
   *
   * The dispose event is the last event this store emits. Afterwards
   * {@link TextureStore.renderer} and {@link TextureStore.textureFactory} answer
   * `undefined`, {@link TextureStore.loadAsync} rejects right away and fetches nothing, and
   * {@link TextureStore.parse}, {@link TextureStore.on}, {@link TextureStore.onResource},
   * {@link TextureStore.registerAtlasAdapter} and a write to `renderer` do nothing, and
   * {@link TextureStore.clearUnused} answers 0. {@link TextureStore.defaultTextureClasses} keeps its
   * last value.
   *
   * A listener of the `dispose` event of this store or of one of its resources that throws does
   * not hold up the teardown: every pending promise is rejected, every resource is disposed,
   * and the throw goes on to the caller afterwards — several as an `AggregateError`.
   */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;

    // the listeners are still attached here: this event is what tells them to let go,
    // and off(this) below is what makes it the last event this store ever emits — the
    // clean-up underneath gives the renderer up, and the change bridge would otherwise
    // follow the dispose event with a rendererChanged. A listener that throws does not hold up
    // the teardown: its error waits until the store is down, so a caller that catches it holds
    // a disposed store, not half of one
    const errors: unknown[] = [];
    try {
      emitStrict(this, OnDispose);
    } catch (error) {
      errors.push(error);
    }
    off(this);

    // before the resources go: no catalog fetch of this store outlives this call, and no
    // loadAsync() is left waiting for one
    this.#disposal.abort();

    for (const resource of this.#resources.values()) {
      try {
        resource.dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    this.#resources.clear();
    this.#imageSource.clear();
    this.#refusedItems.clear();

    this.#renderer.set(undefined);
    SignalGroup.delete(this);

    throwCollected(errors, 'TextureStore#dispose(): listeners of the dispose events of the store and of its resources threw');
  }
}
