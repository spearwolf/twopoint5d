---
id: frame-table
title: Frame tables — frames a sprite picks by number
topic: textures
since: 0.24.0
exports: [FrameTable, frameTable, FrameTableEntry, FrameTableBakeOptions]
assets: [eight-direction-renders]
builds: [boomer-shooter]
demos: [boomer-shooter-corridor]
guide:
  - sprites.md#frames-out-of-a-table-tableframe
  - sprites.md#animated-frames
  - sprites.md#atlas-frames-on-meshes-of-ones-own
combinesWith:
  - id: texture-atlas
    why: "A pattern over the names of an atlas is the table as it stands: `FrameTable.fromAtlas(atlas, /^card_/)`, with `indexOf(name)` for the number of a frame."
  - id: table-frame
    why: "The baked table is the `frameTable` texture of the `tableFrame()` feature: one number per sprite picks its frame, and with `views` the view the camera sees."
  - id: dynamic-atlas
    why: "A table of every frame of a run-time atlas — `frameTable(atlas)` — holds them as they were at the bake: a `redraw()` in place shows without a new bake, a frame added afterwards only with the next one."
variants:
  - name: A set of frames by name
    description: "`FrameTable.fromAtlas(atlas, pattern)` takes the frames a pattern matches, in the order of the json."
  - name: Eight views per frame
    description: "A json that lists every frame's views in a row is the table of `tableFrame({views: 8})` as it stands."
    demo: boomer-shooter-corridor
---

A `FrameTable` lays frames of an atlas — a list of names, the names a pattern matches, or every
frame — into a data texture, three texels a frame, that the `tableFrame()` sprite feature reads:
a sprite stores one number, `frameIndex`, and the shader draws that frame of the table, turned and
trimmed frames included. Every bake is a texture the caller owns.

## Good for

- A deck, a set of digits or the poses of a character laid out by name: `/^card_/` over the atlas,
  or a list of names in an order of one's own, and `indexOf(name)` for the number a sprite stores.
- The views of an eight-direction enemy, laid out as its json lists them, or reordered by their
  names where a sheet counts its views clockwise.
- Thousands of frames in one table, where a uniform array stops at a few hundred.

## Not for

- An animation that plays by itself: [Frame-based animations](../animation/frame-based-animations.md),
  whose frame the shader picks by the time.
- A frame on a mesh of one's own: [Atlas frames on meshes](atlas-frames-on-meshes.md).

## Saves you from

A data texture of tex coords, measures, turn and trim margins per frame, laid out row by row within
the size the device takes, and a map from frame names to table indices.
