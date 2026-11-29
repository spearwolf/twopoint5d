---
id: fixed-timestep-loop
title: Fixed-timestep simulation loop
topic: display
since: 0.21.0
exports: [FixedFrameLoop, FixedFrameLoopTickProps, FixedFrameLoopRenderProps]
builds: [boomer-shooter, parallax-scroller, racer-2-5d]
---

A `FixedFrameLoop` runs a simulation in steps of a fixed length — 60 a second by default — on the
frames of a display, as many per frame as the wall clock asks for, and then hands the render an
`alpha` between the last two steps to interpolate the picture by. The simulation steps alike at
30, 60 or 144 frames a second.

## Good for

- Physics, collisions and game logic that have to come out the same on every screen — the jump of a
  platformer, the car of a racer.
- Smooth motion on high-refresh screens while the cost of the per-frame JavaScript varies.

## Not for

- A frame rate the GPU cannot hold: dropped frames stutter whatever the simulation does —
  [Adaptive resolution](adaptive-resolution.md), or a `pixelZoom` or a lower `maxPixelRatio` on
  [the display](display.md).
- Animation that only needs the time since the last frame — a sway, a fade: the `deltaTime` every
  frame of [the display](display.md) carries.

## Saves you from

The accumulator of the fixed-timestep pattern, the interpolation factor for the render, a guard
against the spiral of death when frames come too slowly, and the pauses: the loop holds while the
display pauses and ends when it is disposed.
