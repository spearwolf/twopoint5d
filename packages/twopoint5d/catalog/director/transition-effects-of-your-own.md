---
id: transition-effects-of-your-own
title: Transition effects of your own
topic: director
since: 0.25.0
exports:
  - StageTransitionEffect
  - StageTransitionInput
  - StageTransitionSource
  - StageMaskSource
  - createTransitionNode
  - StageTransitionSourceNode
  - TransitionNode
builds: [demo-effects]
demos: [stage-transitions-gallery, stage-masks-heat-haze]
guide:
  - stages.md#an-effect-of-your-own
  - stages.md#an-effect-that-reads-a-mask
  - stages.md#without-a-director
  - stages.md#pitfalls
combinesWith:
  - id: stage-transitions
    why: "An effect of your own takes the place of a built-in one in the `effect` option, with the same handle, durations, easings, events and `precompile()`."
  - id: stage-masks
    why: "An effect that names masks in `masks` reads their pictures through `input.mask()`, and the director draws their stages while the transition runs."
  - id: post-processing
    why: "`createTransitionNode(effect, a, b)` puts an effect between two passes of a composing renderer, its progress a uniform you drive."
variants:
  - name: An effect of your own
    description: "`{name, build({from, to, progress, uv})}` answers a premultiplied color, `from` at progress 0 and `to` at 1 — in the demo, a wobble of the uv."
    demo: stage-transitions-gallery
  - name: An effect that reads a mask
    description: "`masks: [mask]` and `input.mask(mask).coverage(uv)`: heat rising from a vent bends both pictures where a living stage draws."
    demo: stage-masks-heat-haze
  - name: Without a director
    description: "`createTransitionNode(effect, from, to)` builds the node of an effect for a `buildOutputNode` of your own and answers its progress uniform."
---

An effect is one TSL function from two sources and a progress to a premultiplied color: it samples
the layer a transition leaves and the one it brings at any uv, and answers `from` at progress 0 and
`to` at progress 1. A `StageDirector` builds it into the one quad that composes its stack, and an
effect may name stage masks and read their pictures, too. `createTransitionNode()` builds the same
node for a pipeline of your own, without a director.

## Good for

- A transition with the look of one game — a wobble, a page curl, a burn along a noise — beside
  the ones that come with the library.
- A heat haze, a ripple or a glow that a living mask stage drives across the change.
- A crossfade or a wipe between two stages of a composing renderer, driven by a uniform.

## Not for

- A fade, a wipe, an iris, a dissolve or a gradient mask: the built-in effects of [Stage
  transitions](stage-transitions.md).
- A switch decided by a stage that moves, with no shader of your own: [A transition through a
  living matte](living-matte.md).

## Saves you from

A full-screen pass of your own per transition with two render targets bound, the sources masked to
transparent black outside the picture, a progress uniform written every frame, and the bookkeeping
of when the nodes of the effect release their GPU memory — the director calls its `dispose(node)`
as it lets go of a shape.
