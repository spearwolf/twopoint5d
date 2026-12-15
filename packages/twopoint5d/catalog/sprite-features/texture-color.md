---
id: texture-color
title: The colour map — the image a sprite shows
topic: sprite-features
since: 0.23.0
exports: [TextureColor]
assets: [single-image]
demos: [sine-scroller]
guide:
  - sprites.md#the-pipeline
  - sprites.md#the-material-textures-uniforms-and-rebuilds
  - sprites.md#built-in-features
  - sprites.md#segments-ropes-chains-lasers
combinesWith:
  - id: atlas-frame
    why: "`TextureColor` samples the `colorMap` inside the frame `AtlasFrame` answers; without a frame feature it draws the whole image."
  - id: sprite-material
    why: "The `colorMap` that `TextureColor` samples is a texture of the material: another image of the same kind takes its place without a rebuild."
  - id: emissive
    why: "`EmissiveMap` samples at the frame of the colour source, so a glow map is laid out as the colour atlas."
variants:
  - name: The whole image
    description: A kind without a frame feature draws the whole `colorMap`, a backdrop without an atlas.
    demo: sine-scroller
---

`TextureColor` is the colour source of a textured sprite: it samples the `colorMap` of the mesh
inside the frame of the sprite, at the uv after every uv stage, and the colour stages — a palette
swap, a tint, a fade — work on what it answers. Without a frame feature it draws the whole image;
while no `colorMap` is set the sprite is flat grey.

## Good for

- Every sprite that shows its art out of a `colorMap`: both presets hold it.
- A backdrop, a tunnel or a title that is one whole image, without an atlas.
- Art swapped while the game runs, a texture of the same kind in place of the old one.

## Not for

- A frame repeated along a rope or a laser, its texels square however far it stretches:
  `RepeatingTextureColor` ([Segments](../sprites/segments.md)).
- A square of flat colour — a firefly, a spark: no colour source at all, the flat grey coloured by a
  [Tint](tint.md).

## Saves you from

The lookup of a frame in the shader — `s + uv.x · u`, the swap for a turned frame —, and a shader
that draws flat grey rather than failing while the texture loads.
