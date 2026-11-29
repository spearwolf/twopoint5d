---
id: atlas-frames-on-meshes
title: Atlas frames on meshes of one's own
topic: textures
since: 0.23.0
exports:
  - sampleAtlasFrame
  - SampleAtlasFrameOptions
  - AtlasFrameWrap
  - AtlasFrameTable
  - atlasFrameTable
  - AtlasFrameTableEntry
  - AtlasFrameTableSelection
assets: [texturepacker-atlas]
builds: [racer-2-5d]
demos: [atlas-frames-on-meshes]
guide:
  - sprites.md#atlas-frames-on-meshes-of-ones-own
  - textures.md#texture-classes
  - sprites.md#frames-out-of-an-atlas
  - sprites.md#frames-out-of-a-table-tableframe
combinesWith:
  - id: texture-classes
    why: "In an atlas whose packer pads or extrudes its frames, `mag-nearest` with mipmaps keeps a frame pixel-sharp up close and calm far away; the sample takes explicit gradients, so a repeated frame shows no seam."
  - id: texture-atlas
    why: "`atlasFrameTable(atlas)` takes every frame of an atlas, a list of its names or the names a `RegExp` matches, and `indexOf(name)` answers the index a material picks — of a packed json, a tile set or a run-time atlas alike."
variants:
  - name: A frame repeated across a surface
    description: "`wrap: 'repeat'` with an `inset`, so the lookup never reaches the frame beside it in the atlas."
    demo: atlas-frames-on-meshes
  - name: A frame around a cylinder
    description: "`wrap: ['repeat', 'clamp']` repeats along `u` and holds the top and bottom edges."
    demo: atlas-frames-on-meshes
  - name: A frame per face
    description: An index out of a vertex attribute picks the frame of each part of the mesh.
    demo: atlas-frames-on-meshes
---

An `AtlasFrameTable` puts frames of an atlas into a uniform array, and `sampleAtlasFrame()` samples
one of them per fragment in a `NodeMaterial` of one's own: a road, a facade or a sky cylinder shows,
and repeats, a frame of an atlas, a turned, flipped or trimmed frame included. The index is a
number or a node, so a vertex attribute can pick the frame of every face.

## Good for

- A road of a racer whose segments show road, boost and start out of one atlas.
- Facades of a city tiled from the frames of an atlas.
- A skyline wrapped around a cylinder, repeated along its width and held at its edges.

## Not for

- Sprites: the frame of a sprite is written per sprite — [Frames out of an
  atlas](../sprite-features/atlas-frame.md).
- A rope or a chain whose frame repeats along it: a segment sprite with `RepeatingTextureColor`,
  the same sample — [Segments](../sprites/segments.md).
- A surface that repeats one image of its own: that image as a texture with `repeat` — [Texture
  classes](texture-classes.md).
- More than a few hundred frames in one table: split them into several tables, or pick frames for
  sprites through a frame table — [Frames out of a table](../sprite-features/table-frame.md).

## Saves you from

A uniform array of tex coords, measures and trim margins per frame, a uv wrapped inside the bounds of
a frame and kept off its neighbours, explicit gradients against the seam of a repeated frame, and an
index rounded and clamped alike under WebGPU and WebGL 2.
