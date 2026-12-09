---
id: animated-frames
title: Animated frames — animations the shader plays
topic: sprite-features
since: 0.23.0
exports: [AnimatedFrames, AnimatedFramesApi]
assets: [aseprite-export, sprite-sheet-grid, texturepacker-atlas]
builds: [character-in-a-level]
demos: [platformer]
guide:
  - sprites.md#animated-frames
  - sprites.md#a-character-in-a-level
  - sprites.md#aseprite-sheets
  - sprites.md#presets
  - sprites.md#frames-out-of-a-table-tableframe
combinesWith:
  - id: frame-based-animations
    why: "The animsMap a `FrameBasedAnimations` bakes is the texture `AnimatedFrames` reads: a sprite holds the id `add()` answers and an `animOffset`."
  - id: drawing-on-demand
    why: "`AnimatedFrames` picks its frame by the uniform `time`: the frame step that writes it answers `'steady'`, and a room of looping torches is drawn at the steady rate."
  - id: flip
    why: Every frame the shader picks mirrors alike, in every playback, so one sheet drawn facing right walks both ways.
  - id: anchor
    why: "Taken from the pivot of a frame when the animation starts, the anchor keeps the feet on the position through trimmed frames of every measure."
  - id: waves
    why: "`time` is shared: one `setUniform()` plays the animation and moves the wave."
variants:
  - name: A one-shot that starts now
    description: "`animOffset = -now`, the attribute `anim` marked: the animation runs from its first frame and holds its last."
    demo: platformer
  - name: A crowd out of step
    description: "One animsMap and one `time` for every sprite, each at an `animOffset` of its own."
---

`AnimatedFrames` takes the place of `AtlasFrame` when the frame comes out of an animation: a sprite
holds an `animId` and an `animOffset`, and the shader picks the frame out of the animsMap at the
uniform `time` — looped, played once and held, or run back and forth, at one duration or at the
durations of its frames. The animation uploads nothing per frame.

## Good for

- A crowd of walkers, torches or coins animating in one draw call, each at its own offset.
- A kick or a death that plays once from now and holds its last frame, with the artist's timing
  out of an Aseprite tag.
- A fighter whose frames are trimmed to different measures and who keeps his feet on the ground.

## Not for

- A frame the game picks itself — a pose, a direction, a card: [Frames out of a table](table-frame.md),
  one number per sprite.
- The frame on the screen, read on the CPU for a hit box or for art not drawn through the animsMap:
  [The frame of an animation at a time](../animation/animation-frame-at.md).

## Saves you from

A frame index worked out on the CPU and uploaded for every sprite in every frame, three playbacks
and a search over per-frame end times written in a shader, and a timer per sprite for a one-shot.
