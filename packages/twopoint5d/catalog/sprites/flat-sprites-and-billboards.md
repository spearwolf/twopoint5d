---
id: flat-sprites-and-billboards
title: Flat sprites and billboards — where the quad lies
topic: sprites
since: 0.23.0
exports:
  - FlatPlacement
  - GroundPlacement
  - flatPlacement
  - FlatPlacementOptions
  - BillboardPlacement
  - Yaw
  - YawApi
  - Orientation
  - OrientationApi
builds: [strategy-2-5d, boomer-shooter, demo-effects]
demos: [cardboard-parade, textured-sprites, vector-balls, boomer-shooter-corridor]
guide:
  - sprites.md#flat-sprites-and-billboards
  - sprites.md#planes-and-turns
  - sprites.md#built-in-features
  - sprites.md#uploads-static-and-dynamic-attributes
combinesWith:
  - id: axis-billboards
    why: All of them bring nothing but their placement stage, so one write on a live material swaps a flat sprite, a spherical and an axis billboard for each other.
  - id: shadows-and-reflections
    why: "`ShadowPass` turns a standing sprite to the light, `SegmentShadowPass` projects a decal as it lies, and flat sprites mirror through `ReflectionPass`, billboards through `BillboardReflectionPass`."
variants:
  - name: In the plane of the mesh
    description: "`FlatPlacement` stands the quad up in XY, facing +Z: the sprites of a 2D scene."
    demo: textured-sprites
  - name: On the ground
    description: "`GroundPlacement` lays it into XZ, the top of the image towards −Z: blob shadows and footprints."
    demo: cardboard-parade
  - name: Turned one by one
    description: "`flatPlacement({orientation: 'yaw'})` with `Yaw`: walkers that turn where they walk, signs on the walls of a corridor."
    demo: cardboard-parade
  - name: Leaning off the vertical
    description: "`flatPlacement({orientation: 'quaternion'})` with `Orientation`: a signpost that leans, a fence panel that lies where it fell."
    demo: cardboard-parade
  - name: Facing the camera
    description: "`BillboardPlacement` lays the quad onto the camera's right and up."
    demo: vector-balls
  - name: Swapped on a live material
    description: "`sprites.placement = BillboardPlacement`, and `FlatPlacement` back; three serves a shader it built before from its caches."
    demo: textured-sprites
---

A kind lists one placement, which maps the local quad into the space of the mesh. A flat sprite
lies in a plane of its mesh — upright in XY or on the XZ ground — and may be turned one by one by a
yaw or a quaternion; a billboard turns about its position to face the camera. A mesh may be moved,
turned and scaled evenly, and its billboards still face the camera.

## Good for

- The sprites of a 2D game in the XY plane.
- Decals, footprints and blob shadows on the ground of a 2.5D map, under a mesh whose own transform
  stays free — it may turn and tilt as a whole.
- Signs on the walls of a corridor, fence panels around a circle, walkers that face where they go:
  each turned its own way, in one draw call.
- Vector balls and particle clouds that face the camera from wherever it orbits.

## Not for

- Characters and plants that are to stand upright under a camera that looks down: a spherical
  billboard leans back with the camera — [Axis billboards](axis-billboards.md).
- A rope, a chain or a laser from one point to another: [Segments](segments.md).
- A turn the game writes every frame on a geometry built without `attributeUsage`: `yaw` and
  `orientation` are static and go up only when marked — `attributeUsage: {dynamic: ['yaw']}` on
  [the mesh](feature-sprites.md).

## Saves you from

A vertex shader per facing — in the plane, on the ground, turned by a yaw, turned by a quaternion,
towards the camera —, the camera brought into the local space of a mesh that moves, and a material
built anew by hand to switch between them.
