---
id: clear-stage
title: A clear between two stages
topic: stages
since: 0.21.0
exports: [ClearStage, ClearStageOptions]
builds: [boomer-shooter, strategy-2-5d]
guide:
  - stages.md#layers
  - stages.md#clearing
  - stages.md#pitfalls
combinesWith:
  - id: stage-renderer
    why: "A `ClearStage` between two stages of the renderer clears what it names — the depth by default —, so a HUD lies on top of the world whatever its depth."
variants:
  - name: The depth alone
    description: "`new ClearStage()`: the stages after it lie on top of the ones before, and the picture of those stays."
  - name: Color or stencil as well
    description: "`new ClearStage({color: true, stencil: true})`; the stencil only where the target has one."
---

A `ClearStage` sits between two stages of a renderer and clears the buffers it names — the depth
buffer by default, the color and the stencil on request. The stages of a renderer share one depth
buffer, so without it a stage drawn later still loses against the depth of an earlier one.

## Good for

- A HUD, a crosshair or a dialog over a 3D corridor whose walls would otherwise cut into it.
- The UI of a strategy game over a tilted map whose tiles lie closer to the camera than the UI.

## Not for

- Stages under a composing pipeline — a `RootRenderPipeline` or a `buildOutputNode`, see
  [Post-processing pipelines](../masks-and-post-process/post-processing.md): refused there, since
  every stage draws with a depth buffer of its own and nothing needs a clear.
- The clear of the whole frame: the own clear of [the stage renderer](stage-renderer.md), which runs
  once before its first stage.

## Saves you from

A stage of your own whose `renderTo()` calls `renderer.clear(false, true, false)` between the
world and the HUD.
