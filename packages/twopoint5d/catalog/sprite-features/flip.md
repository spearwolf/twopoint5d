---
id: flip
title: Flip — the image mirrored, the triangles kept
topic: sprite-features
since: 0.24.0
exports: [Flip, FlipApi]
builds: [character-in-a-level]
demos: [platformer]
guide:
  - sprites.md#flip
  - sprites.md#a-character-in-a-level
  - sprites.md#the-pipeline
  - sprites.md#waves-sway-and-scroller
combinesWith:
  - id: animated-frames
    why: Every frame the shader picks mirrors alike, in every playback, so one sheet drawn facing right walks both ways.
  - id: anchor
    why: "The anchor mirrors with the image, so a figure whose pivot lies off its middle keeps its body on its position when it turns."
  - id: waves
    why: "Under `flipY` the image hangs upside down and the bottom of the quad sways: a vine hanging from a ceiling."
variants:
  - name: Facing where it walks
    description: "`flipX` set to 1 while the sprite moves to the left, for a sheet drawn facing right."
    demo: platformer
  - name: Sprites that turn often
    description: "`attributeUsage: {dynamic: ['flip']}` uploads the flags with every `update()`, nothing to mark."
    demo: platformer
---

`Flip` mirrors the image of a sprite — left for right with `flipX`, upside down with `flipY` — in the
frame, not in the geometry: the triangles keep their winding, so the sprite stays visible under the
default `FrontSide`, and a trimmed frame stays on its foot. Every frame feature, every base and
every pass draws the mirrored image.

## Good for

- A platformer character, an enemy or a car that faces where it moves, out of a sheet drawn facing
  one way.
- A sheet with half the frames: the frames facing the other way left out of the atlas.
- A frame that TexturePacker turned or trimmed, mirrored without leaving its place.

## Not for

- The mirror image of a sprite in water or on a polished floor: a pass that mirrors the sprites at a
  plane — [Shadows and reflections](../sprites/shadows-and-reflections.md).

## Saves you from

Mirrored copies of the frames in the atlas, a negative width that turns the triangles over and asks
for `DoubleSide`, a negated `u` that breaks a trimmed frame and never reaches an animation, and the
anchor and a nine-slice border mirrored by hand.
