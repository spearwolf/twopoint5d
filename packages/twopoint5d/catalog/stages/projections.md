---
id: projections
title: Orthographic and parallax projections — a view in world units for any canvas
topic: stages
since: 0.22.0
exports:
  - OrthographicProjection
  - OrthographicProjectionSpecs
  - ParallaxProjection
  - ParallaxProjectionSpecs
  - ProjectionFitSpecs
  - ProjectionPlane
  - ProjectionPlaneDescription
  - FramingOptions
  - FramingSide
builds: [parallax-scroller, endless-2d-map, adventure-escape-room]
demos: [stage-projections, display-minimal, rope-bridge, platformer]
guide:
  - stages.md#projections
  - stages.md#orthographic-or-parallax
  - stages.md#the-projection-plane
  - stages.md#framing-a-box
  - stages.md#fitting-the-view
  - stages.md#changing-the-fit-while-it-runs
  - stages.md#depth-under-a-parallax-projection
  - stages.md#from-the-pointer-to-the-plane
  - display.md#pixel-art-through-a-projection-pixelsnap
  - display.md#a-display-zoom-or-pixelsnap
  - display.md#the-fit-of-a-projection
combinesWith:
  - id: stage-2d
    why: "The projection builds the camera of the stage on the first resize with an area and places it on every resize; a new fit takes effect after `stage.needsUpdate = true`."
  - id: display
    why: "Under a display `pixelZoom` the container counts pixels of the art, and `pixelSnap` on the projection makes every unit a whole number of them on top: the cheapest pixel-exact setup."
  - id: camera-rig
    why: "A viewpoint of the rig is given in the frame of the projection — `x` and `y` on the plane, then the distance —, so a resize or a new fit re-frames every pose by itself."
  - id: stage-art
    why: "Handed `stage.projection`, a `StageArt` lies in the plane of the projection, and under a `ParallaxProjection` it reads `distanceToProjectionPlane` and draws every depth as painted at the rest of the camera."
variants:
  - name: Orthographic
    description: "`OrthographicProjection`: everything as large as on the plane, and as fast — UI, tile maps, pixel art."
    demo: stage-projections
  - name: Parallax
    description: "`ParallaxProjection`: larger and faster in front of the plane, smaller and slower behind it; `getScaleFactor()` and `getParallaxFactor()` say by how much."
    demo: stage-projections
  - name: A fixed view on any screen
    description: "`{fit: 'contain', width, height}` shows at least that rectangle, and more along the longer side of the canvas."
    demo: display-minimal
  - name: Pixel art through the projection
    description: "`pixelSnap: true` beside the fit: a zoom of whole pixels of the drawing buffer, the edges of the view on whole units."
    demo: rope-bridge
  - name: Framing a box
    description: "`ParallaxProjection.framing()` with a `side`: the face of the box toward the camera, fitted `'contain'` and pixel-exact on that face."
  - name: The floor from above
    description: "An `'xz|…'` plane looks at the floor of a world whose `y` is up."
  - name: A plane of your own
    description: "`new ProjectionPlane()` from a `THREE.Plane` and the up vector of the camera."
  - name: A fit that changes while it runs
    description: "A write to the specs and `stage.needsUpdate = true`; one specs object can serve several projections."
    demo: stage-projections
handRolled:
  - pattern: '(?<!pixelZoom\s*=\s*)Math\.min\(\s*\(?[\w.]*(clientWidth|innerWidth|offsetWidth|rect\.width)\b[^,]*\/[^,]*,\s*\(?[\w.]*(clientHeight|innerHeight|offsetHeight|rect\.height)\b'
    says: a 'contain' fit of the view worked out by hand
    hit: 'const scale = Math.min(canvas.clientWidth / WIDTH, canvas.clientHeight / HEIGHT);'
    miss: 'display.pixelZoom = Math.min(window.innerWidth / 400, window.innerHeight / 240);'
---

An `OrthographicProjection` or a `ParallaxProjection` turns the size of the canvas into a view in
world units and builds and places the camera of a `Stage2D` for it: one unit per CSS pixel, a fixed
zoom, or a rectangle of the world fitted `'contain'` or `'cover'` into a canvas of any shape. The
camera looks at a projection plane; the orthographic one shows everything as large as on that plane,
the parallax one larger in front of it and smaller behind.

## Good for

- A level of 640 × 360 units that shows the same on a phone held sideways and on a 4K monitor, with
  more of the world along the longer side.
- A side-scroller whose backdrop layers scroll slower behind and faster in front by their depth
  alone, under a `ParallaxProjection`.
- Pixel art crisp at a fractional `devicePixelRatio` through `pixelSnap`, drawn at the full pixel
  ratio — the platformer.
- Pixel art beside smooth text, gradients or a glow, the same way — the rope bridge under its
  bloom.
- Tile maps, UI and anything flat under an `OrthographicProjection`.
- A room, a diorama or a level shown whole from one side by `framing()`, on a container of any
  shape.
- A tap mapped to the point of the plane under it, whatever the CSS pixels, buffer pixels and zoom.

## Not for

- The camera of a `.glb`, or one an animation moves: [Looking through a
  camera](camera-projection.md).
- Moves between viewpoints, a zoom, a look around: [The camera rig](../camera/camera-rig.md); the
  projection places the camera at its rest.
- The fit of a rectangle for a layout of your own, without a camera: [The fit of a
  rectangle](fit-into-rectangle.md).
- Pixel art that turns and scrolls in pixels of the art, at the lowest cost: a display `pixelZoom`
  ([The display](../display/display.md)), which draws at the resolution of the art.
- Parallax layers of pixel art: `pixelSnap` holds only the projection plane to whole pixels, and a
  layer at another depth is drawn at a fractional zoom. Layers on the plane of an
  `OrthographicProjection`, each moved by its own share of the camera in whole pixels, stay crisp —
  the backdrop of the lookbook demo `platformer`.

## Saves you from

The frustum or the field of view worked out from the canvas for a `contain` or `cover` fit, a field
of view derived from the distance so the plane keeps its size under perspective, a zoom rounded to
whole pixels of the buffer with the edges of the frustum on whole units, and the camera placed again
on every resize.
