---
id: canvas-2d-stage
title: A 2D canvas as a stage
topic: stages
since: 0.22.0
exports:
  - Canvas2DStage
  - Canvas2DStageFitType
  - OnCanvas2DStageRender
  - ICanvas2DStageRender
  - OnCanvas2DStageResize
  - ICanvas2DStageResize
  - OnCanvas2DStageDispose
  - ICanvas2DStageDispose
demos: [quadtree-playground]
guide:
  - stages.md#a-2d-canvas-as-a-stage-canvas2dstage
  - stages.md#events
  - stages.md#who-disposes-what
combinesWith:
  - id: chunk-quad-tree
    why: "A tree made visible in a few calls: the chunks of each node filled with `fillRect()` — leaves red, inner nodes yellow —, the split lines stroked, and `needsUpdate` once the walk is done."
variants:
  - name: A canvas of its own
    description: "`new Canvas2DStage(renderer, width, height)` builds the canvas; `dispose()` releases what the stage built on it."
    demo: quadtree-playground
  - name: A canvas you hand in
    description: "`new Canvas2DStage(renderer, canvas)` shows a canvas that stays yours."
  - name: The container covered
    description: "The fit `'cover'` instead of the default `'contain'` fills the container and cuts the canvas where it sticks out."
handRolled:
  - pattern: '\bnew\s+CanvasTexture\b'
    says: a 2D canvas put on a mesh by hand
    hit: 'this.texture = new CanvasTexture(canvas);'
    miss: 'const overlay = new Canvas2DStage(display.renderer!, 320, 200, ''contain'');'
---

A `Canvas2DStage` shows a 2D canvas on a sprite in a stage of its own, fitted `'contain'` or
`'cover'` into the container. You draw with the Canvas 2D API in `OnCanvas2DStageRender` and set
`needsUpdate`; the canvas goes up as a texture with `nearest` filtering, and `render()` drives a
`StageRenderer` the stage builds for itself. `OnCanvas2DStageResize` announces a canvas of a new
size, `OnCanvas2DStageDispose` the end of the stage.

## Good for

- Debug overlays and visualisations painted with `fillRect()` and `fillText()` — the quadtree of the
  playground demo.
- Charts and diagrams of a Canvas 2D library, shown on a WebGPU canvas.
- Canvas drawings that stay pixel-exact: one pixel of the canvas stays one sharp pixel.

## Not for

- Labels, counters and portraits among sprites: [Atlases built at run
  time](../textures/dynamic-atlas.md) — many drawings in one texture and one draw call, and only the
  changed cells uploaded.
- Text among the sprites of a scene — a score, a dialog box — in a bitmap font: [Bitmap
  text](../text/bitmap-text.md).
- A HUD of buttons and text the player clicks: HTML over the canvas.

## Saves you from

A `CanvasTexture` with `nearest` filtering uploaded only when the drawing changed, a sprite and an
orthographic camera fitted to the container, and a resize of the canvas that brings the sprite and
the view along.
