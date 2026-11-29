---
id: chunk-quad-tree
title: Chunks of a map, found by a quad tree
topic: tile-maps
since: 0.20.0
exports:
  - ChunkQuadTreeNode
  - IChunkQuadTreeChildNodes
  - Quadrant
  - IDataChunk2D
  - DataChunk2D
  - DataChunkCoords2D
  - DataIdsChunk2D
  - DataIdsChunk2DParams
  - StringDataIdsChunk2DParams
  - Uint32DataIdsChunk2DParams
  - NumberDataChunk2D
  - NumberDataChunk2DParams
  - StringDataChunk2D
  - StringDataChunk2DParams
builds: [endless-2d-map]
demos: [quadtree-playground]
guide:
  - map2d.md#chunks-of-a-map-found-by-a-quad-tree
  - map2d.md#defaults-and-how-they-play-together
  - map2d.md#who-disposes-what
combinesWith:
  - id: tile-map-parts-of-your-own
    why: "A data provider of one's own answers the tile id of a cell out of the tree: `findChunksAt(x, y, target)[0]?.readDataIdAt(x, y)`."
  - id: canvas-2d-stage
    why: "The chunks and the split lines of a tree painted with the Canvas 2D API, on a stage of the scene: the quadtree playground."
variants:
  - name: The chunks of an infinite Tiled layer
    description: "A `DataIdsChunk2D` per `{x, y, width, height, data}` of the layer, the ids in base64, decoded on the first read."
  - name: A value per chunk
    description: "`NumberDataChunk2D` carries a number per chunk — the chunks of the playground."
    demo: quadtree-playground
  - name: A name per chunk, or none
    description: "`StringDataChunk2D` carries a string, `DataChunk2D` nothing but its rectangle."
  - name: Chunks that arrive later
    description: "`appendChunk()`, then `subdivide()` on the root, which splits the leaves filled since."
  - name: A flatter tree
    description: "`subdivide()` with `maxChunkNodes` keeps more chunks in a leaf before it splits."
    demo: quadtree-playground
---

A `ChunkQuadTreeNode` holds the rectangles of a map — chunks, each with its data — and finds the ones
a view reaches or a point lies in. One `subdivide()` after the tree is filled splits it along the
axes that separate the chunks; a query then fills an array kept across frames, allocating nothing.
A `DataIdsChunk2D` reads the tile ids of a chunk out of a `Uint32Array` or out of base64, as an
infinite layer of a Tiled map writes them.

## Good for

- A large Tiled map whose infinite layer comes in chunks: the chunks in view, frame by frame.
- The tile id under a click, out of the chunk that holds the point.
- Zones of a map — a region with a number or a name — looked up by a point.

## Not for

- Objects that move: [A spatial hash grid](spatial-hash-grid.md), where a second `add()` moves a
  renderable — a chunk stays in the node it was filed into.
- Drawing the tiles of the chunks: the tree only finds them — [a tile map](tile-map.md) draws them
  through a data provider over the tree ([Parts of a tile map of one's
  own](tile-map-parts-of-your-own.md)).

## Saves you from

A decoder of Tiled's base64 ids into a `Uint32Array`, the splits along the axes between the chunks,
and a query that walks the tree into an array of its own instead of a new one per frame.
