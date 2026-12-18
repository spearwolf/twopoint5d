---
id: frame-hull
title: Cut to the content — sprites that skip the empty part of their quad
topic: sprite-features
since: unreleased
exports: [FrameHull, bakeFrameHulls, BakeFrameHullsOptions]
assets: [texturepacker-atlas, aseprite-export]
guide:
  - sprites.md#cut-to-the-content-framehull
  - sprites.md#frames-out-of-a-table-tableframe
  - sprites.md#a-grid-base
  - sprites.md#waves-sway-and-scroller
combinesWith:
  - id: table-frame
    why: "`FrameHull` cuts each entry of the frame table `TableFrame` reads, with or without views: one bake of `bakeFrameHulls()` beside the bake of the table."
variants:
  - name: Blended sprites
    description: "With `transparent: true` the strip draws no pixel twice, so a fading sprite fades as on the quad."
---

`FrameHull` draws a sprite as a strip of eight bands cut to the content of its frame in place of the
whole quad, so the GPU shades few of the empty pixels around a blade of grass, a reed or a flower.
`bakeFrameHulls()` works the cuts out of the alpha of the atlas image once, at load, one per entry of a
frame table; the picture stays the same, turned, trimmed and mirrored frames included.

## Good for

- A meadow, a hedge or a crowd of plants in front of the camera: thousands of large sprites whose quads
  are mostly empty.
- Blended sprites that cover much of the screen — mist cut from a sheet, falling leaves — where every
  empty pixel is also a blend.

## Not for

- Frames their content fills, and sprites a few pixels high: the strip saves little and costs 16
  triangles in place of 2 — the quad of [Frames out of a table](table-frame.md).
- A 3D object seen from every side and from above: [Impostors](../sprites/impostors.md), whose strip is
  cut to the pictures they blend.
- Frames written into the sprite one by one rather than picked from a table:
  [Frames out of an atlas](atlas-frame.md) draws the quad.

## Saves you from

An outline per frame traced by hand or by a tool, a mesh per sprite shape, and the shader that keeps the
uv of each vertex on the right texel of a turned, trimmed or mirrored frame.
