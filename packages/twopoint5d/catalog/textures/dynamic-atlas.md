---
id: dynamic-atlas
title: Atlases built at run time
topic: textures
since: 0.24.0
exports:
  - DynamicAtlas
  - DynamicAtlasOptions
  - DynamicAtlasSource
  - DynamicAtlasDraw
  - DynamicAtlasImage
  - DynamicAtlasContext
  - DynamicAtlasSize
  - DynamicAtlasFilter
builds: [strategy-2-5d, menus-and-screens]
demos: [ui-panels]
guide:
  - sprites.md#atlases-built-at-run-time-dynamicatlas
  - stages.md#the-buttons-of-a-menu
  - text.md#writing-text-into-sprites
  - text.md#a-sine-scroller
combinesWith:
  - id: frame-table
    why: "The frames of a run-time atlas are frames as any other: a set drawn once — icons, portraits — bakes into a table a sprite picks from by number, and a frame `remove()` let go of is left out."
  - id: feature-sprites
    why: "The `texture` of the atlas is the `colorMap` of one `FeatureSprites`: every label, portrait and counter of the atlas in one mesh and one draw call."
  - id: stage-2d
    why: "`upload()` in the `OnStageUpdateFrame` of the stage copies the changed cells of the atlas before the frame draws them."
  - id: atlas-frame
    why: "A frame of the atlas goes onto a sprite with `setFrame()` as any other, and a `redraw()` in place writes no sprite."
  - id: bitmap-text
    why: "`layoutText()` places the glyphs of a label drawn into a frame: a label set in a bitmap font, one sprite however long it is."
variants:
  - name: Labels redrawn in place
    description: "`redraw()` draws a counter anew at its size; the sprite that shows it is not written to."
    demo: ui-panels
  - name: Pixel-art labels
    description: "`filter: 'nearest'` on the atlas."
    demo: ui-panels
  - name: Uploads of the changed cells
    description: "`upload()` once per frame before the render copies the changed cells alone, not the whole canvas."
    demo: ui-panels
  - name: Two filters out of one canvas
    description: "`textureFor('linear')` beside a `nearest` atlas: smooth portraits and pixel labels, each in a mesh of its own."
---

A `DynamicAtlas` packs images that exist only at run time — labels, damage numbers, player names, an
avatar loaded from a url — onto the shelves of one canvas, and hands out one `CanvasTexture` of it
and an ordinary `TextureAtlas` of its frames, so one `FeatureSprites` draws them all in one draw
call. A frame comes from a draw callback or an image, is redrawn in place and given back; a frame
never moves, and one that does not fit throws instead of growing the atlas.

## Good for

- Hit points and mana of a party, redrawn on every hit without touching the sprites that show them.
- Names and damage numbers over the units of a strategy map, every one a frame of one atlas, all of
  them in one draw call.
- Names and portraits that arrive while the game runs, drawn beside each other in one mesh.
- Labels set in a bitmap font, drawn once into a frame and shown as one sprite however long they
  are.
- Smooth portraits and pixel-art labels out of the same canvas.

## Not for

- Art that is known before the game ships: pack it with TexturePacker and read it as [a
  TexturePacker atlas](texturepacker-atlas.md).
- Text whose glyphs move apart, as in a sine scroller: [Bitmap text](../text/bitmap-text.md),
  written one sprite per glyph.
- A set of frames of unknown size that keeps growing: a frame that does not fit throws, naming the
  size of the atlas — size it for the most it will hold.

## Saves you from

A shelf packer with padding and extruded edges, a canvas texture and an atlas kept in step, cells
cleared and filled again after a `remove()`, and a copy of only the changed cells to the GPU in
every frame.
