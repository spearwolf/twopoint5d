---
id: fade-and-flash
title: Fade and flash
topic: sprite-features
since: 0.24.0
exports: [Fade, FadeApi, Flash, FlashApi]
builds: [boomer-shooter]
demos: [platformer, boomer-shooter-corridor, ui-panels, sine-scroller]
guide:
  - sprites.md#fade-and-flash
  - sprites.md#glow-emissive-sprites-with-bloom
  - sprites.md#draw-order-sorting-the-sprites
  - sprites.md#showing-and-hiding-sprites
combinesWith:
  - id: sprite-picking
    why: "The pick names the sprite under the click, and a `setFlash()` on it shows the hit."
  - id: palette-swap
    why: A fade and a flash act on the swapped colours, so a hit flashes alike in every team colour.
  - id: tint
    why: A tint multiplies and so only darkens or colours; a flash mixes towards its colour, so a hit turns white whatever the tint.
  - id: bloom
    why: "A flash towards a colour above white blooms under `threshold: 1`: a hit flash, or sabers that flare on the beat."
  - id: stage-art
    why: "`features: [Flash]` on a `StageArt` adds a flash to every layer, written through `layer.sprite`: the layer under the pointer lights up."
  - id: emissive
    why: "A flash glows by brightening the sprite; `Emissive` glows without changing its colour."
  - id: feature-meshes
    why: "In a mesh kind the same `Fade` and `Flash` run on models of one's own, so a hit flashes a model and a sprite alike."
  - id: dissolve
    why: "A dissolve eats the object away through a noise, and a `fade` set to 0 once it is gone takes the last of the alpha: spawn and death in two steps."
variants:
  - name: Spawn and death
    description: "`fade` from 0 to 1 and back: the new ones fade in, the dead fade out."
    demo: platformer
  - name: A hit flash
    description: "`setFlash(1, 1, 1, 1)` on the hit, and `flashAmount` fading back to 0 over a few frames."
    demo: boomer-shooter-corridor
  - name: A coloured flash
    description: "`setFlash()` towards red for a wound, towards green for a heal."
    demo: ui-panels
  - name: A fade that blends
    description: "`transparent: true` on the mesh, and its sprites sorted back to front with `sortByViewDepth()`: a body that fades out over the floor."
    demo: boomer-shooter-corridor
  - name: A flash that blooms
    description: A flash towards a colour above white glows under a bloom — the light sabers of the demo, on the beat.
    demo: sine-scroller
---

`Fade` multiplies the alpha of a sprite by its `fade`: spawning, dying, fog of war. `Flash` mixes its
colour towards a flash colour by `flashAmount`, its alpha kept: a hit flash, a freeze, a damage
blink — what a tint, which only multiplies, cannot do. Both are dynamic attributes, written per
sprite and uploaded with every `update()`.

## Good for

- Enemies that flash white when hit and fade out when they die, in a shooter or a platformer.
- Pickups and units that fade in where they spawn; fog of war over a map.
- The portraits of a party that flash red for a wound and green for a heal.
- Shadows that fade with their sprites: the masks of the passes run after both.

## Not for

- Hiding a sprite and showing it again: [Showing and hiding sprites](visibility.md), which draws no
  fragment and writes no depth under any alpha test, on an opaque mesh as well.
- A colour that shades the whole sprite: [Tint](tint.md).

## Saves you from

An alpha factor and a mix towards a colour written into a shader of one's own, white copies of the
frames swapped in for a hit, and shadows that have to fade along.
