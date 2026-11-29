---
id: living-matte
title: A transition through a living matte
topic: director
since: 0.25.0
exports: [matte, MatteOptions]
builds: [demo-effects]
demos: [stage-masks-matte-ink, stage-masks-matte-threshold, stage-masks-matte-3d, stage-transitions-gallery]
guide:
  - stages.md#a-transition-through-a-living-matte
  - stages.md#the-progress-of-a-mask
  - stages.md#no-hitch-precompile-with-masks
  - stages.md#what-a-mask-costs
  - stages.md#pitfalls
combinesWith:
  - id: stage-masks
    why: "The matte is a `StageMask`: its `source` says what of the picture counts, and `mask.progress` hands the eased progress to the stage, so its shapes grow with the transition at any duration, easing or `manual` progress."
  - id: stage-transitions
    why: "`matte()` goes into the `effect` option like every effect, with the same handle, durations and easings — a still gray texture is `lumaMask()`, a stage that moves is `matte()`."
variants:
  - name: Ink that spreads
    description: "`'coverage'`, the default: the share of `to` at a pixel is what the stage covers there — blots that grow by `mask.progressNode` on the GPU."
    demo: stage-masks-matte-ink
  - name: A noise that boils
    description: "`mode: 'threshold'`: the coverage says when a pixel switches, as the gray of `lumaMask()` does, while the stage keeps moving under the sweep."
    demo: stage-masks-matte-threshold
  - name: A 3D scene as the matte
    description: "A mirror that shatters at the camera, each shard a window onto the next world: the matte stage is a scene with a perspective camera and a pipeline of its own."
    demo: stage-masks-matte-3d
---

`matte({mask})` is a transition effect whose switch is a stage that lives: a `StageMask` over a
stage that draws ink blots, a hand that wipes, flames that eat the picture. In its default mode the
coverage of that stage is the share of the incoming picture, and the effect holds both ends itself;
in `'threshold'` mode the coverage says when each pixel switches. The director draws the mask stage
only from the call that starts the transition to its end.

## Good for

- A title card that ink spreads over into the level, the blots growing by the progress of the
  transition.
- A sonar sweep, a boiling noise or pulse rings that turn one scene into another, pixel by pixel.
- Glass that shatters into the next world, the shards a 3D scene under a camera of its own.

## Not for

- A switch by a still image — a radial, stripes, a spiral: `lumaMask()` of [Stage
  transitions](stage-transitions.md), which draws no stage.
- A layer that shows only where a stage draws, with no transition: a mask on the slot, [Stage
  masks](../masks-and-post-process/stage-masks.md).

## Saves you from

A render target the mask stage draws into while a transition runs and not before, a progress uniform
fed to its materials every frame from the eased progress of the transition, a threshold blend per
pixel, and the end of the transition held at the full picture where the stage never covered it.
