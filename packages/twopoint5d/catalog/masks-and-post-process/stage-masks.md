---
id: stage-masks
title: Stage masks — a layer that shows where a stage draws
topic: masks-and-post-process
since: 0.25.0
exports: [StageMask, StageMaskOptions, StageMaskCoverageSource, createMaskNode, MaskNodeOptions]
builds: [strategy-2-5d, demo-effects]
demos:
  - stage-masks-spotlight
  - stage-masks-flashlight
  - stage-masks-portal
  - stage-masks-rift
  - stage-masks-shared
  - stage-masks-frozen
  - stage-masks-resolution
  - stage-masks-without-director
guide:
  - stages.md#stage-masks
  - stages.md#a-fog-of-war-over-a-level
  - stages.md#a-rift-into-a-second-world
  - stages.md#one-mask-on-two-slots
  - stages.md#a-frozen-mask
  - stages.md#masks-in-the-world
  - stages.md#a-flashlight-in-a-level
  - stages.md#a-portal-into-a-second-world
  - stages.md#reference-2
  - stages.md#the-mask
  - stages.md#masks-on-a-slot
  - stages.md#run-and-freeze-a-mask
  - stages.md#a-mask-at-a-share-of-the-resolution
  - stages.md#no-hitch-precompile-with-masks
  - stages.md#what-a-mask-costs
  - stages.md#masks-without-a-director
  - stages.md#who-disposes-what
  - stages.md#pitfalls
combinesWith:
  - id: stage-director
    why: "`setMask(level, mask)` masks the slot, not the layer: `replace(level, nextLevel)` keeps the fog and changes the view behind it, and a transition in the slot runs inside the mask."
  - id: living-matte
    why: "The same `StageMask` drives a transition through `matte()`, and its `progress` hands the eased progress of that transition to the stage."
  - id: transition-effects-of-your-own
    why: "An effect that names the mask in `masks` reads its coverage through `input.mask()`: a heat haze that bends the picture where the stage draws."
  - id: stage-2d
    why: "`StageMask.inWorldOf(level, scene)` draws a scene of the mask through the camera of the `Stage2D` at each draw, so a flashlight cone stays on the joists of the level while the camera moves."
  - id: post-processing
    why: "`createMaskNode(content, mask)` masks one pass by another in a `buildOutputNode` of your own, under a composing renderer without a director."
variants:
  - name: A fog of war
    description: "A stage of soft white blobs on transparent black masks the slot of the level: the level shows inside them, the director's clear or the slots below it outside."
    demo: stage-masks-spotlight
  - name: A rift into a second world
    description: "The mask on the upper of two layers lets the second world show where a stage draws; the same stage under `invert: true` cuts the first world out."
    demo: stage-masks-rift
  - name: A flashlight in the world
    description: "`StageMask.inWorldOf(level, scene)`: a cone placed in the coordinates of the level, drawn through its camera, whatever that camera does."
    demo: stage-masks-flashlight
  - name: A portal
    description: "A mask in the world of the hallway on the slot of the moor: the painting at the end of the hall stays on its wall, and the moor shows through it."
    demo: stage-masks-portal
  - name: One mask on two slots
    description: One mask stage drawn once and sampled by every slot it lies on — an ink vignette over the level and the HUD alike.
    demo: stage-masks-shared
  - name: A frozen mask
    description: "`director.freeze(maskStage)` draws it once and samples that picture from then on; three masks read its `'alpha'`, `'red'` and `'blue'`."
    demo: stage-masks-frozen
  - name: A mask at a share of the resolution
    description: "`scale: 0.5` draws the mask stage at a quarter of the memory; a soft fog looks the same, a hard edge shows the grid."
    demo: stage-masks-resolution
  - name: Without a director
    description: "`createMaskNode(content, mask, {source, invert})` in a `buildOutputNode` of your own: a haunted wallpaper that shows only where the candles glow."
    demo: stage-masks-without-director
---

A `StageMask` makes a stage the mask of a slot of a `StageDirector`: the stage draws as any stage
does — sprites, meshes, a 2D canvas — and the alpha, the luminance or one channel of its picture
says how much of the slot shows, from nothing to all of it. A mask costs a texture fetch and a
multiplication in the one quad the director composes, no pass and no full-screen draw of the masked
layer, and one mask serves as many slots as it lies on.

## Good for

- A fog of war that reveals the level around the player and every torch, the unexplored dark
  beneath it.
- A flashlight cone or a portal disc that lies in the world of a level and moves with its camera.
- A rift, a crack or a mirror through which a second world shows, growing as the stage draws it.
- A vignette or the porthole of a painted screen, drawn once and frozen.

## Not for

- A mask that only switches the picture during a transition: [A transition through a living
  matte](../director/living-matte.md), whose stage draws from the call to the end of the transition.
- A whole layer that fades in or out, alike at every pixel: `fade()` of [Stage
  transitions](../director/stage-transitions.md) — `setMask()` itself lands at once.

## Saves you from

A render target per mask and a TSL graph that multiplies each masked layer by its coverage, rebuilt
for every combination of masks, a second draw of a mask stage that two slots share, a camera of the
level copied into a mask scene each frame, and a pass target at a fraction of the size of the
drawing buffer for a fog that needs no more.
