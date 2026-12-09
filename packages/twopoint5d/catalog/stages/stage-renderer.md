---
id: stage-renderer
title: The stage renderer — several stages in one frame
topic: stages
since: 0.9.0
exports:
  - StageRenderer
  - StageItem
  - StageRendererParentType
  - OnStageAdded
  - IStageAdded
  - StageAddedProps
  - OnStageRemoved
  - IStageRemoved
  - StageRemovedProps
  - OnAddToParent
  - IAddToParent
  - OnRemoveFromParent
  - IRemoveFromParent
builds: [website-visual]
demos: [display-minimal, display-multi, stage-nested-pipelines]
guide:
  - stages.md#a-first-stage
  - stages.md#several-stages-in-one-frame
  - stages.md#layers
  - stages.md#render-order
  - stages.md#nested-renderers
  - stages.md#clearing
  - stages.md#off-screen-outputrendertarget
  - stages.md#events
  - stages.md#who-disposes-what
  - stages.md#pitfalls
combinesWith:
  - id: display
    why: "`new StageRenderer(display)` hooks into the frame loop of the display: every resize reaches the stages with the pixel ratio, every frame updates and draws them."
  - id: stage-2d
    why: "The renderer hands each stage its size and pixel ratio, and the projection of the stage turns them into a view and a camera."
  - id: clear-stage
    why: "A `ClearStage` between two stages of the renderer clears what it names — the depth by default —, so a HUD lies on top of the world whatever its depth."
  - id: stages-of-your-own
    why: "Anything with a `name`, a `resize()`, an `updateFrame()` and a `renderTo()` is sized, ticked, ordered and drawn beside the stages of the library."
  - id: post-processing
    why: "A `pipeline` on the renderer works on the whole picture, with a `buildOutputNode` on a pass per stage, and nested renderers with a pipeline each give an effect per layer, composed once at the top."
  - id: stage-director
    why: "A renderer of the world and the HUD goes into the stack of a director as one layer, with its order, its clear and its pipeline kept."
variants:
  - name: Layers in one frame
    description: "`setClearColor(…).add(background).add(world).add(ui)`: one clear before the first stage, each stage drawn over the ones before it, all of them sharing the depth buffer."
  - name: An order by name
    description: "`renderOrder = 'background,world,*,ui'` sorts the stages by their `name`, whatever the order of `add()`."
  - name: Nested renderers
    description: "`new StageRenderer(root)`: a renderer is a stage itself, with stages, an order and a clear of its own."
    demo: stage-nested-pipelines
  - name: A canvas that lies over the page
    description: "`setClearColor(null, 0)` clears to transparent."
  - name: Off-screen
    description: "`outputRenderTarget` sends the picture into a `RenderTarget` — a minimap, a screenshot, a texture on a mesh of another stage."
---

A `StageRenderer` draws a list of stages — `Stage2D`s, clears, nested renderers, stages of your
own — one after another into the canvas or into a render target, and announces a stage that joins
or leaves it as `OnStageAdded` and `OnStageRemoved`, its own arrival at a host or a parent renderer
and its leaving as `OnAddToParent` and `OnRemoveFromParent`. Handed a display, it passes the
size and the pixel ratio of the display on to every stage and updates and draws them on every
frame. Its own clear — once `setClearColor()` turns it on — runs once, before the first stage, and
it takes a post-processing pipeline where the picture needs one.

## Good for

- Every stage reaches the canvas through a renderer or [a director](../director/stage-director.md):
  `new StageRenderer(display).add(stage)` is the whole frame loop.
- A backdrop, the world and a HUD as stages of their own, each with its own projection, drawn in a
  fixed order.
- A group of stages that come and go together — the HUD — as one nested renderer.
- A canvas that lies transparent over the HTML of a page.
- A minimap or a picture in a picture, drawn into a render target and used as a texture.

## Not for

- Layers that change through fades, wipes and a pause menu over a frozen game: [The stage
  director](../director/stage-director.md) and its transitions.
- An app that keeps its own frame loop or its own `WebGPURenderer`: [A frame loop of your
  own](stage-renderer-host.md).
- A scene that mostly stands still: a renderer handed the display draws every frame — make it a
  layer of [the stage director](../director/stage-director.md) under [Drawing on
  demand](../display/drawing-on-demand.md), or drive it from [a frame loop of your
  own](stage-renderer-host.md).
- The order of the sprites within one mesh: [Draw order](../sprites/draw-order.md).

## Saves you from

A frame handler that resizes, updates and draws every scene in order, one clear per frame with
`renderer.autoClear` held off while the stages draw, the clear color and alpha restored after it,
and the render target switched for an off-screen picture and back.
