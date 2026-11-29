---
id: texturepacker-atlas
title: TexturePacker and free-tex-packer atlases
topic: textures
since: 0.22.0
exports:
  - TexturePackerJson
  - TexturePackerJsonData
  - TexturePackerFrameData
  - TexturePackerArrayFrameData
  - TexturePackerMetaData
assets: [texturepacker-atlas]
demos: [swaying-grass]
guide:
  - sprites.md#frames-out-of-an-atlas
  - textures.md#the-catalog
  - textures.md#atlas-adapters-of-ones-own
combinesWith:
  - id: texture-store
    why: "An `atlasUrl` item reads the json with its image next to it, picked by `meta.app` or by default: atlas and texture from one `getAsync()`, with no reader to name."
variants:
  - name: In a catalog
    description: "An item with an `atlasUrl`, free-tex-packer's json in the demo; `getAsync(id, ['atlas', 'texture'])` hands out both."
    demo: swaying-grass
  - name: By hand
    description: "`TexturePackerJson.parse(json, parentCoords)` fills an atlas from a json already at hand."
---

`TexturePackerJson.parse()` reads the "JSON Hash" and "JSON Array" exports of TexturePacker and of
free-tex-packer alike into a `TextureAtlas`, rotated and trimmed frames included: every frame keeps
its json entry as data, and a sprite or an animation draws a trimmed frame where the untrimmed
sprite has it. A `TextureStore` reads such a json with nothing to configure.

## Good for

- Props, particles, tiles or a meadow packed by TexturePacker or free-tex-packer: every frame by
  its name, the packer's rotations undone.
- Trimmed packs that save texture memory and still line up frame for frame.

## Not for

- An Aseprite export, whose tags are to play as animations: [Aseprite sheets](aseprite-sheets.md).
- A grid sheet without a json: [Tile sets](tile-sets.md).
- A packer whose json has another shape: convert it to the envelope TexturePacker writes —
  `frames`, `meta.size`, `meta.image` — and read it through [an atlas adapter of one's
  own](atlas-adapters.md).

## Saves you from

A parser for two json layouts, the flip bits that turn a rotated frame back, the trim margins of
every frame, and a check of every frame before the atlas changes.
