---
id: stages-of-your-own
title: Stages and projections of your own
topic: stages
since: 0.9.0
exports: [IStage, IRenderable, IPassProvider, IProjection, ProjectionViewRect, OnStageDispose, IStageDispose]
guide:
  - stages.md#stages-of-your-own
  - stages.md#events
  - stages.md#pitfalls
combinesWith:
  - id: stage-renderer
    why: "Anything with a `name`, a `resize()`, an `updateFrame()` and a `renderTo()` is sized, ticked, ordered and drawn beside the stages of the library."
  - id: post-processing
    why: "Under a composing pipeline a stage of your own takes part through `asPassNode()`; one without it is refused with a `TypeError` that names it."
variants:
  - name: A stage of your own
    description: "`name`, `resize()`, `updateFrame()` and `renderTo()`: it draws with the renderer into the current target, in its place in `renderOrder`."
  - name: Under a composing pipeline
    description: "`asPassNode(renderer)` answers the node that stands for the stage in the composition; the node belongs to the stage."
  - name: A stage that announces its end
    description: "An eventized stage that emits `OnStageDispose` in its `dispose()` leaves every renderer that holds it, as a `Stage2D` does."
  - name: A projection of your own
    description: "`IProjection` gives a `Stage2D` a view and a camera of your making; `needsPlacement(camera)` for one that follows something that moves."
  - name: A renderer of your own
    description: "A subclass of `StageRenderer` overrides `renderToCurrentTarget()`, `shouldRenderPass()` or `resizeStage()`."
---

Anything that implements `IStage` and `IRenderable` goes into a `StageRenderer` beside the stages
of the library: a name for the render order, a `resize()`, an `updateFrame()` and a `renderTo()`.
`IPassProvider` lets it take part in a composing pipeline, and `IProjection` gives a `Stage2D` a
view of your own making, with the camera, the resize and the events of the stage kept.

## Good for

- A scene drawn by other code — a particle system with its own camera, an existing three.js setup
  — in the order of the other stages.
- A stage with no scene at all: a full-screen quad, a read-back between two stages.
- A view the projections of the library do not give — a camera on a path, a fisheye lens — on a
  `Stage2D`.

## Not for

- A camera placed entirely by your own code: a `Stage2D` without a projection and `stage.camera =
  camera` ([A stage](stage-2d.md)).
- A turn or a shift of the camera after the projection has placed it: `OnStageCameraPlaced` on [a
  stage](stage-2d.md).
- A plane other than the four the projections describe: a `ProjectionPlane` of your own under [the
  projections](projections.md).

## Saves you from

A second frame loop beside the renderer for one more kind of scene, with a resize handler and a
place in the draw order of its own, and the stage taken out of every renderer by hand before its
`dispose()`.
