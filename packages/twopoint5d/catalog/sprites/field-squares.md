---
id: field-squares
title: Endless fields — planted around the camera, freed behind it
topic: sprites
since: 0.29.0
exports:
  - FieldSquares
  - PlantingBudget
  - BudgetWork
  - FieldSquaresOptions
  - FieldSquaresPlaces
  - FieldSquaresPlace
  - FieldSquaresHandle
  - FieldSquaresReplantOptions
builds: [open-world, strategy-2-5d, boomer-shooter, website-visual]
demos: [gale-wood]
guide:
  - sprites.md#endless-fields-fieldsquares
  - sprites.md#an-endless-forest-around-the-camera
  - sprites.md#the-time-budget-and-the-order-of-the-squares
  - sprites.md#growing-in-and-replanting
  - sprites.md#the-options-of-the-squares-and-what-is-refused
combinesWith:
  - id: terrain
    why: "A `Terrain` and the `FieldSquares` of a scene share one `PlantingBudget`: the land and what grows on it are worked out around the same viewer, within the same few milliseconds of a frame."
  - id: scatter
    why: "`{scatter}` in place of a function of places: each square's `squareJob()` is worked grid row by grid row under the budget and planted once whole, `species` keeping the places of the species named, so a dense forest spreads over frames."
  - id: sprite-field
    why: "A meadow without an end: `FieldSquares` plants the squares a `Map2D` hands in around the camera into a `SpriteField` from a function of places, and frees those behind, their chunks with them."
  - id: impostor-field
    why: "A forest without an end: `FieldSquares` plants the squares a `Map2D` hands in around the camera into an `ImpostorField`, each place as its species, and frees those behind, the hand-over between model and impostor going on as always."
  - id: ground-shadow-map
    why: "A forest planted square by square under a moving camera keeps its shadows: the `GroundShadowMap` mirrors what `FieldSquares` plants and frees, and `endless: true` lets its far map follow the camera."
  - id: tile-map
    why: "`FieldSquares` is the factory of a `Map2DTileRenderer` that makes a field endless: the map's visibilitor decides which squares exist, on a grid of the field's `chunkSize`, and the factory plants and frees them."
  - id: object-squares
    why: "One `PlantingBudget` for the houses and the plants: `ObjectSquares` sets down what comes in ones and twos, `FieldSquares` plants what comes in hundreds, and they take turns within the same milliseconds of a frame."
variants:
  - name: Places from a Scatter, in steps
    description: "`{scatter, species?}` in place of the function of places: the factory works the `squareJob()` of each square row by row within the frame's milliseconds, one job at a time, nearest square first."
  - name: Planted from the camera
    description: "`setFocus(x, z)` with the camera's `x` and `z` every frame, under a `CameraBasedVisibility` whose squares reach to the horizon: the squares at the camera are planted first, and a `replant()` dissolves out from there."
  - name: Grown in
    description: "`growIn` seconds on a kind with `Dissolve`: each new object starts at `dissolve` 1 and runs down to 0, so the squares at the rim dissolve in instead of popping up."
  - name: Replanted
    description: "`replant(places, {seconds, from?, reach?})` swaps the places — a new seed, another scatter —: the old objects dissolve out from a point outwards, each square is planted anew as its last object goes and dissolves in."
---

A field that grows around the camera and frees what lies behind: `FieldSquares` plants the squares a
`SquareWindow` around the camera — or a `Map2D` of your own — hands in into a `SpriteField` or an `ImpostorField`, from a function of yours that answers the
places of a square, and frees the objects of the squares the map takes back. A `PlantingBudget` plants
them within a few milliseconds of every frame, nearest first, shared by every layer handed the same
budget — and by work of your own, a `BudgetWork` that joins it.

## Good for

- A forest or a meadow under a camera that flies or walks without an end, the trees out to the haze and
  the grass close around the camera, each layer in a window of its own.
- A world whose scenery comes back the same wherever the camera returns, from a function of places such
  as a `Scatter`'s squares.
- A page that works something out of its own beside the plants, a path-finding or a mesh, and wants one
  bound on the frame for all of it.
- A world that changes under the camera: a new seed dissolves the old forest out from the camera and the
  new one in, square by square.

## Not for

- Houses, lamps and colliders that come in ones and twos: [Things in an endless
  world](../open-world/object-squares.md), under the same budget.
- A level of known size: plant it once with `plant()` of a [Sprite field](sprite-field.md) or an
  [Impostor field](impostor-field.md).

## Saves you from

A queue of the squares around the camera, sorted nearest first, a deadline of your own against
`performance.now()` that spreads their planting over frames, a list of handles per square to free
the square when it falls behind, a list of the objects dissolving in or out, advanced every frame, and
a flag of your own for when the field stands.
