---
id: drawing-on-demand
title: Drawing on demand
topic: display
since: 0.26.0
exports: [FramePacer, FramePacerOptions, FramePacerSource, FrameStep, Motion, untilSettled]
builds: [adventure-escape-room, strategy-2-5d, website-visual]
demos: [stage-art-aseprite, stage-art-depth, stage-art-machine]
guide:
  - display.md#drawing-on-demand
  - display.md#a-scene-that-stands-still
  - display.md#a-motion-that-ends
  - display.md#an-animation-that-never-ends
  - display.md#a-layer-behind-an-overlay
  - display.md#pitfalls-of-drawing-on-demand
  - display.md#the-steady-stride
  - stages.md#driving-the-frame-loop-yourself
  - stage-art.md#drawing-on-demand
combinesWith:
  - id: stage-renderer-host
    why: "A renderer without a host draws in the frames `shouldDraw()` answers `true`, from the frame handler that updates it."
  - id: camera-rig
    why: "`rig.step()` is a frame step as it stands: it answers `true` in the frames the camera moved, the end pose of a move included, so a camera that stands costs no draw."
  - id: frame-based-animations
    why: "The animations play on the GPU by the uniform `time`: the frame step that writes it answers `'steady'`, and a scene of looping fires is drawn at the steady rate."
  - id: animated-frames
    why: "`AnimatedFrames` picks its frame by the uniform `time`: the frame step that writes it answers `'steady'`, and a room of looping torches is drawn at the steady rate."
  - id: particles
    why: "`emitter.step()` is a frame step as it stands: `'steady'` while particles are alive, `true` as the last goes, so a breath that puffs every few seconds draws only while a puff lives."
  - id: waves
    why: "The wave moves by the uniform `time`: the frame step that writes it answers `'steady'`, and a meadow in the wind is drawn at the steady rate."
  - id: stage-director
    why: "`live: (stage) => !director.isFrozen(stage)` on the pacer: the torches of a level frozen under the pause menu ask for no frames."
  - id: stage-art
    why: "`art.takeChanged()` is the frame step of a `FramePacer` as it stands: a painted room that stands still costs no draw, and its strip of steam at 8 frames a second draws 8 frames a second."
variants:
  - name: A scene that stands still
    description: Nothing is drawn until a change outside the frame loop says so through `invalidate()` — in the demo, a new stage plane picked in the panel.
    demo: stage-art-aseprite
  - name: A motion that ends
    description: A frame step answers whether it moved, and the frame of the end pose is drawn as well.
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
- A room in which only a fire burns: drawn at the steady rate, not in every frame.
- A door, a camera flight or a painted layer that moves now and then: every frame of the motion is
  drawn, the end pose included.
- A page visual or a game on a laptop on battery, where every frame not drawn spares the CPU and
  the GPU.

## Not for

- A `StageRenderer` handed the display: it draws every frame by itself and asks no pacer; drive it
  from [a frame loop of your own](../stages/stage-renderer-host.md).
- A heavy scene that drops frames while it moves: [Adaptive resolution](adaptive-resolution.md) —
  but not beside a pacer, which leaves it frames with no cost to measure.
- A post-process that reads the frame before — temporal anti-aliasing, a feedback, a motion blur:
  it needs every frame, as [the display](display.md) draws them.

## Saves you from

A dirty flag every part of the app has to remember to set, a list of per-frame animations that
each answer whether they moved, the one frame more for the end pose of a motion, the redraw after a
resize or a hidden tab, and a frame stride for a steady animation worked out from the measured
refresh rate.
