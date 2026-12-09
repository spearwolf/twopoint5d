---
id: frame-based-animations
title: Frame-based animations played on the GPU
topic: animation
since: 0.17.0
exports:
  - FrameBasedAnimations
  - AnimationTimingOptions
  - AnimationPlayback
  - AnimName
  - FrameBasedAnimationInfo
  - BakeTextureOptions
assets: [sprite-sheet-grid, aseprite-export, texturepacker-atlas]
builds: [character-in-a-level]
demos: [animated-billboards, animated-sprites, sprite-reflection, platformer]
guide:
  - sprites.md#animated-frames
  - sprites.md#aseprite-sheets
  - textures.md#the-catalog
  - sprites.md#frames-out-of-a-table-tableframe
combinesWith:
  - id: aseprite-sheets
    why: The frame tags of an Aseprite sheet arrive as animations with the artist's timing, the held key frame of a kick and the ping-pong of an idle included.
  - id: tile-sets
    why: "A grid sheet without a json animates by tile ids: a list of them, or a range from `firstTileId`."
  - id: texture-store
    why: "The `frameBasedAnimations` of a catalog item are built with its atlas or tile set and rebuilt when the catalog is parsed again."
  - id: animation-frame-at
    why: "`animationFrameAt(animation(id), seconds)` answers on the CPU the frame the shader shows: the hit box of the frame on screen."
  - id: drawing-on-demand
    why: "The animations play on the GPU by the uniform `time`: the frame step that writes it answers `'steady'`, and a scene of looping fires is drawn at the steady rate."
  - id: sprite-presets
    why: "`AnimatedSpriteKind` plays the baked animsMap as it stands: an `animId` and an `animOffset` per sprite, and the `time` uniform of the mesh."
  - id: sprite-material
    why: "The `animsMap` a `FrameBasedAnimations` bakes is a texture of the material, and one `setUniform()` of `time` a frame plays every animation of the mesh — a write that builds nothing."
  - id: animated-frames
    why: "`AnimatedFrames` reads the baked animsMap in a kind of one's own: an `animId` and an `animOffset` per sprite, beside a `Flip`, an `Anchor` or a palette."
  - id: atlas-adapters
    why: "The `playback` of an atlas item reaches the adapter of its format, which sets the playback of each animation it reads by name — a kick `'once'`, as the Aseprite adapter does with a tag."
variants:
  - name: A loop
    description: The default playback, over a list of tile ids at one duration.
    demo: animated-billboards
  - name: A one-shot
    description: "`playback: 'once'`, or an Aseprite tag with a Repeat of 1, holds the last frame; `cycleDuration` says when it has played."
    demo: platformer
  - name: Ping-pong
    description: "`playback: 'pingpong'` runs back and forth and shows each end frame once per turn."
  - name: A held key frame
    description: "`durations`, seconds per frame, in place of one `duration` or a `frameRate`."
  - name: Out of a catalog
    description: "The store builds the `frameBasedAnimations` of an item and hands them out with its texture."
    demo: animated-sprites
---

A `FrameBasedAnimations` registers animations over the frames of an atlas, a tile set or a list of
`TextureCoords` — each with its timing, a duration, a frame rate or seconds per frame, and its
playback, `'loop'`, `'once'` or `'pingpong'` — and bakes them all into one data texture, the
animsMap. A sprite holds only the id of its animation and an offset; the shader picks the frame by
the uniform `time`, so the animation costs no upload per frame.

## Good for

- A crowd of walking, idling or burning sprites in one draw call, every one of them at its own
  offset.
- A one-shot — a kick, an explosion — that holds its last frame until the game gives the sprite
  another animation.
- An attack with a held key frame, each frame lasting its own time.
- The frames an animation shows, listed in order on the CPU for a hit box or the key frame of a
  strike.

## Not for

- A frame the game picks itself: [Frame tables](../textures/frame-table.md), one number per sprite.
- The frame of an animation on the CPU, for art not drawn through the animsMap: [The frame of an
  animation at a time](animation-frame-at.md).

## Saves you from

A data texture of the frames of every animation with a header for each, the frame picked in the
shader for three playbacks with a search over per-frame end times, and frame names sorted the way a
human counts — `walk.2` before `walk.10`.
