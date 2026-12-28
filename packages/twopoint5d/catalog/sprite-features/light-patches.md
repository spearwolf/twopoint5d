---
id: light-patches
title: Patches of light drifting over a scene
topic: sprite-features
since: 0.29.0
exports: [LightPatches, lightPatchesAt, LightPatchesUniforms]
builds: [demo-effects, strategy-2-5d]
demos: [gale-wood]
guide:
  - sprites.md#patches-of-light-lightpatches
combinesWith:
  - id: waves
    why: "One `windDirection` and one `time` turn the sway and the drift: the patches of light drift the way the grass leans."
  - id: feature-meshes
    why: "One `LightPatches` feature darkens a model of one's own and its sprite stand-in by the same patch where they stand."
  - id: impostor-field
    why: "`LightPatches` listed once in `features` darkens the near models and the far impostors by the same patches: an impostor reads its patch at the surface it shows, so the hand-over keeps the patch."
  - id: sprite-field
    why: "A meadow of a `SpriteField` lies under drifting light: its ground reads `lightPatchesAt(positionWorld, field.uniforms!)` and follows every `setUniform()`."
  - id: ground-shadow-map
    why: "The shadows of the trees lie still; the patches of light drift over them, over the trees and over the ground."
  - id: gusts
    why: "One `setUniform('windDirection', wind.x, wind.z)` lets the patches of light drift the way the gusts of a `Wind` run."
---

Light that moves over a still scene: slow patches of cloud and leaf shadow drift over the ground with the
wind and darken whatever stands in them. One feature runs on a sprite kind and a mesh kind alike, and
`lightPatchesAt()` darkens a plain material, the ground, by the very same patches.

## Good for

- A still forest or meadow that should feel alive under passing clouds.
- The ground and what stands on it, sprites and models, darkening as one.

## Not for

- The shadow of one object on the ground: [Ground shadows](../sprites/ground-shadow-map.md).
- Lighting that comes from a light of the scene: a `MeshStandardMaterial` with the lights of three.js; no
  entry of the library stands in for it.

## Saves you from

A noise written into the shader of every sprite kind, of every model material and of the ground, and kept
in step by hand: one clock, one wind and one factor for all of them.
