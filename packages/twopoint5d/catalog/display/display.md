---
id: display
title: The display — canvas, size and frame loop
topic: display
since: 0.7.0
exports:
  - Display
  - DisplayParameters
  - DisplayRendererParameters
  - CreateRendererParameters
  - DisplayEventProps
  - DisplayEventListener
  - ResizeDisplayToFn
  - FrameLoop
  - OnDisplayInit
  - IOnDisplayInit
  - OnDisplayStart
  - IOnDisplayStart
  - OnDisplayPause
  - IOnDisplayPause
  - OnDisplayRestart
  - IOnDisplayRestart
  - OnDisplayRenderFrame
  - IOnDisplayRenderFrame
  - OnDisplayResize
  - IOnDisplayResize
  - OnDisplayError
  - IOnDisplayError
  - OnDisplayDispose
  - IOnDisplayDispose
builds: [demo-effects, parallax-scroller, website-visual]
demos: [display-minimal, display-multi, sine-scroller]
guide:
  - display.md#which-setup
  - display.md#pixel-art
  - display.md#a-premium-display-every-device-pixel
  - display.md#the-settings-of-the-display
  - display.md#the-pixel-ratio-put-together
  - display.md#the-canvas-after-dispose
  - stages.md#driving-the-frame-loop-yourself
variants:
  - name: Pixel art at the resolution of the art
    description: "`pixelZoom` puts one pixel of the art into one pixel of the buffer, each a whole number of device pixels large, and the browser scales the canvas up."
    demo: sine-scroller
  - name: Every device pixel
    description: "`maxPixelRatio: 0` lifts the bound of 2 and draws at the full ratio of the screen; a `resolutionScale` above 1 supersamples."
    demo: swaying-grass
  - name: A budget of pixels
    description: "`maxPixels` caps the drawing buffer whatever the screen, so a 4K monitor costs no more than a laptop."
  - name: A canvas that fills the window
    description: "`resize-to=\"window\"` on the canvas makes the window the size source."
    demo: display-minimal
  - name: Several displays on one page
    description: Each display measures its own element — a canvas, or a container it builds its canvas in, padding and borders included.
    demo: display-multi
---

A `Display` takes a canvas, an element to build one in, or a `WebGPURenderer`, and from then on
owns the renderer: it keeps the drawing buffer at the size of its element and sends every
animation frame with its time and size. It also decides how many pixels a frame has — at most two
device pixels per CSS pixel by default, every device pixel, a budget of pixels, or pixel art at its
own resolution.

## Good for

- Every scene of the library: a `StageRenderer` handed the display draws on its frames, with no
  frame handler to write.
- A canvas that fills the window, a panel of the page, or one cell of a grid of several displays.
- Pixel art drawn at 320 × 180 and scaled up by the browser in whole device pixels — the cheapest
  frame there is.
- Phones with a device pixel ratio of 3, where the default bound of 2 shades less than half the
  pixels.
- A visual on a page that scrolls: no frames while the tab is hidden, and with
  `pauseOutsideViewport` none while the canvas is out of view.

## Not for

- Pixel art beside smooth text, gradients or 3D: `pixelSnap` on the projection, over a buffer at
  the full pixel ratio.
- A frame rate that drops on a heavy scene: [Adaptive resolution](adaptive-resolution.md).
- Game logic that must step alike at every frame rate: [Fixed-timestep simulation
  loop](fixed-timestep-loop.md).
- A title screen or a room that stands still for minutes: [Drawing on demand](drawing-on-demand.md);
  the display alone draws every frame.
- An app that keeps its own renderer — a classic `WebGLRenderer`, or a `WebGPURenderer` other code
  still needs: the display refuses the first and adopts and disposes the second; drive a
  `StageRenderer` from your own loop through a host of your own.

## Saves you from

A `ResizeObserver` on the device-pixel content box, a media query on `devicePixelRatio` and the
window's `resize`, with the bound of the ratio and the size of the drawing buffer worked out from
them; a `requestAnimationFrame` loop with a frame cap that does not drift, a delta time without the
pauses and cut against spikes, and a pause on `visibilitychange`; the async init of the renderer
with its failure as an event; and handing the canvas to the next display after `dispose()`, its
WebGL context brought back.
