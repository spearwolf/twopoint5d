// The keys and types through which modules of `src/texture/` reach the parts of a `TextureResource`
// or a `TextureAtlas` that belong to them and not to their callers: the store, the classes of the
// three shapes of resource, and the atlases. This module is not in `public-api.ts`, so that nobody
// outside `src/texture/` can name them.

import type {TextureResourceErrorEvent} from './TextureResource.js';

/**
 * One image lent out by a {@link TextureImageSource}: the promise of the image, and the
 * way to give it back. `TextureResource` takes one per run of its image effect and gives it
 * back in the cleanup of that run.
 */
export interface ImageLease {
  readonly image: Promise<HTMLImageElement>;
  // gives the image back; a second call does nothing
  release(): void;
}

/**
 * Where a `TextureResource` fetches its image from. `TextureStore` injects its shared,
 * de-duplicating image cache through {@link imageSource}.
 */
export interface TextureImageSource {
  acquire(url: string): ImageLease;
}

/**
 * The part of the payloads of the `error` events of a `TextureResource` that keeps a value from
 * arriving, as the resource records it. `TextureStore#getAsync()` reads it through {@link loadFailureFor}.
 */
export type TextureResourceLoadFailure = Exclude<TextureResourceErrorEvent, {source: 'frameBasedAnimations'}>;

/** The method of a `TextureResource` through which `TextureStore` changes its `refCount`. */
export const changeRefCount: unique symbol = Symbol('TextureResource.changeRefCount');

/** The field of a `TextureResource` into which `TextureStore` injects its image cache. */
export const imageSource: unique symbol = Symbol('TextureResource.imageSource');

/**
 * The method of a `TextureResource` that answers with the failure that keeps one of the
 * given subtypes from arriving, if there is one. `TextureStore#getAsync()` asks it.
 */
export const loadFailureFor: unique symbol = Symbol('TextureResource.loadFailureFor');

/**
 * The method of a `TextureResource` that answers which of the given subtypes it never builds: by
 * its type alone, or — asked about `'now'` — also by the data it carries now. `TextureStore#getAsync()`
 * rejects on them, and `TextureStore#on()` warns about the ones its type rules out.
 */
export const subTypesOutOfReach: unique symbol = Symbol('TextureResource.subTypesOutOfReach');

/**
 * The field of a `TextureResource` into which `TextureStore` injects the way it picks an atlas
 * adapter for a json by its `meta.app`: the registry of the store. A resource on its own picks
 * among the built-in adapters.
 */
export const atlasAdapterPicker: unique symbol = Symbol('TextureResource.atlasAdapterPicker');

/**
 * The field of a `TextureResource` that holds what the class of its shape reaches of the base: the
 * signals its inputs and effects read and write, and its part of the load bookkeeping. The base
 * builds it in its constructor.
 */
export const shapeContext: unique symbol = Symbol('TextureResource.shapeContext');

/**
 * The method of a `TextureAtlas` that lets go of a frame name: the name leaves the name map and the
 * name list, and the frame stays at its id, but leaves the random draws of the atlas and a selection
 * of every frame. `DynamicAtlas#remove()` calls it, so that a removed name can be added again.
 */
export const forgetFrameName: unique symbol = Symbol('TextureAtlas.forgetFrameName');

/**
 * The method of a `TextureAtlas` that answers the ids of its frames that {@link forgetFrameName} has
 * not let go of, ascending — its own array, not a copy. `selectAtlasFrames()` takes them for a
 * selection of every frame.
 */
export const liveFrameIds: unique symbol = Symbol('TextureAtlas.liveFrameIds');
