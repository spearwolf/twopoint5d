---
id: drawing-on-demand
title: Drawing on demand
topic: display
since: 0.26.0
exports: [FramePacer, FramePacerOptions, FramePacerSource, FrameStep, Motion, untilSettled]
builds: [adventure-escape-room, strategy-2-5d, website-visual]
demos: [drawing-on-demand, stage-art-aseprite, stage-art-depth, stage-art-machine]
guide:
  - display.md#drawing-on-demand
  - display.md#on-a-stagedirector
  - display.md#a-scene-that-stands-still
  - display.md#a-motion-that-ends
  - display.md#an-animation-that-never-ends
  - display.md#a-layer-behind-an-overlay
  - display.md#busy-for-a-while-hold
  - display.md#pitfalls-of-drawing-on-demand
  - display.md#checking-it-the-verify-mode
  - display.md#the-steady-stride
  - display.md#adaptive-resolution-in-detail
  - stages.md#a-director-that-draws-on-demand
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
    why: "`new StageDirector(display, {drawing: 'on-demand'})` draws only the frames that change and draws by itself for a change of the stack, a transition and a freeze; a step registered with a stage on `director.frames` counts only while that stage is in the stack and not frozen — the torches of a level ask for no frames before it is shown, nor under a pause menu."
  - id: adaptive-resolution
    why: "The controller judges only the frames the pacer drew, so a still screen does not push the scale up and the first draw after a silence is not a late frame."
  - id: stage-art
    why: "`art.takeChanged()` is the frame step of a `FramePacer` as it stands: a painted room that stands still costs no draw, and its strip of steam at 8 frames a second draws 8 frames a second."
  - id: gusts
    why: "The frame step that calls `update()` of a `Wind` answers `'steady'`, and a land in the wind is drawn at the steady rate."
variants:
  - name: On a stage director
    description: "`drawing: 'on-demand'` on a director handed the display: it owns the pacer, `director.frames`, and draws by itself for the changes it knows of — the stack, a transition, a freeze, a texture the library loads."
    demo: drawing-on-demand
  - name: A scene that stands still
    description: Nothing is drawn until a change outside the frame loop says so through `invalidate()` — in the demo, a new stage plane picked in the panel.
    demo: stage-art-aseprite
  - name: A motion that ends
    description: A frame step answers whether it moved, and the frame of the end pose is drawn as well.
    demo: stage-art-machine
  - name: An animation that never ends
    description: A step that answers `'steady'` is drawn at 30 frames a second, on a 60 Hz screen as on a 240 Hz one.
    demo: drawing-on-demand
  - name: A layer behind an overlay
    description: A step registered with its stage counts only while the stage is drawn live, so the torches under a pause menu ask for no frames.
  - name: Busy for a while
    description: "`hold()` keeps every frame drawing — a cutscene of your own, a post-process that settles — until the release it hands out is called."
  - name: The verify mode
    description: "`verify: true` beside `drawing: 'on-demand'`, in development: a layer that changed in a skipped frame warns once, by name."
---

A frame is drawn only when the picture has changed. The frame loop runs on, so per-frame code
keeps pace with the clock; only the draw becomes conditional, and the canvas keeps the picture of
the frame before. A `StageDirector` with `drawing: 'on-demand'` decides it for the changes it knows
of; a `FramePacer` of your own does it for a renderer you draw from a frame handler. Code that
changes the picture otherwise says so — through an `invalidate()`, or as a frame step that answers
whether it moved something.

## Good for

- A title screen, a menu or a room of a point-and-click game that stands still between clicks: no
  frame is drawn.
- A room in which only a fire burns: drawn at the steady rate, not in every frame.
- A door, a camera flight or a painted layer that moves now and then: every frame of the motion is
  drawn, the end pose included.
- A page visual or a game on a laptop on battery, where every frame not drawn spares the CPU and
  the GPU.

## Not for

- A `StageRenderer` handed the display: it draws every frame by itself and asks no pacer; make it a
  layer of [the stage director](../director/stage-director.md), or drive it from [a frame loop of
  your own](../stages/stage-renderer-host.md).
- A heavy scene that drops frames while it moves: [Adaptive resolution](adaptive-resolution.md);
  drawing on demand spares only the frames in which nothing moves.
- A scene that runs a post-process reading the frame before — temporal anti-aliasing, a feedback, a
  motion blur — for good: it needs every frame, as [the display](display.md) draws them.

## Saves you from

A dirty flag every part of the app has to remember to set — and every change of the stack, a
transition and a texture load wired to it —, a list of per-frame animations that
each answer whether they moved, the one frame more for the end pose of a motion, the redraw after a
resize or a hidden tab, and a frame stride for a steady animation worked out from the measured
refresh rate.
