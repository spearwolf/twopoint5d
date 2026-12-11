import type {Texture} from 'three/webgpu';

import type {DynamicAtlas} from '../texture/DynamicAtlas.js';
import type {TextureAtlas} from '../texture/TextureAtlas.js';
import type {TextureStore, TextureStoreLease} from '../texture/TextureStore.js';
import {describeValue} from '../utils/describeValue.js';
import {
  type FilesSource,
  isAtlasSource,
  isFilesSource,
  isPromiseSource,
  isStoreSource,
  SHAPES,
  type StageArtOptions,
  type StageArtSource,
} from './artOptions.js';
import {
  type ArtLayerDef,
  type ArtRead,
  checkLayerDefs,
  layerFileName,
  readAtlasSource,
  readLayerFiles,
  readLooseLayers,
  type StageArtProblem,
} from './artSources.js';
import {LayerFilesLoad, messageOf} from './loadLayerFiles.js';

/** What an {@link ArtSourceLoad} hands its art, and asks of it. */
export interface ArtSourceHost {
  /** Whether the art is disposed: a load or a value of the store item that lands afterwards is dropped. */
  isDisposed(): boolean;
  /** The first load: what the source holds, and its texture — `undefined` for files of which none is drawn. */
  adopt(read: ArtRead, texture: Texture | undefined): void;
  /** The source failed as a whole: `problems` — what the read found before — go first, then one problem says why. */
  fail(reason: string, problems?: readonly StageArtProblem[]): void;
  /** A new atlas of the store item, read; throws where the art cannot take it, and keeps what it showed. */
  reread(read: ArtRead): void;
  /** A new atlas the art could not read: one problem of the source takes the place of the list. */
  reloadFailed(reason: string): void;
  /** A new texture of the store item. */
  takeTexture(texture: Texture): void;
}

/** Reads an atlas source with the options of an art: loose layers by their definitions, else by `only` and `layers`. */
export function readArtAtlas(
  subject: string,
  options: StageArtOptions,
  source: {atlas: TextureAtlas<unknown>; layers?: readonly ArtLayerDef[]},
): ArtRead {
  if (source.layers !== undefined) return {canvas: undefined, ...readLooseLayers(subject, source.atlas, source.layers)};
  const {only, layers} = options;
  return readAtlasSource(subject, source.atlas, {only, layers});
}

/**
 * The load of a source an art does not hold at once — a promise of a source, a store item, a list of
 * layer files —, and the following of a store item once it has loaded (stage-art-layers.md §5.5). It
 * hands its art what it reads through an {@link ArtSourceHost}; layers, poses and mesh stay the art's.
 *
 * It holds the lease of a store item until the subscription holds the item, the subscription, a load of
 * files on its way and the `DynamicAtlas` that load packed them into, and releases all of it in
 * {@link dispose}.
 */
export class ArtSourceLoad {
  readonly #subject: string;
  readonly #options: StageArtOptions;
  readonly #host: ArtSourceHost;
  // the lease of a store item from its first value until the following of the item holds it
  #lease: TextureStoreLease<unknown> | undefined;
  // the end of the following of a store item, and the atlas, loose layers and texture it delivered last
  #unfollow: (() => void) | undefined;
  #followedAtlas: TextureAtlas<unknown> | undefined;
  #followedLoose: readonly ArtLayerDef[] | undefined;
  #followedTexture: Texture | undefined;
  // the load of the files of a files source while it is on its way, and the atlas it packed them into
  #filesLoad: LayerFilesLoad | undefined;
  #filesAtlas: DynamicAtlas | undefined;

  constructor(subject: string, options: StageArtOptions, host: ArtSourceHost) {
    this.#subject = subject;
    this.#options = options;
    this.#host = host;
  }

  /** Runs the load of `source`; it never rejects — what goes wrong past its checks is a failure of the source. */
  start(source: StageArtSource | Promise<StageArtSource>): void {
    // loaded never rejects: what goes wrong past the checks of #load() is a problem of the source as well
    void this.#load(source).catch((error: unknown) => this.#host.fail(`the art could not read its source: ${messageOf(error)}`));
  }

  /** Ends the following of a store item, releases a lease still held, drops a load of files on its way and disposes the atlas it packed them into. A second call does nothing. */
  dispose(): void {
    this.#unfollow?.();
    this.#unfollow = undefined;
    this.#lease?.release();
    this.#lease = undefined;
    this.#filesLoad?.drop();
    this.#filesLoad = undefined;
    this.#filesAtlas?.dispose();
    this.#filesAtlas = undefined;
  }

