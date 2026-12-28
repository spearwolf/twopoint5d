---
id: tile-map
title: Tile maps — a grid of tiles streamed around the view
topic: tile-maps
since: 0.18.0
exports:
  - Map2D
  - Map2DTileStreamer
  - Map2DTileRenderer
  - TileSpritesFactory
  - TileSprites
  - TileSpritesGeometry
  - TileSpritesMaterial
  - TileSpritesMaterialParameters
  - TileSprite
  - TileSpriteDescriptor
  - TileBaseSprite
  - TileBaseSpriteDescriptor
  - RepeatingTilesProvider
  - RepeatingTilesPatternType
  - LimitToAxisType
  - CameraBasedVisibility
  - TileBox
  - RectangularVisibilityArea
  - CameraBasedVisibilityHelpers
  - RectangularVisibilityAreaHelpers
assets: [sprite-sheet-grid]
builds: [endless-2d-map, strategy-2-5d, character-in-a-level]
demos: [map2d-cam-visi, map2d-rect-visi]
guide:
  - map2d.md#tile-maps
  - map2d.md#a-map-under-a-camera
  - map2d.md#a-map-in-a-rectangle
  - map2d.md#defaults-and-how-they-play-together
  - map2d.md#changing-a-map-while-it-runs
  - map2d.md#seeing-what-the-visibility-decided
  - map2d.md#who-disposes-what
combinesWith:
  - id: tile-sets
    why: "`TileSpritesFactory` takes a `TileSet`: the id the data gives a cell picks the tile of that id out of a grid sheet."
  - id: texture-store
    why: "`store.getAsync(id, ['tileSet', 'texture'])` hands out the tile set of a catalog item and the image that is the `colorMap` of the tile sprites."
  - id: pan-control
    why: "`panControl.update()`, then `map2d.centerX` and `centerY` set from `panControl.panView`, every frame: the map scrolls under WASD."
  - id: tile-map-parts-of-your-own
    why: "A data provider, a tile factory or a visibilitor of one's own takes the place of a built-in part, and the streaming around it stays."
  - id: spatial-hash-grid
    why: "What stands on the ground goes into a grid by its `aabb`: `findWithin()` with the rectangle of the view answers the pickups to draw this frame, each once, and `clear()` lets go of a level for the next."
  - id: field-squares
    why: "`FieldSquares` is the factory of a `Map2DTileRenderer` that makes a field endless: the map's visibilitor decides which squares exist, on a grid of the field's `chunkSize`, and the factory plants and frees them."
  - id: object-squares
    why: "`ObjectSquares` is the factory of a `Map2DTileRenderer` for things that are no tiles: the map's visibilitor decides which squares exist, and the function sets down what stands in each."
variants:
  - name: Under a camera
    description: "`map2d.visibilitor = new CameraBasedVisibility(camera)`: the tiles the frustum reaches, nearest first, out to the horizon of a tilted view."
    demo: map2d-cam-visi
  - name: In a rectangle
    description: "`new RectangularVisibilityArea()`: the tiles a rectangle around the view center covers, wherever the camera looks."
    demo: map2d-rect-visi
  - name: A pattern without an end
    description: "`new RepeatingTilesProvider(rows)` repeats a pattern of tile ids from `(0, 0)` in both directions; the id `0` is a hole."
    demo: map2d-cam-visi
  - name: A strip
    description: "`new RepeatingTilesProvider(rows, 'horizontal')` repeats the pattern along x alone, and every cell outside its rows is a hole."
  - name: A rectangle that keeps its middle
    description: "`area.atLimit = 'cap'`: a rectangle over the tile limit lays out the tiles in its middle and warns once, instead of throwing."
  - name: The rectangle in the scene
    description: "`RectangularVisibilityAreaHelpers` with `show = true` draws the rectangle of the area into the scene, so tiles can be watched coming and going at its edge."
    demo: map2d-rect-visi
  - name: What the camera saw
    description: "`CameraBasedVisibilityHelpers` with `show = true` draws the box of every visible tile and where the rays of the frustum met the map plane."
---

A `Map2D` lays a grid of tiles out on the XZ plane of its node — endless, or as large as a level — and builds only the tiles
the view reaches, one sprite per cell, in one instanced `TileSprites` mesh: a tile that leaves the
view gives its sprite back for one that enters it. A data provider says the tile id of each cell, a
`TileSet` the frame of each id, and a visibilitor which cells are in view — the frustum of a camera,
or a rectangle around the view center. `update()` runs once per frame, and a view that stands still
costs no pass over the tiles.

## Good for

- The ground of an endless map under a perspective camera that looks down at it, out to a horizon
  hidden in fog.
- A tilted strategy map scrolled with the keys, its tiles out of a grid sheet in a catalog.
- A map that scrolls in a fixed window of the world, whatever the camera does.
- Holes in the ground — the id `0` leaves its cell empty.
- The level of a platformer, of a fixed size and seen from the side: the node turned by
  `rotation.x = Math.PI / 2` faces a camera under an `'xy|…'` projection, its rows run down the
  screen, and a data provider of one's own answers `0` beyond the level's edges.

## Not for

- The ids of a level out of a file, a generator or a server: a data provider of one's own
  ([Parts of a tile map of one's own](tile-map-parts-of-your-own.md)) — the built-in one repeats a
  pattern.
- Units, pickups and props that stand on the map: sprites of their own
  ([FeatureSprites](../sprites/feature-sprites.md)), found in view by [a spatial hash
  grid](spatial-hash-grid.md).
- A ground with hills: [Terrain](../open-world/terrain.md).
- A backdrop painted as one picture: [Stage art](../stage-art/stage-art.md).

## Saves you from

The cells a camera frustum reaches on the ground plane, worked out nearest first under a cap; a pool
of tile sprites handed from the cells that leave the view to the ones that enter it; the frame of a
tile set written per cell into one instanced mesh; and the pass over the tiles skipped while the view
stands.
