---
id: palette-swap
title: Palette swap and colour cycling
topic: sprite-features
since: 0.24.0
exports: [PaletteSwap, paletteSwap, PaletteSwapApi, PaletteSwapOptions]
assets: [sprite-sheet-grid, aseprite-export, bitmap-font]
builds: [demo-effects]
demos: [platformer, sine-scroller]
guide:
  - sprites.md#palette-swap-and-colour-cycling
  - textures.md#texture-classes
combinesWith:
  - id: fade-and-flash
    why: A fade and a flash act on the swapped colours, so a hit flashes alike in every team colour.
  - id: tint
    why: The swap runs before the tint, so a tint shades the swapped colours — and lifted above white, the chrome of a font blooms as its colours cycle.
  - id: texture-classes
    why: "`nearest` keeps every texel of the art at its exact colour for the match, and the palette is a texture of data, read texel for texel."
  - id: bitmap-text
    why: "The glyphs of a text written into a kind with `PaletteSwap` cycle the colours of the font through the letters: the chrome of the sine scroller."
variants:
  - name: Palette rows
    description: "Every sprite draws its art in a set of colours of its own, by its `paletteRow`."
    demo: platformer
  - name: Colour cycling
    description: "`paletteCycle` names a range of entries and `paletteShift` rotates it through the art, as in Deluxe Paint waterfalls."
    demo: sine-scroller
  - name: More or fewer colours
    description: "`paletteSwap({colors: n})` compares another number of entries than the 16 of `PaletteSwap`."
---

Draws a sprite in other colours than its art: a small palette image holds the source colours in
its first row and a replacement set in every row below, and each sprite picks a row. A range of
entries can also cycle, so the colours run through the art while it stands still. The palette and
the art are ordinary RGBA images.

## Good for

- Team colours and enemy variants — the red and the blue goblin from one sheet.
- Pixel art and bitmap fonts whose water, fire or chrome shimmers by colour cycling.
- A tunnel or a spiral that turns by cycling its colours alone.

## Not for

- One colour over a whole sprite: [Tint](tint.md).
- Art whose colours blend — painted, filtered linearly, premultiplied at its edges: the swap matches
  exact colours — a recoloured sheet, swapped in on the material ([The sprite
  material](../sprites/sprite-material.md)).
- Sprites of one mesh that cycle at different speeds: the cycle is a uniform of the mesh — a mesh
  per cycle ([FeatureSprites](../sprites/feature-sprites.md)).

## Saves you from

A sheet per colour variant, or a shader of your own that looks each texel up in a palette texture
and rotates a range of its entries.
