---
id: adaptive-resolution
title: Adaptive resolution
topic: display
since: 0.24.0
exports: [AdaptiveResolution, AdaptiveResolutionOptions, AdaptiveResolutionMethod]
builds: [boomer-shooter, strategy-2-5d, website-visual]
demos: [swaying-grass]
guide:
  - display.md#a-fast-display-adaptive-resolution
  - display.md#fast-presets
  - display.md#premium-with-a-safety-net
  - display.md#resolution-scale
  - display.md#what-goes-together
  - display.md#adaptive-resolution-in-detail
combinesWith:
  - id: drawing-on-demand
    why: "The controller judges only the frames the pacer drew, so a still screen does not push the scale up and the first draw after a silence is not a late frame."
  - id: display
    why: "With `maxPixelRatio: 0`, `maxPixels` and a `maxScale` above 1, it supersamples while frames are cheap and falls back toward `minScale` where they are not — a sharp picture on a fast machine, a steady one on a slow one."
variants:
  - name: Hold 60 frames a second
    description: "`adaptiveResolution: true` on the display."
    demo: swaying-grass
  - name: Battery saver
    description: "`maxFps: 30` beside it, and the controller holds 30."
  - name: Supersampling with a safety net
    description: A `maxScale` above 1 draws beyond the bound of the pixel ratio while there is room, within the budget of pixels.
  - name: A controller of your own
    description: "`new AdaptiveResolution(display)` on a display around a renderer you built."
---

A controller that holds the frame rate by the resolution: where a frame costs more than 60 frames
a second allow — or the `maxFps` of the display — it lowers the display's `resolutionScale`, and
raises it again where there is room. It reads the GPU time of each frame where the renderer
measures it, and the pace of the animation frames where not. Stages, cameras and layout see
nothing but a smaller drawing buffer.

## Good for

- Smooth images and 3D on screens from a phone to a 4K monitor: the picture gets softer on the
  slow one, and the frame rate holds.
- A heavy scene under [a bloom](../masks-and-post-process/bloom.md) or other passes, each of which
  shades every pixel of the buffer.
- A phone that is to last: 30 frames a second held by the resolution.
- A product view or a page visual that is to stay sharp on a fast machine without stalling a slow
  one.

## Not for

- Pixel art: a display `pixelZoom` ([The display](display.md)), under which the controller holds
  still. Beside `pixelSnap` every step would change how much of the world is visible.
- A quality setting the player picks: `resolutionScale` set by hand on [the display](display.md).
- Stutter from per-frame JavaScript — physics, animation curves: [Fixed-timestep simulation
  loop](fixed-timestep-loop.md); fewer pixels make no script faster.

## Saves you from

GPU timestamp queries under WebGPU and WebGL 2 read as a median over a window of frames, a step
down and a step up that backs off after each failed try, the frames after a resize skipped while
shaders compile, and a fallback to the pace of the animation frames that tells a 30 Hz screen from
a slow GPU.
