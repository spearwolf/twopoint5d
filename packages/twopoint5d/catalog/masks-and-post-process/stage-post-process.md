---
id: stage-post-process
title: An effect on one stage — a look of its own
topic: masks-and-post-process
since: unreleased
exports:
  - StagePostProcess
  - StagePostProcessInput
  - OnStageAfterPostProcessChanged
  - IStageAfterPostProcessChanged
  - StageAfterPostProcessChangedArgs
builds: [demo-effects]
demos: [stage-post-process-etching]
guide:
  - stages.md#an-effect-on-one-stage
  - stages.md#a-layer-with-a-look-of-its-own
  - stages.md#a-blur-behind-a-menu
  - stages.md#one-look-on-several-stages
  - stages.md#more-than-the-color-mrt
  - stages.md#where-it-draws
  - stages.md#reference-1
  - stages.md#one-writer-per-canvas
  - stages.md#events
  - stages.md#who-disposes-what
  - stages.md#pitfalls
combinesWith:
  - id: stage-2d
    why: "`stage.postProcess = look` makes the look a property of the stage: whatever draws the stage — a director, a transition, a mask, a composing renderer — gets the processed picture."
  - id: stage-director
    why: "A layer with a look of its own, below a caption without one, and a transition that mixes two processed pictures; a frozen layer takes a new look without an update."
  - id: post-processing
    why: "A `Stage2D` with a `postProcess` hands the composing renderer the node of its look as its pass, so one stage etched and a bloom over all of them go together."
variants:
  - name: A layer with a look of its own
    description: "`build()` answers the node the stage draws instead of its scene pass — an etching, a night vision —, and the caption above keeps its colors."
    demo: stage-post-process-etching
  - name: A blur behind a menu
    description: "`game.postProcess = blurred` as the menu is pushed, `undefined` once it has gone: the frozen game blurs all the same."
  - name: One look on several stages
    description: "One `StagePostProcess` object on two stages, each with nodes of its own: two rooms that share a look, an iris between them."
    demo: stage-post-process-etching
  - name: More than the color
    description: "The pass of the build is its own: `pass.setMRT()` with the normals, for an outline of your own."
---

A `Stage2D` takes a post-process of its own as `postProcess`: a function from the scene pass of the
stage to the picture the stage draws, in TSL. The look then belongs to the stage, wherever it is
drawn and whatever holds it, and comes and goes with an assignment, which
`OnStageAfterPostProcessChanged` announces; what a build made on the GPU is released through the
`onDispose()` it registered, as soon as the stage lets go of it.

## Good for

- A room drawn as an etching, as night vision or color-graded, with the HUD or a caption above it
  untouched.
- The game blurred while a pause menu lies over it, and sharp again once the menu has gone.
- An outline from the normals of a scene, through an MRT of the scene pass.
- One look shared by several rooms, assigned once per stage.

## Not for

- One effect over the whole canvas, every stage under it: a pipeline of the root renderer,
  [Post-processing pipelines](post-processing.md).
- One of several stages of a renderer without a pipeline, or with one on the whole picture: the
  stage with a `postProcess` covers what the others drew — compose them with a `RootRenderPipeline`
  ([Post-processing pipelines](post-processing.md)), or make them layers of [a stage
  director](../director/stage-director.md).

## Saves you from

A nested renderer and a pipeline of its own per stage that has a look, a pass node rebuilt for a new
scene or camera, a list of the effect nodes of the last build to release when the look changes, and
the tone mapping applied once and only on the canvas.
