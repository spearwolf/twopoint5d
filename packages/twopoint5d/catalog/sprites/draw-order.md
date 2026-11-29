---
id: draw-order
title: Draw order — sorting the sprites of a mesh
topic: sprites
since: 0.24.0
exports: [SpriteSortKeyName]
builds: [strategy-2-5d, demo-effects]
demos: [vector-balls, boomer-shooter-corridor]
guide:
  - sprites.md#draw-order-sorting-the-sprites
  - sprites.md#performance
combinesWith:
  - id: shadows-and-reflections
    why: "A pass draws the slots of the sprites, so one sort orders the sprites and their shadow; in a mirror the depth runs the other way, which an additive reflection hides."
  - id: sprite-picking
    why: "A pick resolves a slot as it stood at the draw, so a mesh sorted every frame still answers the sprite that was under the pointer."
  - id: vertex-object-pools
    why: "The sort of a sprite mesh is the sort of its pool, and any pool sorts alike: `sortBy()` by a value read straight from the buffer or a key function, `sortByKeys()` with keys worked out in bulk, stable in every case."
variants:
  - name: By a value of the sprite
    description: "`sortBy('y', {descending: true})`: the lower sprite of a top-down or isometric scene in front."
  - name: Back to front from the camera
    description: "`sortByViewDepth(camera)` every frame, before `update()`, for blended billboards under an orbiting camera."
    demo: vector-balls
  - name: By a key of one's own
    description: "`sortBy((sprite) => key)`: UI sprites in a layer order of their own."
---

The sprites of a mesh are drawn in the order of their slots, which `createSprite()` and
`freeSprite()` decide, not the scene. Sprites cut out by the alpha test do not care; sprites that
blend do, and `sortBy()` — by a number of the sprite handle or a key of one's own — or
`sortByViewDepth()` puts the slots into the order to draw them in. The sort is stable, so two
sprites on one row never swap back and forth.

## Good for

- Top-down and isometric games with soft-edged sprites, where the sprite lower on the screen covers
  the one above it.
- Vector balls, particles and smoke that blend, drawn back to front from wherever the camera stands.
- An enemy that fades out among the others in a corridor, while its body blends.
- UI sprites in a layer order of their own within one mesh.

## Not for

- Opaque sprites, or sprites cut out by an alpha test: the depth test sorts them per pixel, and a
  sort only adds the upload of every sprite it moved.
- The order of whole meshes — a backdrop, the actors, a UI layer: the sort has no say across meshes;
  `transparent: true` on every mesh and a `renderOrder` per layer, or each layer a stage of its own
  that [the stage renderer](../stages/stage-renderer.md) draws in order.

## Saves you from

A stable sort of the slots of a pool that moves every attribute of a sprite along with it, the view
depth of every sprite through the world matrices of the mesh and the camera, and the static
attributes of the moved sprites marked for upload.
