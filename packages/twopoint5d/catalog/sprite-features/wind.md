---
id: wind
title: Wind from a breeze to a storm
topic: sprite-features
since: 0.29.0
exports: [windAt, WindOptions, WindRange, WindValues]
builds: [demo-effects]
demos: [gale-wood]
guide:
  - sprites.md#wind-windat
combinesWith:
  - id: waves
    why: "The three results are the three uniforms of `wave()`, one `setUniform()` each, so the whole wood leans into the same gust."
  - id: gusts
    why: "`windAt()` turns a strength into the uniforms of `wave()`, for a whole layer at once; the gusts of a `Wind` are here and not yet there. One strength can drive both."
---

One number from a breeze to a storm answers the amplitude, frequency and speed of the waves of a layer:
`windAt()` blends each of the three between a breeze and a storm, per layer by its own ranges, and
hands back the strength and its square for values of the page's own.

## Good for

- A wind slider on a wood and a meadow in one scene, each layer with the amplitude of its own.
- A gust animated by one number.
- Leaves, dust or sound whose rate rises with the same wind.

## Not for

- A gust that is seen crossing the field, here and not yet there: [Gusts that run over the land](../open-world/gusts.md).
- A wave that is the sprite's own motion rather than a wind: [Waves](waves.md).
- A different motion per plant: a mesh stage of one's own ([Writing a feature](writing-a-feature.md)).

## Saves you from

A table of breeze and storm values per layer, the blend and clamp of a slider, and a second curve for
the leaves.
