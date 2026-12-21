---
id: bitmap-fonts
title: Bitmap fonts — BMFont files read into glyphs and an atlas
topic: text
since: 0.24.0
exports:
  - BitmapFont
  - BitmapFontOptions
  - BitmapFontData
  - BitmapFontInfo
  - BitmapFontCommon
  - BitmapFontChar
  - BitmapFontGlyph
  - BitmapFontKerning
assets: [bitmap-font]
demos: [sine-scroller, ui-panels, stage-transitions-game-menu, hacker-wood]
guide:
  - text.md#bitmap-fonts
combinesWith:
  - id: bitmap-text
    why: "`writeText()` takes the font and reads the frame of every glyph out of it; the page of the font is the `colorMap` of the sprites."
  - id: texture-factory
    why: "The page is loaded on its own — `loadAsync(url, ['nearest', 'srgb'])` for a pixel font, the url resolved against the font file — and stays yours."
variants:
  - name: Text, XML or JSON
    description: "`BitmapFont.parse()` tells the three spellings of BMFont apart by the source itself."
    demo: sine-scroller
  - name: A page packed into a larger image
    description: "`BitmapFont.parse()` with `parentCoords` reads the glyphs at those coords of the image."
  - name: The glyphs as an atlas
    description: "The second answer of `parse()`, a `TextureAtlas` of one frame per char named by the char: `atlas.frame('A')`."
    demo: hacker-wood
---

`BitmapFont.parse()` reads a font in the AngelCode BMFont format — the text `.fnt`, the XML or the
JSON spelling — into the font, with its line height, baseline, glyphs and kerning pairs, and a
[`TextureAtlas`](../textures/texture-atlas.md) with one untrimmed frame per char of its page. The
reader needs no `DOMParser`, so it runs in a worker and under Node as well; a font of more than one
page and the binary format are refused, and the page texture is loaded apart and stays the caller's.

## Good for

- A pixel font or a chrome demo font out of BMFont, Hiero, Littera or `msdf-bmfont-xml`.
- The metrics of a font — line height, baseline, the advance and the kerning of each glyph — for a
  layout of one's own.
- A font read in a worker, before the renderer is set up.

## Not for

- Text in a TrueType or a web font: drawn with `fillText()` into a frame of [an atlas built at run
  time](../textures/dynamic-atlas.md).

## Saves you from

Three parsers for the spellings of BMFont, an XML reader that runs without a DOM, a frame per glyph
cut out of the page, and a check of every number, char and kerning pair of the file before a glyph
is drawn.
