---
id: animation-frame-at
title: The frame of an animation at a time
topic: animation
since: unreleased
exports: [animationFrameAt, AnimationTiming]
builds: [character-in-a-level]
demos: [stage-art-machine, stage-art-layer-files]
guide:
  - sprites.md#animated-frames
  - stage-art.md#frames-at-a-time
  - stage-art.md#a-strip-of-steam
combinesWith:
  - id: frame-based-animations
    why: "`animation()` hands the timing of a registered animation, and its `frames` the frame the answer is the index of."
  - id: aseprite-sheets
    why: "The frame a tag shows at a time, answered on the CPU, carries its slices through `isAsepriteFrameData()`: the hit box of the kick the GPU draws right now."
  - id: stage-art
    why: "A strip out of a packed atlas or of layer files, which carries no tag, steps a layer through its frames by `animationFrameAt()` and a `set()` that writes the answer as the frame."
variants:
  - name: An animation of the library
    description: "`animationFrameAt(animations.animation(id), seconds)`, the index into its `frames`."
  - name: A timing of one's own
    description: An `AnimationTiming` written in code, for a strip of steam out of a packed atlas, which carries no tags.
    demo: stage-art-machine
---

`animationFrameAt()` answers on the CPU the frame an animation shows a number of seconds into it —
the frame the shader picks for a sprite at `time + animOffset` —, for a loop, a one-shot and a
ping-pong, at one duration or at seconds per frame. It takes the timing of a registered animation or
one of its own, and allocates nothing, so it runs in every frame.

## Good for

- A hit box, or the key frame of a strike, in step with the frame the GPU shows.
- A layer of [stage art](../stage-art/stage-art.md) stepping through a strip that carries no tag.
- An icon on a canvas, or a sprite not drawn through the animsMap, that plays an animation.

## Not for

- Sprites that animate by themselves: [Frame-based animations](frame-based-animations.md), whose
  frame the shader picks.
- A tag of a layer of stage art: the layer's own `frameAt()` ([Stage
  art](../stage-art/stage-art.md)).

## Saves you from

The frame pick of the shader written again on the CPU — the floored modulo of a loop, the clamp of a
one-shot, the triangle of a ping-pong that shows each end frame once, the walk over per-frame
durations — and the drift between the two where they are written apart.
