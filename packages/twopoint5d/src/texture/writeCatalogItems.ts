// What `TextureStore#parse()` does with a catalog it has checked: every item is written into the
// resource that carries its id, or builds that resource, all in one `batch()`.

import {batch} from '@spearwolf/signalize';
import {describeValue} from '../utils/describeValue.js';
import {expectDefined} from '../utils/expectDefined.js';
import type {AtlasAdapter, AtlasAdapterEntry} from './atlasAdapters.js';
import {resolveRelativeUrl} from './resolveRelativeUrl.js';
import type {TextureOptionClasses} from './TextureFactory.js';
import {type AnyTextureResource, TextureResource, type TextureResourceType} from './TextureResource.js';
import type {TextureResourceData, TextureStoreData} from './types.js';

// Why the last parse() built no resource for an item: `phrase` is the text behind `item "<id>"`, and
// `error` the error its parse error went out with
// @internal
export interface ItemRefusal {
  readonly phrase: string;
  readonly error: Error;
}

// What the private `#checkItems()` of `TextureStore` makes of an item: why it builds nothing, or the
// type it builds, the known classes of its `texture` (`undefined` without one) and every parse error it
// builds with, in the order they go out
// @internal
export type CheckedItem =
  | {readonly refused: ItemRefusal}
  | {readonly type: TextureResourceType; readonly classes: TextureOptionClasses[] | undefined; readonly notes: readonly Error[]};

// What the private `#checkItems()` of `TextureStore` makes of a catalog; `items` in the order of
// `Object.entries(data.items)`
// @internal
export interface CheckedCatalog {
  readonly defaults: {known: TextureOptionClasses[]; unknown: unknown[]} | undefined;
  readonly items: ReadonlyMap<string, CheckedItem>;
}

// The store defaults come first and an item's own classes last: two equally broad
// classes writing the same option are decided by their order, so the item has the
// last word. A duplicate keeps its last position for the same reason.
const joinTextureClasses = (...classes: Array<TextureOptionClasses[] | undefined>): TextureOptionClasses[] | undefined => {
  const all = classes.filter((c) => c != null);
  if (all.length) {
    const flat = all.flat();
    return flat.filter((className, index) => flat.lastIndexOf(className) === index);
  }
  return undefined;
};

// the adapter an item names, by its name; the names are checked before parse() writes anything
const namedAtlasAdapter = (entries: readonly AtlasAdapterEntry[], name: string | undefined): AtlasAdapter | undefined =>
  name === undefined ? undefined : entries.find((entry) => entry.name === name)?.adapter;

/** What writing the items of one `parse()` takes from the store it writes into. @internal */
export interface CatalogWrite {
  /** The resources of the store by id: a resource built here is adopted and set into it. */
  readonly resources: Map<string, AnyTextureResource>;
  /** The texture classes of the store, which come ahead of the classes of each item. */
  readonly defaultTextureClasses: TextureOptionClasses[];
  /** The atlas adapters of the store, for an item that names one. */
  readonly atlasAdapters: readonly AtlasAdapterEntry[];
  /** The url the relative urls of the items are resolved against, `undefined` for none. */
  readonly baseUrl: string | URL | undefined;
  /** Takes a resource this parse built into the store, before it is set into `resources`. */
  adopt(id: string, resource: AnyTextureResource): void;
}

