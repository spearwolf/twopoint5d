---
id: sprite-presets
title: Presets — textured and animated sprites, ready-made
topic: sprites
since: 0.22.0
exports: [TexturedSpriteKind, AnimatedSpriteKind, TexturedSprite, AnimatedSprite]
assets: [single-image, sprite-sheet-grid, texturepacker-atlas, aseprite-export]
demos: [first-sprite, textured-sprites, animated-sprites, animated-billboards]
guide:
  - sprites.md#presets
  - sprites.md#flat-sprites-and-billboards
  - sprites.md#axis-billboards
  - sprites.md#migrating-from-texturedsprites-and-animatedsprites
combinesWith:
  - id: texture-store
    why: "A preset takes the frames of an item for `setFrame()` and its texture as the `colorMap`; the animated preset plays the `frameBasedAnimations` of the item, baked into its `animsMap`."
  - id: frame-based-animations
    why: "`AnimatedSpriteKind` plays the animsMap a `FrameBasedAnimations` bakes: a sprite holds an `animId` and an `animOffset`, and the `time` uniform moves them all."
  - id: sprite-kinds
    why: The presets are two kinds of `defineSprite()`, so a sprite with one feature more is their list with it added.
  - id: bitmap-text
    why: "`writeText()` writes a string into a `FeatureSprites` of `TexturedSpriteKind`, one sprite per glyph with its frame of the font, and the page of the font is the `colorMap`."
variants:
  - name: Textured sprites
    description: "`TexturedSpriteKind`: a frame of an atlas each, sized, turned and tinted."
    demo: first-sprite
  - name: Animated sprites
    description: "`AnimatedSpriteKind`: an animation each out of the animsMap, without a tint."
    demo: animated-sprites
  - name: As billboards
    description: "`placement: BillboardPlacement` on the mesh, and the preset faces the camera."
    demo: animated-billboards
  - name: Upright billboards
    description: "`placement: AxisBillboardPlacement` on the mesh, and the preset stands upright towards the camera."
  - name: Flat and billboard, swapped
    description: "`sprites.placement = BillboardPlacement` or `FlatPlacement` on the live mesh."
    demo: textured-sprites
---

Two kinds ship ready-made on the quad: `TexturedSpriteKind` — a position, a size, a rotation, a frame
of an atlas and a tint — and `AnimatedSpriteKind`, which plays a frame-based animation in place of
the frame and has no tint. They keep the attribute and method names of the textured and animated
sprites of earlier versions.

## Good for

- The first sprite on the screen: a texture, a frame and `new FeatureSprites(TexturedSpriteKind, …)`.
- Props, particles and tiles that show a frame of an atlas each, tinted, or faded through the alpha
  of the tint.
- A crowd of animated sprites, each at its own offset into its animation.
- Code written against `TexturedSprites` or `AnimatedSprites`, moved over with the names of its
  sprite handles kept.

## Not for

- A sprite with one feature more — a [flash](../sprite-features/fade-and-flash.md), a [palette
  swap](../sprite-features/palette-swap.md), a [nine-slice border](../sprite-features/nine-slice.md),
  or a [tint](../sprite-features/tint.md) on an animated sprite: a kind of one's own ([Sprite
  kinds](sprite-kinds.md)), the preset's list with the feature added.

## Saves you from

The list of features of the two most common sprites, and new names for the sprite handles of code
written against the `TexturedSprites` and `AnimatedSprites` of earlier versions.
