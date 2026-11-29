---
id: rotation-and-shear
title: Rotation and shear
topic: sprite-features
since: 0.23.0
exports: [Rotation, RotationApi, Shear, ShearApi]
demos: [textured-sprites, cardboard-parade]
guide:
  - sprites.md#built-in-features
  - sprites.md#the-pipeline
  - sprites.md#uploads-static-and-dynamic-attributes
  - sprites.md#planes-and-turns
combinesWith:
  - id: anchor
    why: "A sprite turns about its anchor: a door about its hinge, a pendulum about its top."
  - id: nine-slice
    why: "A panel turned by `Rotation` and stretched with `setSize(length, thickness)` is a bar with ends of a fixed size between two points."
  - id: position-and-size
    why: The size scales the unit quad before the shear and the turn, so a rectangle stays a rectangle when it turns.
variants:
  - name: Spinning
    description: "`rotation`, an angle in radians, written every frame and uploaded with every `update()`."
    demo: textured-sprites
  - name: Along a path
    description: "Footprints on the ground turned to the direction of the walk, walkers that sway from step to step."
    demo: cardboard-parade
  - name: Slanted
    description: "`setShear(x, 0)` slants the sprite along x, and it stays slanted as it turns."
---

`Rotation` turns a sprite about its pivot by an angle about the z of its quad, and `Shear` slants
it, x by its y and y by its x. Both run in the local quad after the size and before the placement —
scale, shear, turn —, and both are dynamic attributes, uploaded with every `update()`.

## Good for

- Spinning coins, tumbling debris, particles turned at random.
- Decals and footprints on the ground turned along a path; a walker that sways as it steps.
- Italic glyphs and sprites that lean into their motion, slanted the same way however they turn.

## Not for

- A sprite turned in 3D, about another axis than the z of its quad: a turn by a yaw or a quaternion
  on the placement ([Flat sprites and billboards](../sprites/flat-sprites-and-billboards.md)).
- A bend inside the sprite — grass, a flag: [Waves](waves.md) on a grid base, or a mesh stage of
  one's own ([A grid base](../sprites/grid-base.md)).

## Saves you from

A rotation and a shear per sprite in the vertex shader, applied in the order that keeps a rectangle
a rectangle, and an angle uploaded every frame without a mark.
