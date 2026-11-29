---
id: axis-billboards
title: Axis billboards — upright sprites that face the camera
topic: sprites
since: 0.24.0
exports: [AxisBillboardPlacement, axisBillboardPlacement, AxisBillboardPlacementOptions]
builds: [boomer-shooter, strategy-2-5d]
demos: [boomer-shooter-corridor, swaying-grass]
guide:
  - sprites.md#axis-billboards
  - sprites.md#flat-sprites-and-billboards
  - sprites.md#passes-shadows-and-reflections
combinesWith:
  - id: flat-sprites-and-billboards
    why: "It stands in for `BillboardPlacement` and every flat placement on a live material: one write shows the spherical billboards lean back where the axis billboards stay upright."
  - id: table-frame
    why: "With `Yaw` and `tableFrame({views: 8})` reading a `FrameTable`, an enemy rendered from eight directions stands upright under an axis billboard and shows the side the camera sees."
  - id: shadows-and-reflections
    why: "`ShadowPass` throws the shadow of an upright billboard as of any sprite, and `ReflectionPass` mirrors it into an upright quad that meets it at its foot."
  - id: grid-base
    why: "Under an axis billboard, plants on `gridBase({columns: 1, rows: n})` stand upright towards the camera and bend in the wind under a `wave()`."
variants:
  - name: Upright along +Y
    description: "`AxisBillboardPlacement`, for a ground in XZ."
    demo: boomer-shooter-corridor
  - name: Upright along +Z
    description: "`axisBillboardPlacement({axis: 'z'})`, for a scene laid out in the XY plane."
  - name: Standing on their feet
    description: "`baseArgs: [0.5, 0.5, 0, 0.5]` on the mesh puts the pivot at the bottom edge, so the quad stands on its position."
    demo: swaying-grass
---

An axis billboard — a cylindrical one — turns about an up axis of its mesh to face the camera and
stays upright, where a spherical billboard leans back with a camera that looks down, and a
character seems to float or sink at its feet. It is the look of sprites in a 3D world, of Doom and
of Paper Mario; it takes no data of its own and works under a perspective and an orthographic camera
alike.

## Good for

- The enemies of a boomer shooter, upright at any pitch of the camera.
- Characters, trees and grass of a 2.5D map under a camera that looks down at the scene.
- Directional sprites rendered from eight sides, which show the side the camera sees.

## Not for

- A sprite that lies on the ground or hangs on a wall: [Flat sprites and
  billboards](flat-sprites-and-billboards.md).
- A camera that looks straight along the axis — straight down onto a ground in XZ: the sprite is a
  line there; flat sprites on the ground ([Flat sprites and
  billboards](flat-sprites-and-billboards.md)).

## Saves you from

The cross product of the axis and the direction to the camera per vertex, the camera position
brought into the local space of a mesh that moves, and a fallback where the camera looks along the
axis and that direction is undefined.
