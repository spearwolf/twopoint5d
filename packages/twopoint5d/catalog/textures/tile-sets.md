---
id: tile-sets
title: Tile sets — a grid sheet cut into tiles
topic: textures
since: 0.21.0
exports: [TileSet, TileSetOptions]
assets: [sprite-sheet-grid]
builds: [endless-2d-map, character-in-a-level]
demos: [textured-quads-from-tileset, sine-scroller, animated-billboards]
guide:
  - textures.md#the-catalog
  - textures.md#getting-values-out
  - sprites.md#animated-frames
combinesWith:
  - id: frame-based-animations
    why: "Tile ids pick the frames of an animation — a list of ids handed to `add()`, or in a catalog `tileIds` or a range from `firstTileId` —, and the tiles play on the GPU."
  - id: texture-store
    why: "An item with a `tileSet` builds the tile set, the atlas of its tiles and the texture from one image, with animations over its tiles beside them."
  - id: atlas-frame
    why: "`setFrame()` with `tileSet.frame()` of a tile id puts a tile on a sprite: the copper bars of the sine scroller."
  - id: tile-map
    why: "`TileSpritesFactory` takes a `TileSet`: the id the data gives a cell picks the tile of that id out of a grid sheet."
variants:
  - name: In a catalog
    description: "An item with `tileSet: {tileWidth, tileHeight}` hands out `tileSet` and `texture`."
    demo: sine-scroller
  - name: A tile by its id
    description: "`tileSet.frame()` takes a tile id; the ids run row by row from the top left, from `firstId`, 1 by default."
    demo: sine-scroller
  - name: Animated tiles
    description: An animation over tile ids, baked for the sprites.
    demo: animated-billboards
---

A `TileSet` cuts an image into a grid of tiles of one size — with a margin around the grid, spacing
between the tiles and padding inside each cell — and numbers them row by row from the top left,
starting at `firstId`, 1 unless told otherwise. Every tile is a frame of its atlas, so a sprite or an
animation reads it as any other frame, and [a tile map](../tile-maps/tile-map.md) looks it up by its
id.

## Good for

- A sprite sheet of equal frames in rows and columns, delivered without a json.
- The tiles of a 2D map, looked up by the tile id of each cell.
- A walk cycle along a row of tiles, named by its tile ids.
- Bars or digits of one size cut out of a strip.

## Not for

- A packed sheet with a json of its frames: [TexturePacker atlases](texturepacker-atlas.md) or
  [Aseprite sheets](aseprite-sheets.md).
- Frames of different sizes in one image: an atlas json that names each rectangle — [TexturePacker
  atlases](texturepacker-atlas.md).

## Saves you from

The arithmetic of rows, columns, margin, spacing and padding, tile ids that start at 1 and wrap
around, and a frame per tile in an atlas.
