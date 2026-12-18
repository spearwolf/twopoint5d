---
id: tint
title: Tint — the colour of a sprite, and glow
topic: sprite-features
since: 0.23.0
exports: [Tint, TintApi]
builds: [demo-effects, boomer-shooter]
demos: [rope-bridge, vector-balls, boomer-shooter-corridor, swaying-grass, sine-scroller]
guide:
  - sprites.md#built-in-features
  - sprites.md#glow-emissive-sprites-with-bloom
  - sprites.md#uploads-static-and-dynamic-attributes
  - sprites.md#fade-and-flash
combinesWith:
  - id: fade-and-flash
    why: A tint multiplies and so only darkens or colours; a flash mixes towards its colour, so a hit turns white whatever the tint.
  - id: palette-swap
    why: The swap runs before the tint, so a tint shades the swapped colours — and lifted above white, the chrome of a font blooms as its colours cycle.
  - id: writing-a-feature
    why: "A colour stage of one's own in the gap before `ColorOrder.Tint` is coloured by the tint: a statue turned grey, tinted blue."
  - id: bloom
    why: "With `threshold: 1` only what is brighter than white blooms: a tint above 1 makes a neon sign or a saber glow, and everything at or below white stays sharp."
  - id: feature-meshes
    why: "A tint colours a model on top of its vertex colours: the `color` of `Tint` and the vertex colours of a `.glb` both stay on the geometry."
variants:
  - name: Shaded in the dark
    description: "`setColorValues()` below 1 shades the art by the light of the scene."
    demo: rope-bridge
  - name: A colour picked in sRGB
    description: "`setColor(new Color('#808080'))` writes the linear values a hex colour stands for; `setColorValues()` writes its numbers as they are."
  - name: A colour every frame
    description: "`attributeUsage: {dynamic: ['color']}` uploads the colour with every `update()`, nothing to mark."
    demo: vector-balls
  - name: Glow
    description: "A tint above 1 under `createBloomOutputNodeBuilder({threshold: 1})`: neon signs, glowing flowers, light sabers bloom, and everything at or below white stays out of it; what glows is kept small, as a wide strip above white fogs the whole screen."
    demo: boomer-shooter-corridor
---

`Tint` multiplies the colour of a sprite by its `color`, alpha included; white, what a new sprite
starts with, leaves it as it is. It works on the linear colour, and nothing clamps it: a tint above
1 draws a colour brighter than white, and under a bloom with a threshold of 1 the sprite glows.

## Good for

- Props and characters shaded by the light of a dark scene, one sheet for day and night.
- A colour per sprite: coloured particles, team colours over grey art, the glowing flowers of a
  meadow.
- Neon signs, lasers, sabers and sparks that glow under [a
  bloom](../masks-and-post-process/bloom.md).

## Not for

- A sprite turned white or brighter than its art for a hit: a tint only multiplies — [Fade and
  flash](fade-and-flash.md).
- Colours swapped one for one, as team colours on coloured art: [Palette swap](palette-swap.md).
- Glow out of an emission map, or without the sprite itself getting brighter: a material with an
  emissive output and a bloom that reads it alone.

## Saves you from

A colour per sprite in a shader of one's own, a hex colour converted to linear values by hand, and a
material that clamps what should glow.
