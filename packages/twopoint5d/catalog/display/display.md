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
  - IDisplayInit
  - OnDisplayStart
  - IDisplayStart
  - OnDisplayPause
  - IDisplayPause
  - OnDisplayRestart
  - IDisplayRestart
  - OnDisplayRenderFrame
  - IDisplayRenderFrame
  - OnDisplayResize
  - IDisplayResize
  - OnDisplayError
  - IDisplayError
  - OnDisplayDispose
  - IDisplayDispose
builds: [demo-effects, parallax-scroller, website-visual]
demos: [display-minimal, display-multi, sine-scroller]
guide:
  - display.md#which-setup
  - display.md#pixel-art
  - display.md#pixel-art-through-a-projection-pixelsnap
  - display.md#a-premium-display-every-device-pixel
  - display.md#the-settings-of-the-display
  - display.md#the-pixel-ratio-put-together
  - display.md#the-defaults
  - display.md#a-budget-of-pixels
  - display.md#the-canvas-after-dispose
  - stages.md#driving-the-frame-loop-yourself
  - stages.md#a-host-of-your-own
  - display.md#what-keeps-pixel-art-crisp
combinesWith:
  - id: stage-renderer
    why: "`new StageRenderer(display)` hooks into the frame loop of the display: every resize reaches the stages with the pixel ratio, every frame updates and draws them."
  - id: projections
    why: "Under a display `pixelZoom` the container counts pixels of the art, and `pixelSnap` on the projection makes every unit a whole number of them on top: the cheapest pixel-exact setup."
  - id: texture-classes
    why: "Under a `pixelZoom`, `nearest` on every texture of the art keeps each texel a block of whole device pixels, where a linear filter would blur it into its neighbours."
  - id: adaptive-resolution
    why: "`adaptiveResolution: true` builds the controller on the display, which turns its `resolutionScale` by the cost of every frame toward 60 frames a second or the `maxFps`; under a `pixelZoom` it holds still, and pixel art keeps its size."
  - id: fullscreen
    why: "`display.fullscreen` takes the element the display was built in into the browser's fullscreen, and the display measures it: the drawing buffer takes the size of the screen, and HTML beside the canvas stays on it."
variants:
  - name: Pixel art at the resolution of the art
    description: "`pixelZoom` puts one pixel of the art into one pixel of the buffer, each a whole number of device pixels large, and the browser scales the canvas up."
    demo: sine-scroller
  - name: Every device pixel
    description: "`maxPixelRatio: 0` lifts the default bound of 2 and draws at the full ratio of the screen."
    demo: swaying-grass
  - name: A budget of pixels
    description: "`maxPixels` caps the drawing buffer whatever the screen, so a 4K monitor costs no more than a laptop."
  - name: A canvas that fills the window
    description: "`resize-to=\"window\"` on the canvas makes the window the size source."
    demo: display-minimal
  - name: Several displays on one page
    description: Each display measures its own element — a canvas, or a container it builds its canvas in — inside its padding and borders, under either `box-sizing`.
    demo: display-multi
handRolled:
  - pattern: '\brequestAnimationFrame\s*\('
    says: a frame loop of your own
    hit: 'requestAnimationFrame(tick);'
    miss: 'display.start();'
  - pattern: '\bnew\s+ResizeObserver\b'
    says: the canvas sized by hand
    hit: 'const observer = new ResizeObserver(resize);'
    miss: 'display.on(''resize'', resize);'
  - pattern: '(?:^|[^.\w$])devicePixelRatio\b|\b(?:window|globalThis|self)\.devicePixelRatio\b'
    says: the pixel ratio handled by hand
    hit: 'renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));'
    miss: 'const x = event.offsetX * display.devicePixelRatio;'
  - pattern: 'Math\.min\(.*\b(?:now|t)\s*-\s*(?:last|prev)\w*|\b(?:now|t)\s*-\s*(?:last|prev)\w*\s*\)\s*/\s*1000'
    says: a delta time of your own — every frame carries deltaTime
    hit: 'const dt = Math.min(0.1, (now - last) / 1000);'
    miss: 'if (now - lastShot > cooldown) fire();'
---

A `Display` takes a canvas, an element to build one in, or a `WebGPURenderer`, and from then on
owns the renderer: it keeps the drawing buffer at the size of its element and sends every
animation frame with its time and size as `OnDisplayRenderFrame`, each change of size as
`OnDisplayResize`, and the steps of its life as `OnDisplayInit`, `OnDisplayStart`, `OnDisplayPause`,
`OnDisplayRestart`, `OnDisplayError` and `OnDisplayDispose`. It also decides how many pixels a frame
has — at most two device pixels per CSS pixel by default, every device pixel, a budget of pixels, or
pixel art at its own resolution.

## Good for

- Every scene of the library runs through a display: a
  [`StageRenderer`](../stages/stage-renderer.md) handed the display draws on its frames, with no
  frame handler to write.
- A canvas that fills the window, a panel of the page, or one cell of a grid of several displays.
- Pixel art drawn at 320 × 180 and scaled up by the browser in whole device pixels — the cheapest
  frame there is.
- Phones with a device pixel ratio of 3, whose extra pixels the default bound of 2 does not pay
  for.
- Game logic that moves by the time since the last frame: `deltaTime` of every frame, in seconds,
  the pauses of the display left out and cut at `maxDeltaTime`, so a tab back from the background
  moves nothing across the screen; a stage hands it on in `OnStageUpdateFrame`.
- A visual on a page that scrolls: no frames while the tab is hidden, and with
  `pauseOutsideViewport` none while the canvas is out of view.

## Not for

- Pixel art beside smooth text, gradients or 3D: `pixelSnap` on [the
  projection](../stages/projections.md), over a buffer at the full pixel ratio.
- A frame rate that drops on a heavy scene: [Adaptive resolution](adaptive-resolution.md).
- Game logic that must step alike at every frame rate: [Fixed-timestep simulation
  loop](fixed-timestep-loop.md).
- A title screen or a room that stands still for minutes: [Drawing on demand](drawing-on-demand.md);
  the display alone draws every frame.
- A `WebGPURenderer` that other code still needs, a second display included: the display adopts and
  disposes the renderer it is handed, and refuses one a display holds or has released; drive a `StageRenderer` from your own loop through [a host of your
  own](../stages/stage-renderer-host.md).
- An app on the classic `WebGLRenderer`: nothing in the library draws through one; `forceWebGL` on
  the display gives WebGL 2 through a `WebGPURenderer`.

## Saves you from

A `ResizeObserver` on the device-pixel content box and a media query on `devicePixelRatio`, with
the bound of the ratio and the size of the drawing buffer worked out from them; a
`requestAnimationFrame` loop with a frame cap that does not drift and a delta time cut against
spikes; a pause on `visibilitychange`; and handing the canvas to the next display after
`dispose()`.
