---
id: stage-2d
title: A stage — a scene seen through a projection
topic: stages
since: 0.18.1
exports:
  - Stage2D
  - OnStageResize
  - IStageResize
  - StageResizeProps
  - OnStageFirstFrame
  - IStageFirstFrame
  - OnStageUpdateFrame
  - IStageUpdateFrame
  - StageUpdateFrameProps
  - OnStageCameraPlaced
  - IStageCameraPlaced
  - StageCameraPlacedProps
  - OnStageAfterCameraChanged
  - IStageAfterCameraChanged
  - StageAfterCameraChangedArgs
  - OnStageAfterSceneChanged
  - IStageAfterSceneChanged
  - StageAfterSceneChangedArgs
builds: [boomer-shooter]
demos: [display-minimal, stage-projections, ui-panels, boomer-shooter-corridor]
guide:
  - stages.md#a-first-stage
  - stages.md#changing-the-fit-while-it-runs
  - stages.md#a-camera-that-follows
  - stages.md#a-camera-of-your-own
  - stages.md#when-the-stage-draws-nothing
  - stages.md#events
  - stages.md#who-disposes-what
  - stages.md#pitfalls
combinesWith:
  - id: projections
    why: "The projection builds the camera of the stage on the first resize with an area and places it on every resize; a new fit takes effect after `stage.needsUpdate = true`."
  - id: stage-renderer
    why: "A renderer handed the display resizes, updates and draws the stage on every frame, so the stage needs no frame handler of its own."
  - id: camera-rig
    why: "`OnStageCameraPlaced` gives the rig a tilted rest to compose over, and `OnStageUpdateFrame` a shake for the draw of one frame; the rig never reads its camera back."
  - id: dynamic-atlas
    why: "`upload()` in the `OnStageUpdateFrame` of the stage copies the changed cells of the atlas before the frame draws them."
  - id: stage-post-process
    why: "`stage.postProcess = look` gives the stage an effect of its own, drawn wherever the stage is drawn — as a layer of a director, under a composing renderer, as the stage of a mask."
  - id: stage-masks
    why: "`StageMask.inWorldOf()` draws a mask scene through the camera of the stage at each draw: a flashlight cone that stays on the level while the camera moves."
variants:
  - name: A scene through a projection
    description: "`new Stage2D(projection)`: the projection builds the camera for the size of the container and places it again whenever that changes."
    demo: display-minimal
  - name: A camera you place yourself
    description: "`new Stage2D()` and `stage.camera = camera`: no projection touches the camera, and the stage keeps `width` and `height` at 0."
    demo: boomer-shooter-corridor
  - name: A camera that follows
    description: "A listener of `OnStageUpdateFrame` moves the camera along the plane after the projection has placed it, for the draw of that frame."
  - name: A rest at an angle
    description: "A listener of `OnStageCameraPlaced` turns the camera after every placement, so the tilt holds through every resize."
  - name: Per-frame code of the scene
    description: "A listener of the stage for `OnStageUpdateFrame`, added with `on()`, runs once per frame with a camera, before the stage is drawn."
    demo: ui-panels
---

A `Stage2D` holds a `THREE.Scene` and the camera its projection builds and places for the size of
the container — the canvas, in CSS pixels. A resize, a new projection or a changed fit places the
camera again by itself, and the events of the stage tell code of your own when the view changed
(`OnStageResize`), when another camera or scene took over (`OnStageAfterCameraChanged`,
`OnStageAfterSceneChanged`), when the camera was placed and when a frame is about to be drawn —
`OnStageFirstFrame` once, kept for a late listener.

## Good for

- Every scene of the library is drawn as a stage: a stage renderer, [a
  director](../director/stage-director.md) and [a mask](../masks-and-post-process/stage-masks.md)
  each take one.
- A level of 640 × 360 units that keeps its view on any canvas, without a resize handler for the
  camera.
- A first-person camera the game moves itself, on a stage without a projection — the corridor of
  the boomer shooter.
- A camera that follows a player along the plane, written in every frame after the projection has
  placed it.
- A view tilted a few degrees up the plane, kept through every resize.

## Not for

- Eased moves between viewpoints, a follow with lag, a walk to a camera of a `.glb`: [The camera
  rig](../camera/camera-rig.md) — on a stage with a rig, a write of your own into the camera lasts
  one frame.
- A picture drawn with the Canvas 2D API: [A 2D canvas as a stage](canvas-2d-stage.md).
- A scene drawn by other means than a `THREE.Scene` and one camera: [Stages and projections of your
  own](stages-of-your-own.md).

## Saves you from

A resize handler that works the frustum or the field of view out of the canvas size and the view
you want, a new camera when the projection builds another kind, and a hook between the placement of
the camera and the draw for the moves of each frame.
