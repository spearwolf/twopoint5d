---
id: shadows-and-reflections
title: Shadows and reflections — passes over the sprites
topic: sprites
since: 0.23.0
exports:
  - ShadowPass
  - SegmentShadowPass
  - ReflectionPass
  - BillboardReflectionPass
  - shadowFallsOnPlane
  - definePass
  - SpritePass
  - FeatureSpritesPass
  - LightFacingPlacement
  - PlanarShadow
  - ShadowMask
  - MirrorAtPlane
  - MirroredBillboardPlacement
  - Darken
builds: [boomer-shooter, strategy-2-5d]
demos: [animated-billboards, swaying-grass, boomer-shooter-corridor, sprite-reflection, vector-balls]
guide:
  - sprites.md#passes-shadows-and-reflections
  - sprites.md#binding-uniforms-to-the-scene-graph
  - sprites.md#segments-ropes-chains-lasers
combinesWith:
  - id: water
    why: "`Water` mirrors a whole scene in a level surface seen through a perspective camera; the reflection passes mirror the sprites of one kind, in any plane and under any camera."
  - id: impostor-field
    why: "An `ImpostorField` with `shadow: true` gives every chunk an `ImpostorShadowPass`, and a near object keeps throwing the shadow of its impostor while its model is drawn."
  - id: uniform-bindings
    why: "`planeOf()` and `lightOf()` write `groundPlane`, `mirrorPlane` and `shadowLight` every frame, wherever the ground, the light and the sprites move."
  - id: flat-sprites-and-billboards
    why: "Each placement has its pass: `ShadowPass` for standing sprites and billboards, `SegmentShadowPass` for decals, `ImpostorShadowPass` for impostors, `ReflectionPass` for flat sprites, `BillboardReflectionPass` for billboards."
  - id: axis-billboards
    why: "`ShadowPass` throws the shadow of an upright billboard as of any sprite, and `ReflectionPass` mirrors it into an upright quad that meets it at its foot."
  - id: segments
    why: "`SegmentShadowPass` projects every segment onto the ground as it lies, and `ReflectionPass` mirrors it in the plane; the other two passes refuse a kind of segments."
  - id: impostors
    why: "`ImpostorShadowPass` throws the shadow of an impostor as the light sees the object, from its foot; `ShadowPass`, `SegmentShadowPass`, `ReflectionPass` and `BillboardReflectionPass` refuse an impostor, and no ready-made pass mirrors one yet."
  - id: draw-order
    why: A pass draws the slots of the sprites in their sorted order, so one sort before `update()` serves the sprites and their shadow.
  - id: writing-a-feature
    why: "`definePass()` takes features without data — a mesh stage, a colour stage in `ColorOrder.Pass`, a placement —, so a shadow or a mirror image of one's own is a pass over features of one's own."
variants:
  - name: A shadow turned to the light
    description: "`passes: [ShadowPass]`: every sprite turned to face the light, then projected onto the ground, so its shadow never thins to a line."
    demo: animated-billboards
  - name: The shadow of a decal or a segment
    description: "`SegmentShadowPass` projects the sprite as it lies, not turned to the light."
  - name: The shadow of an impostor
    description: "`ImpostorShadowPass` throws the outline of the object as the light sees it, from its foot, whatever the camera sees."
  - name: A reflection of flat sprites
    description: "`ReflectionPass` mirrors the placed vertex at `mirrorPlane`, darkened by `reflectionColor`."
    demo: sprite-reflection
  - name: A reflection of billboards
    description: "`BillboardReflectionPass` keeps the mirror image facing the camera, as large as the sprite on screen."
    demo: vector-balls
  - name: A second light
    description: "`definePass()` with `ShadowPass` spread in, a `name` and `uniformNames` of its own: a copy of the pass whose uniforms have other names."
  - name: A pass left out for a frame
    description: "A `visible` hook, as `shadowFallsOnPlane` leaves the shadow out while the light is below the ground."
  - name: A pass of one's own
    description: "`definePass()` over features of one's own that bring no data and draw the sprites of the kind."
---

A pass is another way to draw the sprites of a kind: a child mesh over the same pool and geometry,
with a material of its own that projects or mirrors the placed vertex and recolours the sprite.
Five ship — a shadow turned to the light, a shadow as the sprite lies, the shadow of an impostor as the
light sees the object, a reflection of flat sprites and one of billboards. The sprite data goes up once
a frame for all of them, each pass costs two draw calls, and the shadow of an animated sprite shows the
frame the sprite shows.

## Good for

- Shadows under characters, trees and enemies, thrown by a sun that circles the scene or a lamp
  that glides along a ceiling.
- Grass whose shadows sway with it: the pass draws the mesh stages of the kind, the wind included.
- The shadows of a forest of [impostors](impostors.md), each the outline of its tree as the sun sees it.
- A waterline or a glossy floor that mirrors the sprites above it.
- Shadows of a moon and a lamp at once, each through a renamed copy of the pass.
- A glowing sprite above a mirror floor: its reflection glows as dimmed as it is drawn (`reflectionColor`), its shadow does not glow.

## Not for

- A shadow on a bounded ground — an island, a table, a platform: `groundPlane` is an infinite plane,
  and a shadow beyond the edge of the ground mesh hangs in the air; keep the sprites back from the
  edge, or let the ground reach past every shadow.
- Overlapping shadows that darken only once, or a light per sprite: two transparent shadows darken
  each other, and a uniform holds for the whole mesh — shadows drawn into a render target of one's
  own, sprites under different lights in different meshes.
- Sprites below the plane: the projection still draws a shadow for them, since only a vertex knows
  its side — keep the sprites on the side the normal of the plane points to.
- A kind of segments under `ShadowPass` or `BillboardReflectionPass`: both refuse it —
  `SegmentShadowPass` and `ReflectionPass` draw it.
- The reflection of [impostors](impostors.md): no ready-made pass mirrors one yet, and
  `ReflectionPass` and `BillboardReflectionPass` refuse them. Their shadow is `ImpostorShadowPass`; `ShadowPass` and
  `SegmentShadowPass` refuse them.
- A lake or a wet street that mirrors everything around it: [Water](../open-world/water.md).

## Saves you from

A second mesh over the same instanced buffers with a shader of its own, a planar projection that
stays finite under a point light, each sprite turned to the light before it is projected, the
mirror image of a billboard that still faces the camera, and the `DoubleSide` and polygon offset
without which the shadow is culled or fights the ground.
