---
id: drawing-on-demand
title: Drawing on demand
topic: display
since: unreleased
exports: [FramePacer, FramePacerOptions, FramePacerSource, FrameStep, Motion, untilSettled]
builds: [adventure-escape-room, strategy-2-5d, website-visual]
demos: [stage-art-aseprite, stage-art-depth, stage-art-machine]
guide:
  - display.md#drawing-on-demand
  - display.md#the-steady-stride
variants:
  - name: A scene that stands still
    description: Nothing is drawn until an `invalidate()` after a change outside the frame loop — a click, a texture that arrived.
    demo: stage-art-aseprite
  - name: A motion that ends
    description: A frame step answers whether it moved, and `untilSettled()` draws the frame of its end pose as well.
    demo: stage-art-machine
  - name: An animation that never ends
    description: A step that answers `'steady'` is drawn at 30 frames a second, on a 60 Hz screen as on a 240 Hz one.
  - name: A layer behind an overlay
    description: A step registered with its stage counts only while the stage is drawn live, so the torches under a pause menu ask for no frames.
---

A `FramePacer` decides, frame by frame, whether the picture has to be drawn again. The frame loop
runs on, so per-frame code keeps pace with the clock; only the draw becomes conditional, and the
canvas keeps the picture of the frame before. Code that changes the picture says so — through an
`invalidate()`, or as a frame step that answers whether it moved something.

## Good for

- A title screen, a menu or a room of a point-and-click game that stands still between clicks: no
  frame is drawn.
- A room in which only a fire burns: drawn at 30 frames a second instead of every frame.
- A door, a camera flight or a painted layer that moves now and then: every frame of the motion is
  drawn, the end pose included.
- A page visual or a game on a laptop on battery, where every frame not drawn spares the CPU and
  the GPU.

## Not for

- A `StageRenderer` handed the display: it draws every frame by itself and asks no pacer; drive it
  from a frame handler of your own.
- A heavy scene that drops frames while it moves: [Adaptive resolution](adaptive-resolution.md) —
  but not beside a pacer, which leaves it frames with no cost to measure.
- A post-process that reads the frame before — temporal anti-aliasing, a feedback, a motion blur:
  it needs every frame, as [the display](display.md) draws them.

## Saves you from

A dirty flag every part of the app has to remember to set, a list of per-frame animations that each
say whether they moved, the one frame more that draws the end pose of a motion, the redraw a resize
or a tab coming back needs, and a stride for a 30-frame animation worked out from the measured rate
of the screen.
