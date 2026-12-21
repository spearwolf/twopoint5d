---
id: glitch
title: Glitch
topic: sprite-features
since: unreleased
exports: [Glitch, GlitchApi]
builds: [demo-effects]
demos: [hacker-wood]
guide:
  - sprites.md#glitch
combinesWith:
  - id: dissolve
    why: "A dissolve cuts holes through a noise and a glitch breaks up what is left, the glowing edge of the cut included: an object that burns away can flicker and slip while it goes."
  - id: feature-meshes
    why: "One `Glitch` feature drives a mesh kind and a sprite kind alike: a model of one's own and its sprite stand-in slip in the same bands by the same attribute."
  - id: impostor-field
    why: "`Glitch` listed once in `features` breaks up the near models and the far impostors in the same bands, and their shadows go with them."
---

`Glitch` breaks a sprite or a model up like a broken render: bands of it slip sideways, fringes of cyan and
magenta run along their edges, the brightness flickers, scanlines cross it and blocks drop out. `glitch`
runs from 0, whole, to 1, gone. No texture: the bands are cut by the height above the foot, in the shader.

## Good for

- An object that breaks away and comes back, on sprites and models alike: a unit that teleports, a tree
  that is hit.
- A hacked world: a forest or a ruin that flickers and slips while it is under attack.

## Not for

- A glitch of the whole picture: a post effect of the stage, which a feature of one object does not give.

## Saves you from

Two shaders of bands, fringes and dropped blocks, one for the model and one for its impostor, kept in
step by hand so that the two forms break up alike.
