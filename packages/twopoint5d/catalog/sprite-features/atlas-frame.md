---
id: atlas-frame
title: Frames out of an atlas — a frame per sprite
topic: sprite-features
since: 0.22.0
exports: [AtlasFrame, AtlasFrameApi, PreparedSpriteFrame, prepareSpriteFrame]
assets: [texturepacker-atlas, aseprite-export, sprite-sheet-grid]
demos: [swaying-grass, vector-balls, ui-panels, sine-scroller]
guide:
  - sprites.md#frames-out-of-an-atlas
  - sprites.md#atlases-built-at-run-time-dynamicatlas
  - sprites.md#uploads-static-and-dynamic-attributes
  - sprites.md#animated-frames
  - sprites.md#frames-out-of-a-table-tableframe
  - sprites.md#atlas-frames-on-meshes-of-ones-own
combinesWith:
  - id: texture-atlas
    why: "`setFrame(atlas.frame('hero-idle-0'))` draws a frame of any atlas — a TexturePacker or Aseprite json, a tile set, a bitmap font —, turned and trimmed frames included."
  - id: dynamic-atlas
    why: "A label or a portrait packed at run time is a frame as any other: `setFrame()` shows it, and a `redraw()` of the label writes no sprite."
  - id: texture-color
    why: "`TextureColor` samples the `colorMap` inside the frame `AtlasFrame` answers; without a frame feature it draws the whole image."
  - id: tile-sets
    why: "A tile of a grid sheet is a frame as any other: `setFrame()` with the frame of its tile id."
  - id: position-and-size
    why: "The quad stands for the untrimmed sprite: sized by the `sourceSize` of its frames, a trimmed frame lies where the artist drew it."
variants:
  - name: A frame of any atlas
    description: "`setFrame()` writes the tex coords, the diagonal flip and the trim margins in one call."
    demo: swaying-grass
  - name: Prepared frames
    description: "`prepareSpriteFrame()` once per atlas frame and `setPreparedFrame()` per sprite: nine numbers copied, nothing worked out."
    demo: vector-balls
  - name: Frames of a run-time atlas
    description: "The labels and portraits of a `DynamicAtlas`, each shown with `setFrame()`."
    demo: ui-panels
  - name: Tiles of a grid sheet
    description: "`setFrame()` with `tileSet.frame()` of a tile id shows a tile of a `TileSet`: the copper bars of the demo."
    demo: sine-scroller
handRolled:
  - pattern: '\buv\w*\.setXY\s*\(|getAttribute\(\s*[''"]uv[''"]'
    says: an atlas frame written into the uvs by hand
    hit: 'uv.setXY(i, coords.s + uv.getX(i) * coords.u, coords.t + uv.getY(i) * coords.v);'
    miss: 'position.setXY(i, x, y);'
---

`AtlasFrame` stores the frame a sprite shows in the sprite itself: its tex coords, a diagonal flip
for a frame the packer turned by 90°, and the trim margins of a frame the packer cut down.
`setFrame()` writes all three for a frame of any atlas, and a trimmed frame lies in the quad
where the untrimmed sprite has it.

## Good for

- Props, tiles, cards and particles that each show a frame of one atlas, picked on the CPU and
  written when it changes.
- A TexturePacker atlas packed with rotation and trimming: every frame drawn upright and in place.
- Sprites that change their frame every frame — balls that change their colour, a flicker:
  prepared frames, nine numbers per sprite.

## Not for

- An animation that plays by itself: [Animated frames](animated-frames.md), whose frame the shader
  picks by the time.
- "Frame 17 of this set", picked by one number: [Frames out of a table](table-frame.md), one number
  per sprite in place of nine.
- A frame on a mesh of one's own: [Atlas frames on meshes](../textures/atlas-frames-on-meshes.md).

## Saves you from

The `s`, `t`, `u` and `v` of a frame nested in its parents worked out per sprite, the swapped lookup
of a turned frame, the corners of the quad moved onto the part a packer trimmed, and a cache of those
values for frames that change every frame.
