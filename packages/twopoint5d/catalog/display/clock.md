---
id: clock
title: A pausable clock
topic: display
since: 0.21.0
exports: [Chronometer]
combinesWith:
  - id: stage-renderer-host
    why: "A `Chronometer` ticked from the loop of the app gives a host of your own the `now` and `deltaTime` it hands on, paused with the game."
---

A `Chronometer` measures time with its pauses taken out: an `update()` per frame gives the
`deltaTime` since the one before and the `time` since the start, `stop()` and `start()` pause it
without a jump in the next delta, and a `maxDeltaTime` cuts a single long frame and counts the rest
as lost. It counts in seconds unless you hand it times in another unit. The display runs on one of
its own.

## Good for

- The `now`, `deltaTime` and `rawDeltaTime` [a host of your
  own](../stages/stage-renderer-host.md) hands a `StageRenderer`, ticked from the frame loop of an
  app you do not own.
- Game time that stops under a pause menu while the display keeps drawing the menu.
- A simulation stepped outside the display, from timestamps you hand it.

## Not for

- The time of a frame of the display: the `now` and `deltaTime` every frame of [the
  display](display.md) carries, paused with the display.
- Fixed steps for physics: [Fixed-timestep simulation loop](fixed-timestep-loop.md).

## Saves you from

Subtracting the pauses from `performance.now()`, and capping the delta after a breakpoint or a
throttled tab while keeping the cut part out of the time, so it neither spikes nor jumps.
