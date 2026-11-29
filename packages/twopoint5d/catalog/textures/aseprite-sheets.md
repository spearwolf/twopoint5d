---
id: aseprite-sheets
title: Aseprite sheets — frames, tags and slices
topic: textures
since: 0.24.0
exports:
  - AsepriteJson
  - AsepriteParseOptions
  - isAsepriteFrameData
  - AsepriteFrameData
  - AsepriteFrameSlice
  - AsepriteJsonData
  - AsepriteJsonFrameData
  - AsepriteJsonArrayFrameData
  - AsepriteMetaData
  - AsepriteFrameTag
  - AsepriteDirection
  - AsepriteLayer
  - AsepriteRect
  - AsepriteSlice
  - AsepriteSliceKey
assets: [aseprite-export]
demos: [platformer, ui-panels]
guide:
  - sprites.md#aseprite-sheets
  - textures.md#the-catalog
  - textures.md#getting-values-out
  - stage-art.md#a-scene-out-of-an-aseprite-file
combinesWith:
  - id: frame-based-animations
    why: The tags arrive as a `FrameBasedAnimations` with the artist's timing — per-frame durations, ping-pong, a Repeat of 1 as a one-shot — ready to bake for the sprites.
  - id: texture-store
    why: "An atlas item is enough: the store knows the json by its `meta.app`, and the item's own `frameBasedAnimations` are added beside the tags."
  - id: animation-frame-at
    why: "The frame a tag shows at a time, read on the CPU, carries the slices of that frame: the hit box of the kick the GPU draws right now."
  - id: anchor
    why: "`setAnchorFromPivot()` stands a sprite on the pivot of its slice: the feet on the position."
  - id: nine-slice
    why: "`setSliceFrame()` with the name of a slice takes a panel and its border out of the center of a slice: a UI kit on one canvas, every panel by name."
variants:
  - name: In a catalog
    description: An atlas item whose json Aseprite wrote; its tags become the animations of the item.
    demo: platformer
  - name: The playback from code
    description: "`playback: {kick: 'once'}` on the item, or on `AsepriteJson.parse()`, for a sheet exported without Aseprite's Repeat."
  - name: Slices of a frame
    description: "`isAsepriteFrameData(frame.data)` narrows the data of a frame and reads its slices — a hit box, a pivot, the centre of a panel."
    demo: platformer
  - name: By hand
    description: "`AsepriteJson.parse(json)` answers the atlas, the `meta` and the animations."
---

`AsepriteJson.parse()` reads the json of Aseprite's "Export Sprite Sheet", layout "Hash" or "Array",
into an atlas of the frames, the `meta`, and one animation per frame tag — its direction, the
duration of each frame and its Repeat kept. Every frame carries the slices in force at it. In a
`TextureStore` catalog such a json is recognised by its `meta.app`, and its tags become the
animations of the item.

## Good for

- A character drawn in Aseprite with `idle`, `walk` and `kick` tags, played on the GPU as the
  artist timed them, a held key frame included.
- One-shots — a kick, a hit, a death — that hold their last frame, out of tags with a Repeat of 1.
- Hit boxes, a pivot under the feet or the centre of a nine-slice panel, drawn as slices in Aseprite
  and read per frame.
- A kit of UI panels in one Aseprite file, each panel a slice.

## Not for

- A sheet exported with "Split Layers" or "Split Tags" for a sprite: the frame indices of its tags
  are positions in the frame list, and the tags point at the wrong entries.
- A scene painted in Aseprite, one layer per moving part: [Stage art](../stage-art/stage-art.md),
  which reads the sheet split by layers.
- A TexturePacker or free-tex-packer pack: [TexturePacker atlases](texturepacker-atlas.md).

## Saves you from

A parser for both layouts, the tags turned into animations with their direction, ping-pong, Repeat
and per-frame durations, the slice keys resolved per frame, and a check of the whole sheet before
the atlas changes.
