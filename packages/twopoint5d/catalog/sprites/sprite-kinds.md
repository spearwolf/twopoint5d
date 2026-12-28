---
id: sprite-kinds
title: Sprite kinds — a base and features, put together once
topic: sprites
since: 0.23.0
exports:
  - defineSprite
  - SpriteKind
  - SpriteOf
  - SpriteApiOf
  - SpriteKindApiOf
  - SpritePipeline
  - QuadBase
  - QuadBaseArgs
  - QuadBaseVO
  - SpriteBase
  - SpriteBaseVO
demos: [cardboard-parade, boomer-shooter-corridor]
guide:
  - sprites.md#kinds-features-and-the-base
  - sprites.md#the-pipeline
  - sprites.md#defining-a-kind
  - sprites.md#built-in-features
combinesWith:
  - id: sprite-presets
    why: A preset is a kind as `defineSprite()` builds one, so a sprite with one feature more — a `Flash`, a palette — is the preset's list with that feature added.
  - id: grid-base
    why: "`gridBase()` in place of `QuadBase` gives the stages of a kind grid lines to move: a flag that waves, grass that bends."
  - id: writing-a-feature
    why: "A feature of one's own is listed beside the built-in ones, and `defineSprite()` checks it against them: names, `requires`, the slots of one."
  - id: vertex-object-descriptions
    why: "A base of one's own carries a vertex object description with `position` and `uv` and a `make()` on its `basePrototype`, in place of `QuadBase`."
variants:
  - name: Several kinds side by side
    description: One kind per sort of sprite, each with the data it needs — props turned by a quaternion, walkers by a yaw, footprints on the ground —, one mesh each.
    demo: cardboard-parade
  - name: The types of a kind
    description: "`SpriteOf<typeof Kind>` is the sprite handle, `FeatureSpritesOf<typeof Kind>` the type of a field that holds the mesh."
    demo: boomer-shooter-corridor
  - name: A base of one's own
    description: "A `SpriteBase` — it carries a vertex object description with `position` and `uv` and a `make()` that lays them out — in place of `QuadBase`."
---

`defineSprite()` merges a base — the geometry every sprite is drawn from, the quad by default — and
a list of features into a sprite kind: one instanced vertex layout, one sprite handle with the
setters of every feature, and a shader pipeline whose stages run in a fixed order, whatever the
order of the list. It checks the features against each other once, and a kind is immutable: a
sprite with one feature more is a sprite of another kind.

## Good for

- Every sprite of `FeatureSprites` is a sprite of a kind: the presets are two of them, the mesh and
  every pass are built for one, and the picker picks from the meshes of any kinds.
- A sprite that carries exactly the data it needs: a decal with a position, a size and a rotation,
  a stalker with a heading and a frame number, and nothing more uploaded per sprite.
- Frame, colour, placement and effects combined without a shader of one's own, the order of the
  transforms set by the pipeline.
- Mistakes found before the first frame: two features that write one attribute, a kind without a
  placement, a `requires` not met — `defineSprite()` throws, naming the features.

## Not for

- A sprite that gains or loses a feature while it lives: a kind is fixed — a second kind in a mesh
  of its own, or a placement swapped on the live material ([Flat sprites and
  billboards](flat-sprites-and-billboards.md)).
- One hot loop over the sprites of many kinds: every kind brings a prototype of its own, and a
  loop over more than four of them turns megamorphic — keep a hot loop to the sprites of one kind.
- A look no built-in feature draws: a feature of one's own, written with `defineFeature()` —
  [Writing a feature](../sprite-features/writing-a-feature.md).
- A shape that is no quad and no grid of quads — a mitred ribbon: a mesh of its own. A ground with hills:
  [Terrain](../open-world/terrain.md).

## Saves you from

An instanced vertex layout merged by hand from the attributes of every part, a sprite class with a
setter per value, a vertex and a fragment shader with the transforms in an order that does not
commute, and the checks that no two parts write the same attribute or uniform.
