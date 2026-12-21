---
id: writing-a-feature
title: Writing a feature of one's own
topic: sprite-features
since: 0.23.0
exports:
  - defineFeature
  - SpriteFeature
  - ColorOrder
  - EmissionOrder
  - FrameOrder
  - LocalOrder
  - MeshOrder
  - UvOrder
  - SpriteEmissionContext
  - SpriteEmissionStage
  - SpriteFrameContext
  - SpriteFrameNodes
  - SpriteFrameStage
  - SpriteKindShape
  - SpriteMethod
  - SpriteShaderContext
  - SpriteStage
  - SpriteTextureDeclaration
  - SpriteUniformDeclaration
  - SpriteUniformValue
demos: [cardboard-parade, hacker-wood]
guide:
  - sprites.md#writing-a-feature
  - sprites.md#the-pipeline
  - sprites.md#a-grid-base
  - sprites.md#passes-shadows-and-reflections
combinesWith:
  - id: sprite-kinds
    why: "A feature of one's own is listed beside the built-in ones, and `defineSprite()` checks it against them: names, `requires`, the slots of one."
  - id: shadows-and-reflections
    why: "`definePass()` takes features without data — a mesh stage, a colour stage in `ColorOrder.Pass`, a placement —, so a shadow or a mirror image of one's own is a pass over features of one's own."
  - id: tint
    why: "A colour stage of one's own in the gap before `ColorOrder.Tint` is coloured by the tint: a statue turned grey, tinted blue."
variants:
  - name: A colour stage with an attribute
    description: "A value per sprite and a colour stage in a band of `ColorOrder`: the plain cardboard back of a printed cut-out."
    demo: cardboard-parade
  - name: A stage that reads other features
    description: "`requires` names the features whose attributes it reads, and `defineSprite()` refuses a kind without them: a bob over `instancePosition`."
  - name: A shared clock
    description: "`uniforms: {time: {value: 0, shared: true}}` reads the one `time` of `AnimatedFrames` and `wave()`."
  - name: Frame and uv stages
    description: "A frame stage changes the frame of every frame feature, a uv stage where the colour source samples: a digit stepped along a strip, a magnifier."
  - name: A check of the kind
    description: "`checkKind` refuses a kind the feature cannot work in, with a message that names the fix."
---

A feature is a plain object handed to `defineFeature()`: attributes per sprite and the methods of the
sprite handle that write them, uniforms and textures for the material, and at most one shader stage
per slot of the pipeline — frame, frame stage, local, placement, mesh, uv, colour source, colour.
The stages of the frame-stage, local, mesh, uv and colour slots are ordered by numbers in the bands
of the built-in ones. `defineFeature()` checks a feature and freezes it, and `defineSprite()` checks
it against the other features of a kind.

## Good for

- A look no built-in feature draws, in a dozen lines of TSL: a statue turned grey, the cardboard
  back of a cut-out.
- A motion in the shader — a bob, a ripple, a banner on a grid base — out of the attributes and
  uniforms other features hold.
- The frame or the uv of every frame feature changed at once: a digit stepped along a strip, a
  magnifier.
- A value per sprite, in the one vertex layout and pool of the kind with every other.

## Not for

- A second draw of the sprites — a shadow, a mirror image: a pass, `definePass()` over features
  without data ([Shadows and reflections](../sprites/shadows-and-reflections.md)).
- A geometry that is no quad and no grid: a base of one's own ([Sprite kinds](../sprites/sprite-kinds.md)),
  or a mesh of its own.
- A `NodeMaterial` of one's own for instanced quads, without the sprite pipeline: [Instanced quad
  nodes](../vertex-objects/instanced-quad-nodes.md).

## Saves you from

The vertex and fragment shader of a sprite rewritten for one effect, an attribute added to the
layout and to the sprite handle by hand, a stage set into transforms that do not commute, and a
texture lookup kept so that a new texture of the same kind needs no rebuild.
