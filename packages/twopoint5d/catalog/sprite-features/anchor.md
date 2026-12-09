---
id: anchor
title: Anchor — where the position sits on the image
topic: sprite-features
since: 0.24.0
exports: [Anchor, AnchorApi]
assets: [aseprite-export]
builds: [character-in-a-level]
demos: [platformer, ui-panels, rope-bridge]
guide:
  - sprites.md#anchor
  - sprites.md#a-character-in-a-level
  - sprites.md#aseprite-sheets
  - sprites.md#segments-ropes-chains-lasers
  - sprites.md#uploads-static-and-dynamic-attributes
combinesWith:
  - id: aseprite-sheets
    why: "`setAnchorFromPivot()` reads the pivot of an Aseprite slice: a figure whose pivot marks the pixel under its feet stands on its position."
  - id: segments
    why: "`setAnchor(0.5, 1)` lays the foot of the image onto the segment: the planks of a rope bridge lie on their rope."
  - id: animated-frames
    why: "Taken from the pivot of a frame when the animation starts, the anchor keeps the feet on the position through trimmed frames of every measure."
  - id: flip
    why: "The anchor mirrors with the image, so a figure whose pivot lies off its middle keeps its body on its position when it turns."
  - id: rotation-and-shear
    why: "A sprite turns about its anchor: a door about its hinge, a pendulum about its top."
variants:
  - name: On its feet, from the pivot
    description: "`setAnchorFromPivot()` with the pivot slice Aseprite writes."
    demo: platformer
  - name: By a corner
    description: "`setAnchor(0, 0)` places a panel or a picture by its top left corner."
    demo: ui-panels
  - name: A plank on its rope
    description: "`setAnchor(0.5, 1)` under a segment placement."
    demo: rope-bridge
---

`Anchor` says, per sprite, where its position sits on its image — the middle a new sprite starts
with, the foot, a corner —, as fractions of the untrimmed sprite. The placement puts the anchor on
the instance position and the sprite turns about it, whatever its size and however a trimmed frame
measures.

## Good for

- Characters that stand on the ground at their position, through every frame of an animation.
- UI panels, pictures and labels laid out by their top left corner.
- A door that swings about its hinge, a lantern that hangs from its chain.
- A shadow of `ShadowPass` that starts at the feet.

## Not for

- One pivot for every sprite of a mesh — all trees on their feet: `baseArgs: [0.5, 0.5, 0, 0.5]` on
  the mesh ([FeatureSprites](../sprites/feature-sprites.md)), no attribute per sprite; a kind with
  `Anchor` leaves `baseArgs` at its default, as the two add up.

## Saves you from

An offset per sprite worked out from its size and its trimmed frame at every frame change, a pivot
read out of the slice keys of an Aseprite json, and that offset mirrored when the sprite turns.
