---
id: visibility
title: Showing and hiding sprites
topic: sprite-features
since: 0.25.0
exports: [Visible, VisibleApi]
builds: [character-in-a-level, adventure-escape-room, menus-and-screens]
demos: [ui-panels]
guide:
  - sprites.md#showing-and-hiding-sprites
  - sprites.md#a-character-in-a-level
  - sprites.md#featuresprites
  - sprites.md#fade-and-flash
combinesWith:
  - id: sprite-picking
    why: "A sprite hidden by `Visible` is never picked: the click lands on what lies behind it."
  - id: nine-slice
    why: A closed window hides with its size and its border kept, and comes back as it was.
  - id: impostors
    why: "With `Visible` in a kind of one's own, the impostor of a tree the camera comes close to is hidden, and the mesh takes its place."
  - id: feature-meshes
    why: "`Visible` in a mesh kind hides a model of one's own as it hides a sprite, so the model and its impostor hand over by one flag each."
variants:
  - name: Windows that close
    description: "`visible = 0` and the attribute `visible` marked; the size stays, and `visible = 1` shows it again."
    demo: ui-panels
  - name: Many changes every frame
    description: "`attributeUsage: {dynamic: ['visible']}` uploads the flag with every `update()`, nothing to mark."
handRolled:
  - pattern: '\.setSize\(\s*0\s*,\s*0\s*\)'
    says: a sprite hidden by a size of zero
    hit: 'sprite.setSize(0, 0);'
    miss: 'sprite.setSize(16, 16);'
  - pattern: '\.setSize\([^)]*\?[^)]*:\s*0\s*[,)]'
    says: a sprite hidden by a size of zero
    hit: 'h.s.setSize(h.on ? 32 : 0, h.on ? 32 : 0);'
    miss: 'sprite.setSize(big ? 64 : 32, 32);'
---

`Visible` hides a sprite and shows it again without freeing it and without touching any of its
other values: size, frame and colour stay, and the sprite comes back as it was. A hidden sprite
draws no fragment in any pass — its shadow and its reflection go with it — and the picker never picks
it.

## Good for

- The windows of a game's UI that close and open, a cursor that leaves the screen.
- An inventory slot of an adventure or an escape room that empties and fills again.
- A click that falls through a hidden sprite to what lies behind it.

## Not for

- A sprite gone for good: its vertices still run through the vertex shader — free it with
  `freeSprite()` ([FeatureSprites](../sprites/feature-sprites.md)).
- A sprite that fades out: [Fade and flash](fade-and-flash.md).
- A sprite of a preset: `TexturedSpriteKind` and `AnimatedSpriteKind` do not hold it — a kind of
  one's own with `Visible` added ([Sprite kinds](../sprites/sprite-kinds.md)).

## Saves you from

A size set to zero and remembered, an alpha restored, and a hidden sprite that still throws a shadow,
writes depth or catches a click.
