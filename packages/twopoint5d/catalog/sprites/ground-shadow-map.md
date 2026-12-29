---
id: ground-shadow-map
title: Ground shadows — the shadows of your impostors and meshes on the ground, flat or hilly, and on what stands low
topic: sprites
since: 0.29.0
exports:
  - GroundShadowMap
  - GroundShadowMapOptions
  - GroundShadowRenderer
  - groundShade
builds: [open-world, strategy-2-5d, website-visual]
demos: [long-shadows, gale-wood, hacker-wood, shieldmaiden-ride]
guide:
  - sprites.md#shadows-on-the-ground-groundshadowmap
  - sprites.md#a-forest-that-shadows-its-ground-and-its-grass
  - sprites.md#shadows-on-hills-and-roofs
  - sprites.md#crisp-edges-shadows-for-a-cel-shader-or-in-ink
  - open-world.md#shadows-that-follow-the-slope
  - sprites.md#grass-flowers-and-folk-in-the-shadow-groundshade
  - sprites.md#an-endless-field-and-meshes-of-your-own
  - sprites.md#what-the-map-draws-and-when
  - sprites.md#the-options-of-a-ground-shadow-map-and-what-is-refused
  - sprites.md#what-a-ground-shadow-map-does-not-do
combinesWith:
  - id: terrain
    why: "The material of a `TerrainMesh` is the page's own, so the ground reads the shadows of the trees on it from the `GroundShadowMap` as any ground does."
  - id: water
    why: "The shadows lie on a lake as on the ground: the `sunAt` of a `Water` reads the map."
  - id: impostor-field
    why: "Every object of an added `ImpostorField` casts into the map, the near ones included, swaying and dissolving as the field draws them, so a shadow on the ground never jumps at the hand-over."
  - id: sprite-field
    why: "A meadow of a kind with `groundShade()` takes the shadow of the ground at the foot of each tuft, and a field planted square by square keeps its far map with `endless`."
  - id: field-squares
    why: "An `ImpostorField` that `FieldSquares` plants and frees square by square as the camera travels keeps its shadows, the far map following the camera with `endless: true`."
  - id: light-patches
    why: "The shadows of the trees lie still; the patches of light drift over them, over the trees and over the ground."
  - id: ground-tracks
    why: "Both answer a node at a place of the ground, so one ground material reads the shadows and the prints, and one grass kind takes `groundShade()` and `bendByTracks()`."
  - id: gusts
    why: "The near shadows of a field that bends in the gusts of a `Wind` bend with it, drawn in the frames in which the wind has moved on."
  - id: grass-field
    why: "`sunAt` of a `GrassField` reads `shadeAtPoint()`, so the shadow of a tree lies on the blades and on the ground between them as one."
---

The shadows of your impostors on the ground and on everything standing low on it. `GroundShadowMap` draws
them, and meshes of your own flattened along the sun, into three maps seen from straight above; a plain
ground reads the depth of the shadow with `shadeAt()`, a sprite or a model with `groundShade()`. On hills, hand
the map your height function as `heightAt` and read it with the whole position, `shadeAtPoint(positionWorld)`: the
shadows start at the foot of every tree, pylon and wreck and follow the slope they fall on.

## Good for

- The shadows of a forest on its ground, on the grass at its foot and on the folk walking under it.
- A dish, a hut or a well of your own casting beside the trees, flattened into the same maps.
- A figure of plain meshes that walks beside the camera: its shadow draws the near map in every frame, the wide
  ones only as the camera goes on.
- Hills, dunes, a sloping street: the long shadows of pylons, wrecks, houses and trees under a low sun, each from
  its foot.
- The vents, billboards and walls on a roof, a deck or a bridge high above y = 0, casting onto its floor: a map of its
  own with `heightAt: () => 64`.
- A field planted square by square as the camera travels, whose shadows follow it.

## Not for

- The shadow of a crown on another tree, or on a sprite's crown: the real shadow maps of three.js for real
  meshes, which impostors cannot take part in.
- The shadow a sprite or a skinned figure throws, a fighter on that roof: they take the shadow of the ground through
  `groundShade()` and cast none into the map. Sprites cast through a [shadow pass](shadows-and-reflections.md), skinned
  models through the shadow maps of three.js, or as plain meshes that are given the geometry of a pose after another.
- A canyon or a cliff that falls away from the sun more steeply than the sun stands, where what stands below would
  shade the edge as well, and the shadow of the land itself, a mountain over its valley: the shadow maps of
  three.js.

## Saves you from

Three render targets seen from above that follow the camera on their texel grid, a mirror of the forest
kept in step with its plants, frees and writes, the blend by the larger value so two shadows are no darker
than one, the reader that fades from one map into the next, and on hills a second, flat copy of the forest
that only casts.