  async #load(source: StageArtSource | Promise<StageArtSource>): Promise<void> {
    let resolved: unknown = source;
    if (isPromiseSource(source)) {
      try {
        resolved = await source;
      } catch (error) {
        if (!this.#host.isDisposed()) this.#host.fail(`the source did not load: ${messageOf(error)}`);
        return;
      }
      if (this.#host.isDisposed()) return;
    }

    if (isFilesSource(resolved)) {
      await this.#loadFiles(resolved);
      return;
    }
    if (!isStoreSource(resolved) && !isAtlasSource(resolved)) {
      this.#host.fail(`the source the promise resolved with is none of the shapes ${SHAPES}: ${describeValue(resolved)}`);
      return;
    }
    // a source handed in directly was refused this by the constructor of the art already
    if (resolved.layers !== undefined && (this.#options.only !== undefined || this.#options.layers !== undefined)) {
      this.#host.fail('the source the promise resolved with names loose layers, and the options name only or layers');
      return;
    }
    if (isStoreSource(resolved)) {
      const {store, id} = resolved;
      // the loose layers as they are now, checked and in a copy of the load's own: the await below and
      // every reload read the copy, and a change to the caller's list reaches neither; a refusal lands in
      // the catch of start(), as one of readLooseLayers() would
      if (resolved.layers !== undefined) checkLayerDefs(this.#subject, resolved.layers);
      const layers = resolved.layers === undefined ? undefined : structuredClone(resolved.layers);
      let lease: TextureStoreLease<[TextureAtlas<unknown>, Texture]>;
      try {
        lease = await store.acquireAsync(id, ['atlas', 'texture']);
      } catch (error) {
        if (!this.#host.isDisposed()) this.#host.fail(`the store item ${describeValue(id)} did not load: ${messageOf(error)}`);
        return;
      }
      if (this.#host.isDisposed()) {
        lease.release();
        return;
      }
      this.#lease = lease;
      const [atlas, texture] = lease.value;
      this.#host.adopt(readArtAtlas(this.#subject, this.#options, {atlas, layers}), texture);
      this.#follow(store, id, atlas, layers, texture);
      return;
    }
    const {atlas, texture, layers} = resolved;
    this.#host.adopt(readArtAtlas(this.#subject, this.#options, {atlas, layers}), texture);
  }

  // follows the store item the art loaded from (stage-art-layers.md §5.5): a new atlas — a sheet
  // exported anew and parsed again — or a new texture reaches the running art. The subscription holds
  // the item as the lease did, which goes once it is in place; on() hands over the values it has at
  // once, which the art has already
  #follow(
    store: TextureStore,
    id: string,
    atlas: TextureAtlas<unknown>,
    loose: readonly ArtLayerDef[] | undefined,
    texture: Texture,
  ): void {
    this.#followedAtlas = atlas;
    this.#followedLoose = loose;
    this.#followedTexture = texture;
    this.#unfollow = store.on(id, ['atlas', 'texture'], ([nextAtlas, nextTexture]) => this.#reload(nextAtlas, nextTexture));
    this.#lease?.release();
    this.#lease = undefined;
  }

  // a value of the store item the art follows: a new atlas is read again with the options of the art,
  // and the layers of the first load take what it says of them; a new texture alone is swapped in
  #reload(atlas: TextureAtlas<unknown>, texture: Texture): void {
    // dispose() ended the following; a value that still comes is dropped
    if (this.#host.isDisposed()) return;
    if (atlas !== this.#followedAtlas) {
      try {
        this.#host.reread(readArtAtlas(this.#subject, this.#options, {atlas, layers: this.#followedLoose}));
      } catch (error) {
        // the art keeps what it showed — its layers, their frames and the texture — until a value it can read
        // comes; a texture of the new image under the frames of the old atlas would draw the wrong pictures
        this.#host.reloadFailed(`the art could not read its reloaded source, and keeps what it showed: ${messageOf(error)}`);
        return;
      }
      this.#followedAtlas = atlas;
    }
    if (texture !== this.#followedTexture) {
      this.#followedTexture = texture;
      this.#host.takeTexture(texture);
    }
  }

  // the files of a files source, loaded, trimmed and packed into an atlas of the art's own
  // (stage-art-layers.md §4.2, §5.1). A set of pictures too large for one atlas fails the source as a
  // whole: the load cannot refuse it to the caller, so it is the problem of the source the refusal
  // would have been
  async #loadFiles({files, baseUrl, filter}: FilesSource): Promise<void> {
    // the list as it is now: for a source handed in directly this runs within the constructor of the
    // art, up to the await below, so a later change to the caller's list reaches no load
    const list = [...files];
    const load = new LayerFilesLoad();
    this.#filesLoad = load;
    const outcome = await load.run(list, baseUrl, this.#options.renderer, filter);
    this.#filesLoad = undefined;
    // dropped by dispose(), which closed its bitmaps
    if (outcome === undefined) return;
    if (this.#host.isDisposed()) {
      outcome.atlas?.dispose();
      return;
    }
    // the load holds the atlas from here on: dispose() releases it, whatever reading the files below does
    this.#filesAtlas = outcome.atlas;
    const {only, layers} = this.#options;
    const read = readLayerFiles(this.#subject, list.map(layerFileName), outcome.results, outcome.canvas, {only, layers});
    if (outcome.refusal !== undefined) {
      this.#host.fail(outcome.refusal, read.problems);
      return;
    }
    this.#host.adopt(read, outcome.atlas?.texture);
  }
}
