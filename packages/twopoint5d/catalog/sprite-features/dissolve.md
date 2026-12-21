---
id: dissolve
title: Dissolve
topic: sprite-features
since: unreleased
exports: [Dissolve, DissolveApi]
builds: [demo-effects]
demos: [gale-wood]
guide:
  - sprites.md#dissolve
combinesWith:
  - id: fade-and-flash
    why: "A dissolve cuts holes through a noise where a fade lowers the alpha of the whole, and its edge glows like a flash that moves with the cut."
  - id: feature-meshes
    why: "One `Dissolve` feature drives a mesh kind and a sprite kind alike: a model of one's own and its sprite stand-in grow in or burn away by the same attribute."
  - id: glitch
    why: "A glitch breaks up what a dissolve leaves, the glowing edge of the cut included: an object that burns away can flicker and slip while it goes."
variants:
  - name: Growing in
    description: "`dissolve` eased from 1 to 0 over a second: the object builds itself out of the noise."
  - name: Burning away
    description: "`dissolve` eased from 0 to 1 with a wide `dissolveEdge` and a hot `dissolveEdgeColor`: an ember edge eats the object."
---

`Dissolve` cuts a sprite or a model through a 3D noise: `dissolve` runs from 0, whole, to 1, gone, and the
fragments under the noise value are dropped, a band of `dissolveEdge` above the cut glowing in
`dissolveEdgeColor`. No texture: the noise is worked out in the shader from the base position, the same on every browser and device.

## Good for

- Spawning and vanishing on sprites and models alike: a tree that grows in, a unit that burns away.
- One effect for the near models and the far impostors of a forest, cut by the same `dissolve`.

## Not for

- A plain fade of the whole object: [Fade and flash](fade-and-flash.md), `Fade`.

## Saves you from

A noise texture and a discard written into the shader of every model and every sprite kind, once
for each form.
