---
id: stage-art
title: Stage art — a painted scene, layer by layer, on a stage
topic: stage-art
since: 0.26.0
exports:
  - StageArt
  - StageArtOptions
  - StageArtSource
  - StageArtProblem
  - ArtLayer
  - ArtLayerOptions
  - ArtLayerDef
  - ArtPose
  - StageArtSpriteApi
  - StageArtExtraApi
assets: [layered-art, aseprite-export, texturepacker-atlas]
builds: [adventure-escape-room, parallax-scroller]
demos: [stage-art-aseprite, stage-art-layer-files, stage-art-machine, stage-art-depth]
guide:
  - stage-art.md#a-scene-out-of-an-aseprite-file
  - stage-art.md#a-scene-out-of-layer-pngs
  - stage-art.md#a-scene-out-of-a-packed-atlas
  - stage-art.md#loose-props
  - stage-art.md#moving-a-layer
  - stage-art.md#a-strip-of-steam
  - stage-art.md#a-painted-scene-made-deep
  - stage-art.md#art-on-a-top-left-stage
  - stage-art.md#drawing-on-demand
  - stage-art.md#a-click-on-a-layer
  - stage-art.md#reloading-a-sheet-while-the-page-runs
  - stage-art.md#cheat-sheet
  - stage-art.md#stageart
  - stage-art.md#sources
  - stage-art.md#setting-a-pose
  - stage-art.md#depth-under-a-parallax-camera
  - stage-art.md#the-plane
  - stage-art.md#drawing-on-demand-takechanged
  - stage-art.md#picking-and-more-features
  - stage-art.md#loaded-and-problems
combinesWith:
  - id: art-tracks
    why: "`art.apply()` samples a timeline of poses into a layer, and the same time shows the same picture — under a slider as in a replay."
  - id: atlas-adapters
    why: "`atlasAdapter: 'aseprite'` on the item of a sheet split by layers hands stage art an atlas `AsepriteJson.parse()` filled, out of which a `StageArt` reads the layers, the stack, the pivots, the depths and the tags."
  - id: texture-store
    why: "A `{store, id}` source follows its item: the sheet parsed again under the id reaches the running art, every pose kept."
  - id: animation-frame-at
    why: "A strip out of a packed atlas or of layer files, which carries no tag, steps a layer through its frames by `animationFrameAt()` and a `set()` that writes the answer as the frame."
  - id: projections
    why: "Handed `stage.projection`, a `StageArt` lies in the plane of the projection, and under a `ParallaxProjection` it reads `distanceToProjectionPlane` and draws every depth as painted at the rest of the camera."
  - id: camera-rig
    why: "On a `ParallaxProjection` under a rig a `StageArt` is a multiplane camera: at the rest the painting, and once the rig moves the camera the planes part — the drowned platform."
  - id: drawing-on-demand
    why: "`art.takeChanged()` is the frame step of a `FramePacer` as it stands: a painted room that stands still costs no draw, and its strip of steam at 8 frames a second draws 8 frames a second."
  - id: stage-renderer-host
    why: "A renderer without a host draws a `StageArt` in the frames a `FramePacer` asks for, with `art.update()` after `sr.updateFrame()` and before `renderTo()`."
  - id: sprite-picking
    why: "`art.mesh` goes to a `SpritePicker` as it is, and `art.layerOf()` of the hit sprite names the layer under the pointer, pixel-exact through the clear parts of a layer."
  - id: fade-and-flash
    why: "`features: [Flash]` on a `StageArt` adds a flash to every layer, written through `layer.sprite`: the layer under the pointer lights up."
variants:
  - name: One Aseprite file
    description: "`{store, id}` of an item with `atlasAdapter: 'aseprite'`, the sheet exported split by layers: no layer named in the code."
    demo: stage-art-aseprite
  - name: Layer PNGs
    description: "`{files, baseUrl}`, bottom first: the names give a depth (`wall@240.png`), a pivot (`coral.pivot.png`) and frames (`motes-1.png`), and the art packs the files into an atlas of its own, read linearly or, with `filter: 'nearest'` beside the files, as pixel art wants it."
    demo: stage-art-layer-files
  - name: Dropped files
    description: "`{files: [...event.dataTransfer.files]}`: a drop zone hands the `File`s of a drop to the art, which names each layer by `file.name` and decodes it in the browser — no server, no request."
  - name: A packed atlas
    description: "`{store, id}` of a trimmed atlas, its stack named in `only` and what the picture cannot say in `layers`."
    demo: stage-art-machine
  - name: Loose props
    description: "`{atlas, texture, layers: [...]}`: the frames, the pivot and the place of each layer, for props never painted together."
  - name: Made deep
    description: "Depths under a `ParallaxProjection`, compensated so the camera at rest sees the painting; `compensateDepth: false` draws far layers small."
    demo: stage-art-depth
  - name: A top-left stage
    description: "A projection on `'xy|top-left'`: the art turns its mesh into the plane, the scene upright and unmirrored."
    demo: stage-art-aseprite
  - name: Reloaded while the page runs
    description: "The store item parsed again with new urls: the running art takes the new export, and every layer keeps its handle and its pose."
---

A `StageArt` turns the layers of a painted scene into quads in the plane of a stage, each at the
pixel position it was painted at, all of them one `FeatureSprites` drawn in one draw call. The file is
the layout: out of an Aseprite sheet split by layers, a list of full-canvas layer PNGs or a trimmed
atlas it reads the stack, the boxes, the pivots, the depths and the tags, and each layer then moves,
turns, fades and changes its frame by a pose in the artwork pixels of the paint tool. What it cannot
read hides that one layer and goes into `art.problems`, and the rest of the scene goes on.

## Good for

- The rooms of a point-and-click adventure painted in Aseprite, Photoshop or Krita — a carafe that
  pours, steam that puffs, the layer under the pointer lit up.
- A machine rendered part by part and packed into one sheet, whose lever, needle and flywheel run on
  one timeline.
- A painted scene made deep, a multiplane camera: at the rest of the camera the painting, and once
  it moves the far planes drift and the near ones pass in front.
- Art the artist exports again while the page runs, taken by the running scene.
- A scene that stands still between clicks and costs no draw.

## Not for

- A character with `idle`, `walk` and `kick` tags out of an Aseprite sheet: [Aseprite
  sheets](../textures/aseprite-sheets.md) on a sprite — a layer of art is one named picture.
- Many copies of one prop — a crowd, a swarm, particles: sprites of
  [FeatureSprites](../sprites/feature-sprites.md); a layer of art is one named picture of the scene.
- Ground that scrolls without an end: [Tile maps](../tile-maps/tile-map.md).

## Saves you from

The stack, the trim boxes and the pivots read out of an export; layer PNGs trimmed to their pixels
and packed into an atlas; poses mapped from artwork pixels, `y` down, to units of the stage; the
scale that keeps a layer at a depth as painted at the rest of a parallax camera; and the layers
sorted back to front by depth and order, with every change of the picture reported to a frame pacer.
