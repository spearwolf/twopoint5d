---
id: post-processing
title: Post-processing pipelines — the whole picture, composed, nested
topic: masks-and-post-process
since: 0.21.0
exports: [RootRenderPipeline, StageRendererBuildOutputNode, StageRenderTargetPool]
builds: [demo-effects]
demos: [stage-postprocessing, stage-nested-pipelines, stage-masks-without-director]
guide:
  - stages.md#post-processing
  - stages.md#a-pipeline-on-the-whole-picture
  - stages.md#sharing-the-internal-target-stagerendertargetpool
  - stages.md#composed-one-pass-per-stage-buildoutputnode
  - stages.md#a-builder-of-your-own
  - stages.md#adding-up-layers-rootrenderpipeline
  - stages.md#nested-pipelines-an-effect-per-layer
  - stages.md#one-writer-per-canvas
  - stages.md#what-a-pipeline-costs
  - stages.md#who-disposes-what
  - stages.md#pitfalls
  - display.md#pipelines
combinesWith:
  - id: stage-renderer
    why: "The pipeline is a property of the renderer: `pipeline` alone works on the whole picture, with `buildOutputNode` every stage is a pass of its own, and a nested renderer with a pipeline is one texture in the composition of its parent."
  - id: bloom
    why: "`createBloomOutputNodeBuilder()` is a ready-made `buildOutputNode`: the passes added up with a bloom on top, and the bloom of the last rebuild released."
  - id: stages-of-your-own
    why: "Under a composing pipeline a stage of your own takes part through `asPassNode()`; one without it is refused with a `TypeError` that names it."
  - id: stage-post-process
    why: "A `Stage2D` with a `postProcess` hands the composing renderer the node of its look as its pass, so a look per stage and one effect over all of them go together."
  - id: stage-director
    why: "A `StageRenderer` with a pipeline of its own goes into the stack as a layer, and the director composes its output like any other — a bloom of the level alone."
  - id: stage-masks
    why: "`createMaskNode(content, mask)` in a `buildOutputNode` of your own shows one pass only where another draws."
  - id: transition-effects-of-your-own
    why: "`createTransitionNode(effect, a, b)` in a `buildOutputNode` of your own blends two passes by a progress uniform you drive."
variants:
  - name: An effect on the whole picture
    description: "`sr.pipeline = new RenderPipeline(renderer)` and no `buildOutputNode`: the stages draw into one internal target, and the pipeline works on its texture — no TSL needed."
  - name: Composed, one pass per stage
    description: "`buildOutputNode(stagePasses)` gets the pass node of every stage in the render order and answers the output node of the pipeline."
    demo: stage-postprocessing
  - name: Adding up layers
    description: "A `RootRenderPipeline` instead of a `RenderPipeline` composes the passes additively, without a callback."
    demo: stage-nested-pipelines
  - name: Nested pipelines
    description: "A child renderer with a pipeline of its own renders its layer with its effect into a texture, and the root composes it with the others: the world blooms, the UI does not."
    demo: stage-nested-pipelines
  - name: A builder of your own
    description: "A callback of TSL over the passes — a masked wall and the light of candles, in the demo; what it builds on the GPU it releases itself."
    demo: stage-masks-without-director
  - name: One internal target for several renderers
    description: "A `StageRenderTargetPool` set as `internalTargetPool` lets renderers of one size in the whole-picture mode share their target."
---

A `StageRenderer` takes a three.js `RenderPipeline` as `pipeline`. On its own it works on the whole
picture: the stages draw into one internal target, and the pipeline runs on that. With a
`buildOutputNode` callback — or as a `RootRenderPipeline` — every stage becomes a pass node of its
own, composed in TSL; and renderers with a pipeline each, nested under a composing parent, give an
effect per layer, composed once at the top, where tone mapping and the output encoding apply once.

## Good for

- A bloom, a color grade or a film grain over everything a canvas shows.
- An effect on the world that leaves the HUD above it untouched: the world in a nested renderer with
  its own pipeline.
- Layers composed by a TSL graph of your own — one stage masked by another, a blend of two scenes.
- Several renderers of one size, each with a pipeline on its whole picture, on one internal target
  instead of one each.

## Not for

- An effect that belongs to one `Stage2D` wherever it is drawn — a layer of a director, the
  stage of a mask: [An effect on one stage](stage-post-process.md).
- Screens that change through fades, wipes and a pause menu: [The stage
  director](../director/stage-director.md), which composes its layers in pipelines of its own.

## Saves you from

A render target per stage resized with the drawing buffer, the pass nodes collected in the render
order and composed again whenever a stage is added, removed, renamed or gets a new scene or camera,
tone mapping held off and the working color space set while children draw, and an internal target
shared between renderers that draw one after another.
