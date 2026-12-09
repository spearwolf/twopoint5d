---
id: nine-slice
title: Nine-slice panels — a border that keeps its size
topic: sprite-features
since: 0.24.0
exports: [NineSlice, NineSliceApi, SliceInsets]
assets: [aseprite-export, texturepacker-atlas]
builds: [menus-and-screens]
demos: [ui-panels]
guide:
  - sprites.md#nine-slice-panels
  - sprites.md#a-grid-base
  - sprites.md#aseprite-sheets
  - sprites.md#segments-ropes-chains-lasers
combinesWith:
  - id: grid-base
    why: "It lives on `gridBase({columns: 3, rows: 3})` and moves the inner grid lines of the position and of the uv to the border."
  - id: aseprite-sheets
    why: "`setSliceFrame(frame, 'panel-stone')` takes a panel and its border out of the center of an Aseprite slice: a UI kit drawn on one canvas gives every panel by name."
  - id: rotation-and-shear
    why: "A panel turned by `Rotation` and stretched along its length with `setSize()` is a bar with ends of a fixed size between two points."
  - id: visibility
    why: A closed window hides with its size and its border kept, and comes back as it was.
variants:
  - name: Out of an Aseprite slice
    description: "`setSliceFrame()` with the name of a slice writes the frame the slice covers and the insets of its center."
    demo: ui-panels
  - name: Insets handed in
    description: "`setSliceFrame(frame, [8, 8, 8, 8])`, for a packer with an insets file of its own."
  - name: Pixel art at a scale
    description: "`sliceScale` is the units a pixel of the border takes: the kit drawn at the scale of the screen."
    demo: ui-panels
---

`NineSlice` keeps the border of a frame at its size in pixels and stretches the middle, so one small
frame draws a panel, a dialog box, a button or a health bar of any size, and `setSize()` stretches
it. It lives on a 3 × 3 grid base, mirrors its border with `Flip`, and every pass draws the sliced
panel.

## Good for

- The windows, buttons and bars of a game's UI out of one small kit.
- Dialog boxes and health bars stretched to any size, their border at its pixels.
- Pixel-art panels drawn at a whole scale, the border as crisp as the art.

## Not for

- A kit packed with trimming: `setSliceFrame()` refuses a trimmed frame, whose border the packer cut
  into — export the kit untrimmed.
- A bar along a segment: refused next to a segment placement — a panel turned by
  [Rotation](rotation-and-shear.md), or the ends drawn as sprites of their own at the ends of the
  [segment](../sprites/segments.md).

## Saves you from

Nine sprites per panel kept in step, the border measured in texels of the colour map and in units of
the mesh, the insets read out of the centres of Aseprite slices, and borders that shrink rather than
turn over when the panel gets small.
