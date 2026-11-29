---
id: uniform-bindings
title: Uniforms bound to the scene graph — a ground and a light that move
topic: sprites
since: 0.23.0
exports: [planeOf, lightOf, SpriteUniformSource]
demos: [animated-billboards, boomer-shooter-corridor, sprite-reflection]
guide:
  - sprites.md#binding-uniforms-to-the-scene-graph
  - sprites.md#passes-shadows-and-reflections
combinesWith:
  - id: shadows-and-reflections
    why: "The planes and the light of the passes are the uniforms a binding writes: `planeOf(floor)` for `groundPlane` or `mirrorPlane`, `lightOf(lamp)` for `shadowLight`, and the hook of `ShadowPass` judges what they wrote in the same frame."
variants:
  - name: A ground mesh
    description: "`bindUniform('groundPlane', planeOf(ground))`: the local XY plane of the node, the plane a `PlaneGeometry` lies in."
    demo: animated-billboards
  - name: A mirror at a node
    description: "`bindUniform('mirrorPlane', planeOf(waterline))`, the node read where it is in each frame."
    demo: sprite-reflection
  - name: A sun or a lamp
    description: "`lightOf(node)`: a `DirectionalLight` as the direction towards it from its target, any other node as a point light."
    demo: boomer-shooter-corridor
  - name: A source of one's own
    description: "A `SpriteUniformSource`, a `type` and a `write(out, worldToSprites)` that allocates nothing."
---

`bindUniform(name, source)` on the sprites hands a uniform to a source that works it out of the
scene graph in every `update()`: `planeOf()` the plane of a ground or a mirror node, `lightOf()` a
sun or a lamp — each in the local space of the sprites, wherever the node, its parents or the
sprites have moved. A bound uniform reaches the sprites and every pass that reads it.

## Good for

- A shadow on a floor that tilts or a platform that rises, under a sun that circles the scene.
- Shadows thrown by a lamp that glides along a ceiling.
- A mirror at a waterline whose height is a node, not a number worked out by hand.
- A light that follows a player: a source of one's own over any node.

## Not for

- Sprites below the plane: the projection still draws a shadow for them — only a vertex knows its
  side.
- A light per sprite: a binding writes one uniform for the whole mesh; sprites under different
  lights are sprites in different meshes.
- A value that comes from no node — a time, a wind: `setUniform()` ([The sprite
  material](sprite-material.md)).

## Saves you from

The world matrices of the ground, the light and the sprites refreshed and inverted every frame, a
plane and a light brought into the local space of the sprites, a `DirectionalLight` read through
its target, and the writes done before the hooks of the passes judge them.
