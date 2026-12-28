---
id: spatial-hash-grid
title: Renderables in a spatial hash grid
topic: tile-maps
since: 0.20.0
exports: [Map2DSpatialHashGrid, IMap2DRenderableArea, AABB2]
builds: [endless-2d-map]
guide:
  - map2d.md#renderables-in-a-spatial-hash-grid
  - map2d.md#defaults-and-how-they-play-together
  - map2d.md#who-disposes-what
combinesWith:
  - id: tile-map
    why: "The map draws the ground, the grid finds what stands on it: the pickups in the rectangle of the view, drawn as sprites of their own."
  - id: object-squares
    why: "What blocks the way: a square adds its colliders to the grid and takes them out through `onFree()`, and `findWithin()` answers those near the player, however far the world reaches."
variants:
  - name: A query per frame
    description: "`grid.findWithin()` fills an array kept across frames with what lies in the cells of the rectangle, each renderable once."
  - name: A renderable that moves
    description: "A new `aabb`, and `grid.add()` again: the grid moves it into the cells it reaches now."
  - name: A whole level at once
    description: "`grid.add()` with one array — a spread runs into the argument limit of the engine."
  - name: The next level
    description: "`grid.clear()` lets go of every renderable and takes the table of the cells back to the size it started with."
---

A `Map2DSpatialHashGrid` files anything with an `aabb` — an `AABB2`, the rectangle of the module:
`left`, `top`, `width`, `height`, `y` growing south — into every cell of a grid its box reaches, and
hands out what lies in the cells of a rectangle, each renderable once and in no fixed order. A query
costs the cells of its rectangle or the cells the grid holds, whichever are fewer.

## Good for

- The pickups, enemies and props of a large level, drawn only where the view is.
- The candidates of a collision test: the bullets near the ship, the units in a selection
  rectangle.
- Levels that come and go, each loaded as one list and cleared with the next.

## Not for

- Chunks of a map that never move, found by a point: [A quad tree of chunks](chunk-quad-tree.md).
- The tiles of the ground: [Tile maps](tile-map.md), which stream them from tile ids.

## Saves you from

A `Map` from cell coordinates to sets, a renderable entered into every cell its box reaches and taken
out of the cells of its old box on a move, hits deduplicated across cells, and a table that shrinks
back after a large level.
