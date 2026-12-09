---
id: stage-transitions
title: Stage transitions — fades, wipes, irises and dissolves
topic: director
since: 0.25.0
sinceIgnore: [fade]
exports:
  - StageTransition
  - StageTransitionState
  - StageTransitionEasing
  - OnStageTransitionStart
  - IStageTransitionStart
  - OnStageTransitionEnd
  - IStageTransitionEnd
  - StageTransitionProps
  - crossfade
  - fade
  - dipToColor
  - DipToColorOptions
  - wipe
  - WipeOptions
  - slide
  - SlideOptions
  - SlideMode
  - StageTransitionDirection
  - iris
  - IrisOptions
  - dissolve
  - DissolveOptions
  - lumaMask
  - LumaMaskOptions
  - pixelate
  - PixelateOptions
assets: [single-image]
builds: [adventure-escape-room, demo-effects, menus-and-screens]
demos: [stage-transitions-gallery, stage-transitions-game-menu, stage-post-process-etching]
guide:
  - stages.md#stage-transitions
  - stages.md#from-the-menu-into-the-game
  - stages.md#a-pause-menu-over-the-frozen-game
  - stages.md#a-loading-screen-that-follows-the-loader
  - stages.md#the-transition
  - stages.md#effects
  - stages.md#what-a-transition-costs
  - stages.md#events
  - stages.md#pitfalls
combinesWith:
  - id: stage-director
    why: "`show()`, `hide()`, `replace()`, `push()` and `pop()` each answer a `StageTransition`, the instant ones included, and the slots the change leaves alone stay as they are."
  - id: camera-flight
    why: "`CameraRig.across()` flies one camera from the first stage into the second while the transition blends their pictures, and follows its `reverse()` and a `progress` set by hand."
  - id: living-matte
    why: "Where a still gray texture is not enough, `matte()` takes a stage that moves as the gradient — ink that spreads, a noise that boils."
  - id: transition-effects-of-your-own
    why: "An effect of your own takes the place of a built-in one in the `effect` option, with the same handle, durations, easings, events and `precompile()`."
variants:
  - name: Crossfade and dip to a color
    description: "`crossfade()` for a pause menu that comes from nothing and goes into nothing, `dipToColor()` through black on the way back to the title."
    demo: stage-transitions-game-menu
  - name: Wipe, slide and iris
    description: "A moving edge, a picture that pushes, covers or reveals the other, a circle that opens on the next one."
    demo: stage-transitions-gallery
  - name: An iris at a point
    description: "`iris()` with a `center` opens the circle where something in the picture is — the mirror of a room, onto the world behind the glass."
    demo: stage-post-process-etching
  - name: Dissolve and pixelate
    description: "A noise per cell of `scale` pixels, a pixel dissolve at `1`, or blocks that grow to the middle and shrink again."
    demo: stage-transitions-gallery
  - name: A gradient mask
    description: "`lumaMask()` switches each pixel by the luminance of a gray texture, dark ones first: the transition masks of 2D games."
    demo: stage-transitions-gallery
  - name: Scrubbed by hand
    description: "`manual: true`, and the caller writes `progress` — a slider, the fraction a loader reports."
    demo: stage-transitions-gallery
  - name: Chained
    description: "`finished` resolves once the transition ended, cancelled or not, and the next one starts from there."
    demo: stage-transitions-gallery
  - name: Reversed
    description: "`reverse()` runs a transition back from where it stands: a menu closed while it still fades in."
---

A `StageTransition` is one change of a slot of a `StageDirector`: from a layer or from nothing, to a
layer or to nothing, through an effect, over a duration and an easing. A change without an `effect`
and a `duration` lands at once; one with an effect runs half a second by default, eased in and out,
and its handle says where it stands, can complete, cancel or reverse it, and resolves `finished` at
its end, as the director sends `OnStageTransitionStart` and `OnStageTransitionEnd`. An effect is a
description: made once, it serves every transition of every director.

## Good for

- A title screen that dissolves into the level, and a level that goes back to the title through
  black.
- A pause menu that fades in and out over the game — `fade()` from nothing and into nothing.
- A loading screen whose transition follows the loader, the fraction it reports driving the
  progress.
- The room changes of an adventure through a gradient mask, the gradient-mask transition of 2D
  games.
- A demo that changes its parts through wipes, irises and pixelation.

## Not for

- One scene into another as a whole, not slot by slot: an outer [stage
  director](stage-director.md) that changes between two inner ones.
- A switch driven by a stage that moves, not by a still texture: [A transition through a living
  matte](living-matte.md).
- A look none of the effects has — a wobble, a heat haze: [Transition effects of your
  own](transition-effects-of-your-own.md).

## Saves you from

A shader per effect that blends two render targets with premultiplied alpha, a progress eased per
frame by the delta time of the display, a promise that resolves on the end however it came, a
frozen first or last picture for the layer that comes or goes, and a run that turns back from where
it stands.
