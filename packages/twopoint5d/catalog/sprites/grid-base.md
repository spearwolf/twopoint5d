---
id: grid-base
title: A grid base — sprites that bend
topic: sprites
since: 0.24.0
exports: [gridBase, GridBase, GridBaseOptions, GridBaseVO]
builds: [demo-effects]
demos: [swaying-grass, ui-panels]
guide:
  - sprites.md#a-grid-base
  - sprites.md#waves-sway-and-scroller
  - sprites.md#nine-slice-panels
  - sprites.md#segments-ropes-chains-lasers
combinesWith:
  - id: sprite-kinds
    why: "The grid is the `base` of a kind, and everything that works on the quad — placements, passes, frames, the trim — works on it unchanged."
  - id: segments
    why: "On `gridBase({columns: n, rows: 1})` every column line lies at its own point of the segment: a strip that a mesh stage of one's own bends into a lightning bolt."
  - id: axis-billboards
    why: "Under an axis billboard, plants on `gridBase({columns: 1, rows: n})` stand upright towards the camera and bend in the wind under a `wave()`."
  - id: waves
    why: "Under `wave({weight: 'top'})` every row line of `gridBase({columns: 1, rows: n})` moves by its own weight: the stem bends where the quad would only shear."
  - id: nine-slice
    why: "`NineSlice` moves the inner lines of `gridBase({columns: 3, rows: 3})` to the border of the frame: a panel whose border keeps its pixels."
  - id: gusts
    why: "On `gridBase({columns: 1, rows: n})` a blade curls in the gusts of a `Wind`, where the quad only shears."
variants:
  - name: Grass that bends
    description: "`gridBase({columns: 1, rows: 8})` under a `wave()`: every row line moves by its own weight, and the stem curves where on the quad it would only shear."
    demo: swaying-grass
  - name: Panels whose border keeps its size
    description: "`gridBase({columns: 3, rows: 3})` under `NineSlice`."
    demo: ui-panels
  - name: A strip along a segment
    description: "`gridBase({columns: n, rows: 1})` under a segment placement, one point of the segment per column line."
---

`gridBase()` is the quad of a sprite cut into a grid of cells, laid out as `QuadBase`
lays out its four corners, so a stage can move each grid line on its own and the image follows. One
grid size is one shared base, recognised by identity, and kept for as long as a kind built on it
lives.

## Good for

- Grass, reeds and flags that bend in the wind instead of leaning stiffly.
- Nine-slice windows, buttons and bars whose border keeps its pixel size however far the middle
  stretches.
- A mesh stage of one's own that moves the inside of a sprite: a ripple, a bulge, a bolt along a
  segment.

## Not for

- A stage that moves, scales, shears or turns the sprite as a whole: the quad does that with four
  vertices, where a grid shades more for every cell — `QuadBase` ([Sprite kinds](sprite-kinds.md)).
- A shape that is no rectangle cut into cells: a mesh of its own.

## Saves you from

An index buffer and uvs for a grid of quads per sprite, a uv per vertex exact enough to tell its
grid line in the shader, and one base per grid size, kept while kinds use it and let go after.
