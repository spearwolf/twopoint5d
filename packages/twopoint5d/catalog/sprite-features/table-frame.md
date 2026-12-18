---
id: table-frame
title: Frames out of a table — a frame by number, and directional sprites
topic: sprite-features
since: 0.24.0
exports: [TableFrame, tableFrame, TableFrameApi, TableFrameOptions]
assets: [eight-direction-renders, texturepacker-atlas]
builds: [boomer-shooter]
demos: [boomer-shooter-corridor]
guide:
  - sprites.md#frames-out-of-a-table-tableframe
  - sprites.md#axis-billboards
  - sprites.md#animated-frames
  - sprites.md#uploads-static-and-dynamic-attributes
combinesWith:
  - id: frame-table
    why: "The table is the `frameTable` texture a `FrameTable` bakes: `FrameTable.fromAtlas(atlas, /^card_/)` lays out the frames, and `indexOf()` answers the number to write."
  - id: axis-billboards
    why: "With `Yaw` and `tableFrame({views: 8})` reading a `FrameTable`, an enemy rendered from eight directions stands upright under an axis billboard and shows the side the camera sees."
  - id: frame-hull
    why: "`FrameHull` cuts each entry of the frame table `TableFrame` reads, with or without views: one bake of `bakeFrameHulls()` beside the bake of the table."
variants:
  - name: A frame by number
    description: "`TableFrame` and `frameIndex`: a tile, a card, a digit the game picks."
  - name: Directional sprites
    description: "`tableFrame({views: 8})` with `Yaw`: in the frame `frameIndex` the shader picks the view the camera sees the sprite from."
    demo: boomer-shooter-corridor
  - name: Animated on the CPU
    description: "`attributeUsage: {dynamic: ['frameIndex']}` for a `frameIndex` written every frame — idle, walk, hurt."
    demo: boomer-shooter-corridor
---

`TableFrame` stores one number per sprite, `frameIndex`, and reads its frame out of a frame table, a
data texture of frames: "frame 17 of this set", a turned or trimmed frame drawn as `AtlasFrame` draws
it. `tableFrame({views: n})` makes directional sprites of it: within the frame `frameIndex` it picks
the view the camera sees the sprite from, by the sprite's `Yaw`.

## Good for

- Cards, digits, tiles and poses the game picks on the CPU: one number, written when it changes.
- The eight-direction enemies of a boomer shooter, and the prerendered tree under a camera that keeps
  its height: front, flanks and back come round as the camera walks around them.
- Animations the game runs on the CPU, frame by frame, as one number per sprite.

## Not for

- A 3D object under a camera that rises over it, which shows the same side views from above:
  [Impostors](../sprites/impostors.md).
- An animation that plays by itself, without a write per frame: [Animated frames](animated-frames.md).
- Frames that arrive after the bake — labels added to a run-time atlas while the game runs: a bake
  holds the frames it was given, and a new one reaches the sprites only with the next bake — [Frames
  out of an atlas](atlas-frame.md), which writes the frame into the sprite.

## Saves you from

Nine numbers of tex coords, turn and trim stored per sprite, the angle from the camera to every
sprite against its heading turned into a view in every frame, and a fallback straight above the
sprite, where that angle is undefined.
