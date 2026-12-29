---
id: object-squares
title: Things in an endless world — houses, city blocks, wrecks and colliders, set down around the player, taken away behind
topic: open-world
since: unreleased
exports: [ObjectSquares, ObjectSquare, ObjectSquaresOptions, SquareWindow, SquareWindowOptions]
assets: [gltf-model]
builds: [open-world]
demos: [dead-mile, tall-grass, shieldmaiden-ride]
guide:
  - open-world.md#the-squares-around-whoever-moves-squarewindow
  - open-world.md#things-in-an-endless-world-objectsquares
  - open-world.md#a-road-of-wrecks-without-an-end
  - open-world.md#the-blocks-of-a-neon-city-and-their-lamps
  - open-world.md#triggers-spawn-points-and-sounds
  - open-world.md#poles-whose-wires-run-from-square-to-square
  - open-world.md#a-model-that-is-loaded-on-demand
  - open-world.md#the-options-of-object-squares
  - open-world.md#what-object-squares-refuse-and-when-something-throws
  - open-world.md#what-object-squares-cost-and-who-disposes-what
combinesWith:
  - id: terrain
    why: "Houses, lamps and colliders of `ObjectSquares` stand on the land by the height function the `Terrain` draws, both worked out within one `PlantingBudget`."
  - id: field-squares
    why: "One `PlantingBudget` for the houses and the plants: `ObjectSquares` sets down what comes in ones and twos, `FieldSquares` plants what comes in hundreds, and they take turns within the same milliseconds of a frame."
  - id: spatial-hash-grid
    why: "What blocks the way: a square adds its colliders to the grid and takes them out through `onFree()`, and `findWithin()` answers those near the player, however far the world reaches."
  - id: tile-map
    why: "`ObjectSquares` is a factory for things that are no tiles: a `SquareWindow`, or the visibilitor of a `Map2D` of your own, decides which squares exist, and the function sets down what stands in each."
  - id: tile-map-parts-of-your-own
    why: "`ObjectSquares` is an `IMapTileFactory` with the work done: the objects stay out of the node that travels with the map, and one function takes the place of the six methods."
  - id: scatter
    why: "A `Scatter` answers where rocks, huts or crates stand from a seed, so a square that comes back is set down as it was."
variants:
  - name: The same world on every visit
    description: "`random()` of the square in the place of `Math.random()`; the option `seed` picks the world."
    demo: dead-mile
  - name: From square to square
    description: "`randomOf(col, row)` answers the numbers of the square next door, made or not: wires between poles, a fence, a river that crosses the border."
    demo: dead-mile
  - name: Colliders, triggers and sounds
    description: "`onFree()` takes the way back of whatever is no object in the scene: an entry in an index, a sound that plays, a gang that was spawned."
    demo: dead-mile
  - name: One geometry per square
    description: "A square builds a city block of its own and hands `geometry.dispose()` to `onFree()`."
    demo: dead-mile
  - name: A model that loads late
    description: "`onFree()` on a square that is gone already runs its function at once, so a model that arrives too late is disposed without a check."
  - name: From the camera outwards
    description: "`setFocus()` with the camera's `x` and `z` every frame, under a `CameraBasedVisibility` whose squares reach to the horizon."
handRolled:
  - pattern: '\b(?:loaded|active|visible|spawned)(?:Chunks|Tiles|Cells|Sectors|Blocks|Squares)\.(?:set|add|delete)\s*\('
    says: chunks of the world spawned and despawned around the player by hand
    hit: 'activeChunks.set(key, spawnChunk(cx, cz));'
    miss: 'const chunk = layer.chunks.get(key);'
---

`ObjectSquares` sets down the houses, lamps and colliders of an endless world square by square, and takes
them away again behind you. A function of yours says what stands in a square of the ground; it runs for the
squares around the player, nearest first and within a few milliseconds of a frame, and everything it set
down — objects, and whatever it registered with `onFree()` — is undone when the square falls behind, also
after an error halfway. The square brings its own `random()`, which answers the same numbers each time the
player comes back. A `SquareWindow` says which squares there are: `follow(x, z)` once per frame moves them along with
the player, for the plants of a `FieldSquares` as well.

## Good for

- The wrecks, petrol stations and street lamps along a road without an end, each with the collider that
  stops the car.
- The blocks of a city that stand around the player and nowhere else.
- What nobody sees: triggers, spawn points of enemies, sound sources, the entries of a minimap.
- Power lines, fences and pipelines that run on from square to square.
- A world that is the same on every visit but for what the player changed in it.

## Not for

- Trees, grass or rocks by the hundred of a kind: [Endless fields](../sprites/field-squares.md).
- The ground as tiles of a sheet: [Tile maps](../tile-maps/tile-map.md).
- A level of known size: add its models to the scene once.

## Saves you from

A map of the loaded chunks compared with those around the player every frame, a queue that spreads their
building over frames, a list per chunk of what to remove again, colliders and sounds that stay behind when
their house is gone, and a seeded random per chunk whose seeds do not repeat each other's worlds.
