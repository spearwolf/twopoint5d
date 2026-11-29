---
id: position-and-size
title: Position and size
topic: sprite-features
since: 0.23.0
exports: [InstancePosition, InstancePositionApi, QuadSize, QuadSizeApi]
demos: [first-sprite, vector-balls]
guide:
  - sprites.md#built-in-features
  - sprites.md#the-pipeline
  - sprites.md#uploads-static-and-dynamic-attributes
  - sprites.md#frames-out-of-an-atlas
  - sprites.md#segments-ropes-chains-lasers
combinesWith:
  - id: atlas-frame
    why: "The quad stands for the untrimmed sprite: sized by the `sourceSize` of its frames, a trimmed frame lies where the artist drew it."
  - id: rotation-and-shear
    why: The size scales the unit quad before the shear and the turn, so a rectangle stays a rectangle when it turns.
variants:
  - name: A size once
    description: "`setSize()` before the first `update()`: the size goes up with the sprite."
    demo: first-sprite
  - name: A size every frame
    description: "`attributeUsage: {dynamic: ['size']}` uploads the size with every `update()`, as the position is."
    demo: vector-balls
  - name: A position in the plane
    description: "`setPosition()` without a `z` keeps the `z` the sprite has."
---

`InstancePosition` holds where a sprite stands, in the local space of its mesh, and `QuadSize` how
large its quad is, written with `setPosition()` and `setSize()`. The position is data that
every placement reads, uploaded with every `update()`; the size scales the unit quad before shear
and rotation, and a later change of it goes up once it is marked.

## Good for

- Every sprite stands somewhere: each placement reads the instance position, and both presets hold
  the two.
- Sprites that move every frame — bullets, balls, particles — with nothing to mark.
- Props and tiles sized once and left alone, their size uploaded once.

## Not for

- A sprite between two points — a rope, a laser: [Segments](../sprites/segments.md), a second point
  in place of a size along the segment and a turn.
- Many sprites that move as one — a formation, a scrolling layer: move the mesh, which is an
  `Object3D` ([FeatureSprites](../sprites/feature-sprites.md)), and leave the sprites where they
  stand in it.

## Saves you from

An instanced attribute of positions and one of sizes with a setter each, a setter that keeps the `z`
when it gets two values, and the scale before the shear and the turn in the vertex shader.
