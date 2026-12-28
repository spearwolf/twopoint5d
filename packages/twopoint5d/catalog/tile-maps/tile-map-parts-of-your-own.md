---
id: tile-map-parts-of-your-own
title: Parts of a tile map of one's own — tile data, tiles and visibility
topic: tile-maps
since: 0.20.0
exports:
  - IMap2DTileDataProvider
  - IMapTileFactory
  - noTileCapacity
  - IMap2DTileRenderer
  - IMap2DVisibilitor
  - IMap2DVisibleTiles
  - IMap2DVisibilitorHelpers
  - IMap2DTileCoords
  - Map2DTileCoords
  - Map2DTileCoordsUtil
  - TilesWithinCoords
  - tileKey
  - packTileCoords
  - Dependencies
  - DependencyCallbacks
  - DependencyDeclaration
  - DependencyKey
  - DependencyShape
  - DependencyValues
  - EqualityCallback
  - CloneCallback
  - CopyCallback
builds: [endless-2d-map]
demos: [map2d-tile-sprites]
guide:
  - map2d.md#tile-maps
  - map2d.md#a-map-in-a-rectangle
  - map2d.md#changing-a-map-while-it-runs
  - resource-lifecycle.md#1-ownership
combinesWith:
  - id: tile-map
    why: "A part of one's own goes where the built-in one goes — the `tileDataProvider` of a `TileSpritesFactory`, the factory of a `Map2DTileRenderer`, the `visibilitor` of a `Map2D` — and the map streams around it as before."
  - id: chunk-quad-tree
    why: "`getTileIdAt()` of a data provider answered out of the chunks of a Tiled layer: `findChunksAt(x, y, target)[0]?.readDataIdAt(x, y)`."
  - id: object-squares
    why: "`ObjectSquares` is an `IMapTileFactory` with the work done: the objects stay out of the node that travels with the map, and one function takes the place of the six methods."
variants:
  - name: Tile data of one's own
    description: "An object with `getTileIdAt()` and `getTileIdsWithin()`, handed to a `TileSpritesFactory` as its data, and a `contentSerial` that moves when its ids change."
  - name: Tiles laid out by hand
    description: "A `Map2DTileRenderer` without a map: `beginUpdatingTiles()`, an `addTile(new Map2DTileCoords(x, y, aabb))` per tile, `endUpdatingTiles()`."
    demo: map2d-tile-sprites
  - name: Tiles that are no sprites
    description: "A factory of one's own builds anything per tile in `createTile()`, answers `undefined` for a cell without one and `noTileCapacity` while it is full, and gets each tile back through `destroyTile()`. The node it is handed in `addToNode()` travels with the center of the map under a `RectangularVisibilityArea`, so what stands in a world goes into a group of its own."
  - name: A view of one's own
    description: "A visibilitor answers the visible tiles held against the last ones — to create, to reuse, to remove — and the same `serial` for a result that stands."
  - name: A recomputation only on a change
    description: "`new Dependencies([...keys])` and `if (dependencies.changed({...values})) recalculate()`; `Dependencies.cloneable()` for a three.js value written in place."
---

The parts of a `Map2D` are contracts, and each can be one's own: a data provider that answers the
tile id of a cell, a tile factory that builds the tile of a cell and takes it back, a tile renderer
that holds the tiles of one factory, and a visibilitor that decides which cells are in view. Their
currency is `Map2DTileCoords` — a cell, its key from `tileKey()` and the rectangle it covers —, and
`Dependencies`, the guard the built-in visibilitors recompute behind, tells whether the values a
result was worked out from have changed.

## Good for

- The ids of a level out of a Tiled map, a noise generator or a server, laid out by the tile sprites
  of the map.
- Something other than a sprite per cell that comes and goes with the view, and that no factory of the
  library makes — a light, a sound, a cell of a simulation.
- A view of one's own: the cells in a radius around the player, or those the fog of war has lifted.
- A visibilitor or a layout of one's own that recomputes only when its inputs changed —
  `Dependencies`, as the built-in visibilitors do.
- A `Map` or a `Set` keyed by tile: `tileKey()` for the key a `Map2DTileCoords` carries,
  `packTileCoords()` for a number on a hot path.

## Not for

- Houses, props, colliders and triggers that stand in an endless world: [Things in an endless
  world](../open-world/object-squares.md), a factory that takes one function.
- A pattern of ids repeated without an end, tiles in view of a camera or a rectangle: the built-in
  parts of [Tile maps](tile-map.md).
- Chunks of a land with hills: [Terrain](../open-world/terrain.md).

## Saves you from

The streaming around a part of one's own: every tile given back to its factory before the factory
goes, a cell asked about again once a full factory has room, a renderer left out of the frame while
the view stands, the arithmetic from the units of the map to the cells of the grid, and a compare of
the last inputs before a recomputation.
