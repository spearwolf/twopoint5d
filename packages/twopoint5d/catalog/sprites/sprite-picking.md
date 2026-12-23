---
id: sprite-picking
title: Picking — which sprite is under the pointer
topic: sprites
since: 0.24.0
exports: [SpritePicker, SpritePick, SpritePickOf, PickPointer]
builds: [boomer-shooter, strategy-2-5d, adventure-escape-room, menus-and-screens]
demos: [boomer-shooter-corridor, vector-balls, stage-art-aseprite]
guide:
  - sprites.md#picking-which-sprite-is-under-the-pointer
  - stages.md#the-buttons-of-a-menu
  - stage-art.md#picking-and-more-features
  - sprites.md#performance
combinesWith:
  - id: pick-targets
    why: "A `PickRegistry` built with a picker draws its sprite targets through it in `pickAsync()` and merges the sprite under the pointer with hit boxes, walls and a touch tolerance."
  - id: draw-order
    why: "A `sortBy()` or a `sortByViewDepth()` between the draw and the read back changes nothing about the answer: the pick resolves the slot as it stood at the draw."
  - id: fade-and-flash
    why: "The pick names the sprite under the click, and a `setFlash()` on it shows the hit."
  - id: visibility
    why: "A sprite hidden by `Visible` is never picked: the click lands on what lies behind it."
  - id: stage-art
    why: "`art.mesh` goes to a `SpritePicker` as it is, and `art.layerOf()` of the hit sprite names the layer under the pointer, pixel-exact through the clear parts of a layer."
  - id: impostors
    why: "A pick hits the trunk of a baked tree and not the empty corner beside it, from every side the camera sees it."
  - id: sprite-field
    why: "`field.chunks` goes to a `SpritePicker` as it is; the pick answers the sprite of a chunk, and `forEachWithin()` at its foot finds its handle."
variants:
  - name: A click that hits
    description: A pick on the click, and the enemy the GPU drew under the pointer flashes; a click beside its body hits nothing.
    demo: boomer-shooter-corridor
  - name: Sorted and growing meshes
    description: The pick answers the sprite as the slots stood at the draw, through a sort or a growth before the read back.
    demo: vector-balls
  - name: Hover over a painted scene
    description: "A pick on every pointer move, and `art.layerOf()` of the hit sprite names the layer of stage art to light up."
    demo: stage-art-aseprite
handRolled:
  - pattern: '\.intersectObjects?\s*\('
    says: picking by a raycast of your own
    hit: 'const hits = raycaster.intersectObjects(enemies);'
    miss: 'const hit = forest.pick(raycaster.ray);'
---

`SpritePicker` asks the GPU which sprite lies under the pointer: it draws the listed meshes into the
one pixel there, each sprite through its own shader, and reads back the mesh, the sprite handle and
the slot. A sprite that is turned, billboarded, animated, trimmed or faded is hit where the screen
shows it, and a click into a transparent texel falls through to what lies behind.

## Good for

- Hits on billboards that turn to the camera, in a boomer shooter or a vector-ball scene: pixel for
  pixel what the screen shows.
- Selecting a unit on a 2.5D map, or the object of a point-and-click scene under the pointer.
- Hover every frame, with one frame of latency.

## Not for

- Many queries a frame — collisions, the hit of every bullet: each pick draws the listed meshes;
  a test on the CPU over the candidates [a spatial hash grid](../tile-maps/spatial-hash-grid.md)
  finds.
- A shadow or a reflection as a target: a pick draws the sprites, not their passes.
- Meshes of three.js beside the sprites: three's `Raycaster`.

## Saves you from

A pick pass that writes an id per sprite after every colour stage and the alpha test, a 1 × 1 float
target and its read back, the renderer state put back after it, slots resolved to handles through a
sort or a growth, and pick materials that follow the uniforms, textures and placement of each mesh.
