---
id: emissive
title: Emissive glow
topic: sprite-features
since: unreleased
exports: [Emissive, EmissiveApi, EmissiveMap]
demos: [emissive-maze, hacker-wood]
guide:
  - sprites.md#glow-emissive-sprites-with-bloom
combinesWith:
  - id: fade-and-flash
    why: A flash towards a colour above white glows by brightening the sprite; `Emissive` glows without changing its colour.
  - id: texture-color
    why: "`EmissiveMap` samples its map at the frame of the colour source, so the glow map is an atlas laid out as the colour atlas."
  - id: bloom
    why: A bloom of the stage spreads the emission; the sprite itself keeps the colour the colour stages made.
---

`Emissive` makes a sprite give off light: an `emission` colour and an intensity per sprite, written
with `setEmission()` and uploaded with every `update()`. The sprite keeps its colour and glows in
it. `EmissiveMap` beside it takes the glow from an `emissiveMap` instead, so only the lit texels
glow, in the colour of the map — the eyes of a figure, the stripes of a suit.

## Good for

- A spark, a laser or a neon sign that glows whole, in its own colour.
- A figure whose eyes, visor or stripes glow while the rest stays dark, from an emission map.
- A glow that pulses by `emissionIntensity`, and goes out at 0.

## Not for

- A hit flash that should brighten the sprite itself: [Fade and flash](fade-and-flash.md).
- Glow of a sprite that is no sprite of a `FeatureSprites` kind: a mesh of your own writes no emission.

## Saves you from

A tint above white that makes the whole sprite brighter just to catch a bloom threshold, and a second
glow sprite drawn over each figure.
