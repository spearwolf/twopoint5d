---
id: atlas-adapters
title: Atlas adapters — the readers of a store's atlas items
topic: textures
since: 0.24.0
exports: [AtlasAdapter, AtlasAdapterOptions, AtlasAdapterResult, texturePackerAtlasAdapter, asepriteAtlasAdapter]
demos: [platformer, stage-art-aseprite]
guide:
  - textures.md#atlas-adapters-of-ones-own
  - textures.md#the-catalog
  - sprites.md#aseprite-sheets
combinesWith:
  - id: frame-based-animations
    why: "An adapter that answers `animations` beside the atlas brings the animations of its format to the item, as the Aseprite adapter does with the tags."
  - id: stage-art
    why: "`atlasAdapter: 'aseprite'` on the item of a sheet split by layers hands stage art an atlas `AsepriteJson.parse()` filled, out of which a `StageArt` reads the layers, the stack, the pivots, the depths and the tags."
variants:
  - name: Picked by the json
    description: "Without an `atlasAdapter` the store picks the adapter whose `app` matches `meta.app`, else `'texturepacker'`."
    demo: platformer
  - name: Named by the item
    description: "`atlasAdapter: 'aseprite'` on the item reads the json with that adapter, whatever its `meta.app`."
    demo: stage-art-aseprite
  - name: A reader of one's own
    description: "`store.registerAtlasAdapter()` before the catalog that names it is parsed."
---

A `TextureStore` reads the json of an atlas item through an atlas adapter: the one the item names,
else the one whose `app` matches `meta.app` of the json, else `'texturepacker'`. Every store knows
`'texturepacker'` — frames, no animations — and `'aseprite'` — frames and the tags as animations.
An adapter of one's own — a function that reads the json into an atlas and, where the format has
them, animations — is registered under a name and brings another packer into the store.

## Good for

- A packer or a tool of one's own that writes the envelope the three packers share — `frames`,
  `meta.size`, `meta.image` — with a `meta.app` of its own.
- Animations out of the json of such a format, handed to the item beside the atlas.
- An Aseprite json that the store is to read as one, named outright by the item.

## Not for

- Writing an adapter for a TexturePacker, free-tex-packer or Aseprite json: the built-in adapters
  read them, picked by `meta.app` — [TexturePacker atlases](texturepacker-atlas.md), [Aseprite
  sheets](aseprite-sheets.md).
- A json of another shape: the resource reads `meta.image` and `meta.size` before any adapter runs,
  so convert the format to the envelope first.
- An atlas read outside a store: call `TexturePackerJson.parse()` or `AsepriteJson.parse()`
  directly — [TexturePacker atlases](texturepacker-atlas.md).

## Saves you from

Fetching the json, loading the image it names next to it, building the texture and following the
item across every `parse()` for a format the store does not know: the adapter writes only the
frames and, where there are some, the animations.