// Writes every item into its resource, or builds the resource, all in one batch, and answers the
// resources this run touched in the order of the data — a refused item whose id carries a
// resource among them, so that it is announced and stays out of `evictMissing`. A subscriber of a
// resource that throws while the batch flushes is answered as `publishError`, not thrown
// @internal
export function writeCatalogItems(
  data: TextureStoreData,
  {items}: CheckedCatalog,
  write: CatalogWrite,
): {updatedResources: AnyTextureResource[]; publishError: {error: unknown} | undefined} {
  const updatedResources: AnyTextureResource[] = [];
  let publishError: {error: unknown} | undefined;
  let written = false;

  try {
    batch(() => {
      for (const [id, item] of Object.entries(data.items)) {
        const checked = expectDefined(items.get(id), `the checked item ${describeValue(id)}`);
        const existing = write.resources.get(id);

        // the fields of a refused item are never read: `tileSet: 5` would pass for a tile set.
        // A resource that already carries its id is announced all the same and stays out of
        // `evictMissing`
        if ('refused' in checked) {
          if (existing) updatedResources.push(existing);
          continue;
        }

        const textureClasses = joinTextureClasses(write.defaultTextureClasses, checked.classes);
        const resource = writeItem(id, item, existing, textureClasses, write);
        if (resource) {
          if (!write.resources.has(id)) write.adopt(id, resource);
          write.resources.set(id, resource);
          updatedResources.push(resource);
        }
      }
      written = true;
    });
  } catch (error) {
    // a throw of the loop is no throw of a subscriber: the items after it were never written,
    // and ready and evictMissing must not go out as if they were
    if (!written) throw error;
    // Safe to catch: the nested batch() calls of the items do not flush, so the throw comes out of
    // the flush of this outer one, after the loop has written every item. signalize isolates the
    // throw of each effect, runs all the others and throws one at the end, several as an
    // AggregateError — every subscriber has heard its value. The caught value goes out unchanged,
    // as TextureResource keeps it with its own publishError, and without an id: the flush ties
    // the throw to no item
    publishError = {error};
  }

  return {updatedResources, publishError};
}

// The values of one item written into the resource that carries its id, or a resource built from them. A
// resource that carries the id has the type the item asks for: the private `#checkItems()` of
// `TextureStore` refused the parse otherwise, so narrowing by `type` picks the branch of the item
function writeItem(
  id: string,
  item: TextureResourceData,
  existing: AnyTextureResource | undefined,
  textureClasses: TextureOptionClasses[] | undefined,
  write: CatalogWrite,
): AnyTextureResource | undefined {
  const resolve = (url: string | undefined) => (url === undefined ? undefined : resolveRelativeUrl(url, write.baseUrl));

  if (item.tileSet) {
    if (existing?.type === 'tileset') {
      batch(() => {
        existing.imageUrl = resolve(item.imageUrl);
        existing.tileSetOptions = item.tileSet;
        existing.textureClasses = textureClasses;
        existing.frameBasedAnimationsData = item.frameBasedAnimations;
      });
      return existing;
    }
    return TextureResource.fromTileSet(id, resolve(item.imageUrl), item.tileSet, textureClasses, item.frameBasedAnimations);
  }
  if (item.atlasUrl) {
    if (existing?.type === 'atlas') {
      batch(() => {
        existing.atlasAdapter = namedAtlasAdapter(write.atlasAdapters, item.atlasAdapter);
        existing.atlasUrl = resolve(item.atlasUrl);
        existing.overrideImageUrl = resolve(item.overrideImageUrl);
        existing.textureClasses = textureClasses;
        existing.frameBasedAnimationsData = item.frameBasedAnimations;
        existing.playback = item.playback;
      });
      return existing;
    }
    const created = TextureResource.fromAtlas(
      id,
      resolveRelativeUrl(item.atlasUrl, write.baseUrl),
      resolve(item.overrideImageUrl),
      textureClasses,
      item.frameBasedAnimations,
    );
    created.atlasAdapter = namedAtlasAdapter(write.atlasAdapters, item.atlasAdapter);
    created.playback = item.playback;
    return created;
  }
  if (item.imageUrl) {
    if (existing?.type === 'image') {
      batch(() => {
        existing.imageUrl = resolve(item.imageUrl);
        existing.textureClasses = textureClasses;
      });
      return existing;
    }
    return TextureResource.fromImage(id, resolveRelativeUrl(item.imageUrl, write.baseUrl), textureClasses);
  }
  return undefined;
}
