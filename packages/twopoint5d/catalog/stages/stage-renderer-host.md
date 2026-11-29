---
id: stage-renderer-host
title: A frame loop of your own — a renderer without a host, or a host of your own
topic: stages
since: 0.21.0
exports: [IStageRendererHost, StageRendererHostEventHandler, StageRendererHostUnsubscribe]
builds: [website-visual]
demos: [stage-art-depth, stage-art-machine]
guide:
  - stages.md#driving-the-frame-loop-yourself
  - stages.md#a-host-of-your-own
  - stages.md#pitfalls
  - display.md#drawing-on-demand
combinesWith:
  - id: drawing-on-demand
    why: "A renderer without a host draws in the frames `shouldDraw()` answers `true`, from the frame handler that updates it."
  - id: clock
    why: "A `Chronometer` ticked from the loop of the app gives a host of your own the `now` and `deltaTime` it hands on, paused with the game."
  - id: stage-art
    why: "A renderer without a host draws a `StageArt` in the frames a `FramePacer` asks for, with `art.update()` after `sr.updateFrame()` and before `renderTo()`."
variants:
  - name: No host
    description: "`new StageRenderer()`, and a frame handler that calls `resize()`, `updateFrame()` and `renderTo()` — with logic of your own between them, or a draw only when a `FramePacer` asks for one."
    demo: stage-art-depth
  - name: A host of your own
    description: "An object with the `onResize` and `onRenderFrame` of a `Display`, each subscribing a handler of `DisplayEventProps` and answering its unsubscribe."
---

A `StageRenderer` needs no display to drive it. Without a host it does nothing by itself, and
your frame handler resizes, updates and draws it. Or anything with the `onResize` and the
`onRenderFrame` of a `Display` becomes its host, and the renderer wires itself into that frame loop
as it does into a display's.

## Good for

- A scene that mostly stands still, drawn only in the frames a `FramePacer` asks for — the painted
  scenes of the stage-art demos.
- Input, physics or a simulation that has to run between the update of the stages and their draw.
- A renderer inside an app, an editor or a framework that owns the frame loop and the
  `WebGPURenderer`.
- A picture drawn into a render target the display does not know of.

## Not for

- A plain scene on [a display](../display/display.md): `new StageRenderer(display)` ([The stage
  renderer](stage-renderer.md)); a renderer with a host that a frame handler also draws draws every
  frame twice.

## Saves you from

A frame handler in the loop of the other app that calls `renderer.render()` for every scene, and a
resize hook there that sizes each camera — or, for a host, an adapter that turns that loop into
resize and frame events with the props of a display, each subscription given back once the renderer
leaves it.
