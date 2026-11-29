---
id: texture-atlas
title: Atlas frames — frames of an image by name and id
topic: textures
since: 0.22.0
exports:
  - TextureAtlas
  - TextureAtlasFrame
  - TextureAtlasFrameData
  - TextureAtlasFrameName
  - TextureAtlasArgs
  - NamedTextureAtlasArgs
  - TextureCoords
  - frameTrimMargins
  - FrameTrimMargins
demos: [textured-quads-from-texture-atlas, textured-quads-from-tileset, textured-quads]
guide:
  - sprites.md#frames-out-of-an-atlas
  - textures.md#getting-values-out
  - sprites.md#atlas-frames-on-meshes-of-ones-own
combinesWith:
  - id: frame-table
    why: "`FrameTable.fromAtlas(atlas, /^card_/)` turns the frames a pattern matches into a table a sprite picks from by one number."
  - id: atlas-frames-on-meshes
    why: The frames of any atlas, picked by a list of names or a pattern, repeat on a mesh of one's own.
  - id: instanced-quad-nodes
    why: "The `getTexCoords()` of a frame and its diagonal flip, written per instance, are what `colorFromTextureByTexCoords()` samples in a material of one's own — turned TexturePacker frames included."
  - id: atlas-frame
    why: "`setFrame()` draws a frame of any atlas on a sprite, its turn and its trim margins included."
variants:
  - name: Frames by a pattern
    description: "`frameNames(/numbers32/)` answers every name the pattern matches, in the order of the json."
    demo: textured-quads-from-texture-atlas
  - name: Frames at random
    description: "`randomFrame()` and its siblings draw a frame, a name or an id."
    demo: textured-quads-from-tileset
  - name: The whole image
    description: "The `imageCoords` of a store item are the `TextureCoords` of the whole image, ready for a quad."
    demo: textured-quads
---

A `TextureAtlas` holds the frames of one image, each reachable by its id and, if it has one, by its
name: a `TextureCoords` — a rectangle in pixels inside its parent, with the flip bits for all eight
orientations — and the data the packer wrote for it. Every reader of the library hands out one: a
TexturePacker or Aseprite json, a `TileSet`, a `DynamicAtlas`, [a bitmap
font](../text/bitmap-fonts.md); so code that draws a frame draws the frame of any of them.

## Good for

- Picking frames by name — `atlas.frame('hero-idle-0')` — or every frame whose name a pattern
  matches.
- Variety without a list of names: a random frame per particle, tile or prop.
- The frames of a feature or a material of one's own: the texture coordinates of a frame through
  `getTexCoords()`, its trim margins through `frameTrimMargins()`.

## Not for

- Reading a TexturePacker or free-tex-packer json into an atlas: [TexturePacker
  atlases](texturepacker-atlas.md).
- An Aseprite sheet: [Aseprite sheets](aseprite-sheets.md), which reads its tags and slices as well.
- A frame repeated across a surface of one's own: [Atlas frames on
  meshes](atlas-frames-on-meshes.md).

## Saves you from

The `s`, `t`, `u` and `v` of a rectangle nested in parents worked out in one walk, the flip bits of
a frame the packer turned, a map from names to frames and ids, and the trim margins out of
`spriteSourceSize` and `sourceSize`.
