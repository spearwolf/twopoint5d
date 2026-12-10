---
id: texture-store
title: The texture store — a catalog of images, tile sets and atlases
topic: textures
since: 0.15.0
exports:
  - TextureStore
  - TextureStoreData
  - TextureResourceData
  - TextureStoreParseOptions
  - TextureStoreLoadOptions
  - TextureStoreLease
  - TextureStoreEvents
  - TextureStoreErrorEvent
  - TextureResourceSubType
  - TextureResourceSubtypes
  - TextureResourceSubTypeMap
  - AnyTextureResource
  - FrameBasedAnimationsData
  - FrameBasedAnimationsDataByAtlas
  - FrameBasedAnimationsDataByTileCount
  - FrameBasedAnimationsDataByTileIds
  - FrameBasedAnimationsDataMap
assets: [single-image, sprite-sheet-grid, texturepacker-atlas, aseprite-export]
builds: [adventure-escape-room]
demos: [first-sprite, platformer, sine-scroller, animated-sprites]
guide:
  - textures.md#quick-start
  - textures.md#texturestore-a-catalog-of-resources
  - textures.md#the-catalog
  - textures.md#loading-a-catalog
  - textures.md#the-renderer
  - textures.md#preloading
  - textures.md#getting-values-out
  - textures.md#who-owns-the-texture
  - textures.md#reloading-and-swapping
  - textures.md#errors
  - textures.md#events-of-the-store
  - textures.md#disposing-the-store
combinesWith:
  - id: texture-classes
    why: "The `defaultTextureClasses` of the catalog and the `texture` of each item: the json that names an image also says how it is read — `nearest` for the pixel art, `repeat` for the floor."
  - id: aseprite-sheets
    why: An Aseprite json named as an atlas item is read by its `meta.app`, and its frame tags arrive as the animations of the item without a word of configuration.
  - id: frame-based-animations
    why: "The `frameBasedAnimations` of an item build animations over the tiles of a tile set or the frames of an atlas, and a catalog parsed again rebuilds them."
  - id: sprite-presets
    why: "`getAsync(id, ['atlas', 'texture'])` hands out the frames for `setFrame()` of a `TexturedSpriteKind` and the `colorMap` of its mesh."
  - id: stage-art
    why: "An art on a `{store, id}` source holds its item through `acquireAsync()`: `clearUnused()` leaves the sheet standing while the art draws it, and the art's `dispose()` lets go of it."
  - id: texture-resource
    why: "A tile set item without an `imageUrl` is a placeholder the store builds all the same: a `getAsync(id, 'tileSet')` waits until the image is written to its resource — the tiles of a level picked at run time."
  - id: texturepacker-atlas
    why: "A TexturePacker json carries no animations; on its atlas item `frameBasedAnimations` name them by a `frameNameQuery` over the frame names, and `overrideImageUrl` loads a recoloured copy of the same pack."
  - id: tile-sets
    why: "A grid sheet without a json is an item with a `tileSet` — `tileWidth`, `tileHeight`, margin and spacing —, and its `frameBasedAnimations` name a walk cycle by `firstTileId` and `tileCount`."
  - id: tile-map
    why: "The texture of a map's tile set belongs to the store that loaded it: the map, its renderer and its mesh release their own parts, and the store's `dispose()` releases the sheet."
variants:
  - name: A catalog next to its images
    description: "`store.loadAsync()` fetches the json and resolves the urls of its items against it."
    demo: first-sprite
  - name: A catalog in the code
    description: "`store.parse()` takes a catalog bundled with the code, the urls resolved against a `baseUrl`."
    demo: platformer
  - name: A strict load
    description: "The static `TextureStore.loadAsync()` rejects on every problem of the catalog — a typo fails at the load, not at the first `getAsync()`; a tile set item without an `imageUrl`, a placeholder, loads."
  - name: Following a value
    description: "`store.on()` hears the current values and every new one: a new renderer, other texture classes, another image."
  - name: Holding and releasing
    description: "`acquireAsync()` holds a resource by a lease; `clearUnused()`, or `parse()` with `evictMissing: true`, releases what nobody holds."
---

A `TextureStore` reads a catalog — a json of named items, each an image, a tile set or a texture
atlas — and builds what each item names: the texture, read with the texture classes of the item,
and the tile set, the atlas and the animations that come with it. Every image is fetched once,
however many items name it; the store owns the textures, hands them out to borrow, follows changes
to every subscriber, and releases them all with `dispose()`.

## Good for

- The art of a game in one json: plain images, grid sheets, TexturePacker and Aseprite atlases with
  their animations, each named once and read as its item says.
- Levels or rooms that come and go: the textures of those left behind released by `clearUnused()`,
  or by a catalog parsed again with `evictMissing: true`.
- Art swapped while the game runs — a recoloured sheet, a reloaded image — reaching every material
  that follows the item.
- Images on their way while the renderer is still being set up: the store loads, cuts and parses
  without one, and only the textures wait.

## Not for

- One texture you build, own and dispose yourself: [The texture factory](texture-factory.md).
- One image, tile set or atlas outside any catalog: [A texture resource on its
  own](texture-resource.md).
- Images that exist only at run time — labels, counters, an avatar from a url: [Atlases built at
  run time](dynamic-atlas.md).
- Animations named by a pattern out of a source you do not trust: a `frameNameQuery` is compiled
  into a `RegExp`, and one that backtracks stalls the page — build those animations in code with
  [Frame-based animations](../animation/frame-based-animations.md).

## Saves you from

An image cache that fetches each file once, the urls of a catalog resolved against its own url, a
reference count per resource that releases what nobody holds, the textures of every subscriber built
anew after a new renderer or other texture classes, and readers of grid sheets, TexturePacker and
Aseprite jsons behind one `getAsync()`.
