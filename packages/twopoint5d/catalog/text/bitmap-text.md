---
id: bitmap-text
title: Bitmap text — a string written into sprites, one per glyph
topic: text
since: 0.24.0
exports: [writeText, rewriteText, WriteTextOptions, TextSpriteApi, layoutText, TextLayout, TextLayoutGlyph, TextLayoutOptions]
assets: [bitmap-font]
builds: [demo-effects]
demos: [sine-scroller, ui-panels, stage-transitions-game-menu]
guide:
  - text.md#text
  - text.md#writing-text-into-sprites
  - text.md#measuring-layouttext
  - text.md#a-sine-scroller
combinesWith:
  - id: bitmap-fonts
    why: "The font hands out the frame and the metrics of every glyph; its page is the `colorMap` of the mesh the text goes into."
  - id: sprite-presets
    why: "`TexturedSpriteKind` holds `InstancePosition`, `QuadSize` and `AtlasFrame`: a `FeatureSprites` of it takes text as it stands."
  - id: waves
    why: "`wave({weight: 'uniform'})` on the kind of the glyphs bends a text written once on a sine: the sine scroller, the CPU writing one x per glyph."
  - id: palette-swap
    why: "`PaletteSwap` on the kind of the glyphs cycles the colours of the font through the letters: the chrome of the sine scroller."
  - id: dynamic-atlas
    why: "`layoutText()` places the glyphs of a label drawn into a frame of a run-time atlas: a label of any length as one sprite, redrawn in place."
variants:
  - name: Written once, moved by the shader
    description: "`writeText()` lays the scroll text out once; a wave bends it and the CPU moves each glyph along x."
    demo: sine-scroller
  - name: A text that changes
    description: "`rewriteText(sprites, glyphs, font, next, options)` writes the next text into the glyphs of the last, creating and freeing only the difference."
    demo: ui-panels
  - name: Word wrap
    description: "`maxWidth` breaks a line before the word that would make it wider, at a space or before an ideograph or a kana."
    demo: ui-panels
  - name: Centred lines
    description: "`align: 'center'` puts the middle of every line on `x`."
    demo: stage-transitions-game-menu
  - name: Measuring without writing
    description: "`layoutText(font, text, options)` answers the boxes of the glyphs, the number of lines and the size: a tooltip as wide as its text."
    demo: ui-panels
---

`writeText()` lays a string of a bitmap font out and writes it into a `FeatureSprites` of one's own:
one sprite per visible glyph, answered in reading order and drawn in one draw call with the rest of
that mesh. `rewriteText()` writes the next text into the sprites of the last, and `layoutText()` is
the half that writes nothing — the boxes and the size of the text. Lines, alignment, word wrap and a
fallback char are all of the layout; there is no hyphenation and no rich text.

## Good for

- A score counter, a title menu and a pause menu set in a pixel font.
- A dialog box with word wrap, typed out letter by letter — the glyphs written once, revealed by
  their alpha.
- The sine scroller of a demo screen, its letters riding a wave.
- A panel or a tooltip sized to its label before anything is drawn.

## Not for

- A label that never moves apart and should cost one sprite: drawn into a frame of [an atlas built
  at run time](../textures/dynamic-atlas.md), placed by `layoutText()`.
- A HUD of buttons, inputs and paragraphs the player clicks and selects: HTML over the canvas.

## Saves you from

The pen, the kerning, the line breaks and the alignment worked out glyph by glyph; a sprite per glyph
created and freed as a text changes, freed from the last so no other sprite of the pool moves; the
extent of the base read out of the geometry so each glyph lands in its box; and the upload of reused
glyphs marked without a `touchVO()`.
