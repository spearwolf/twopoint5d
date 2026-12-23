---
id: pick-targets
title: Pick targets — what is under this point of the screen
topic: stages
since: 0.27.0
exports: [PickRegistry, PickRegistryOptions, PickTargetOptions, PickTarget, PickHit, PickStage, PickScreenPoint, PickViewSize, PickBounds, ProjectedPickTarget, OnPickTargetsChanged, IPickTargetsChanged]
builds: [adventure-escape-room, strategy-2-5d, menus-and-screens]
demos: [pick-targets]
guide:
  - stages.md#pointing-at-things
  - stages.md#a-room-with-things-to-tap
  - stages.md#sprites-as-targets
  - stages.md#through-a-director
  - stages.md#markers-focus-and-screen-readers
  - stages.md#dragging-in-stage-units
combinesWith:
  - id: sprite-picking
    why: "A target with `sprites` is drawn through the registry's `SpritePicker` in `pickAsync()`, and its hit is merged with hit boxes and walls by the depth of its anchor."
  - id: stage-director
    why: "`pick(director, …)` picks on the top layer that has targets, passing over frozen layers and layers in a transition, and through a masked layer to the one below."
variants:
  - name: A tap beside a small thing
    description: "Without a hit box under the finger, the nearest anchor the camera sees within 44 × 44 CSS px wins; one behind a wall is passed over."
    demo: pick-targets
  - name: Markers over the canvas
    description: "`project()` places a DOM button over every visible target each frame, cached and without allocation while nothing moves."
    demo: pick-targets
  - name: A drag in stage units
    description: "`stagePoint()` turns the pointer into a point on the plane of the dragged thing's anchor, under any camera."
handRolled:
  - pattern: '\.intersectObjects?\s*\('
    says: a raycaster of your own against hit boxes, with a distance check of your own for touch
    hit: 'const hits = raycaster.intersectObjects(enemies);'
    miss: 'const hit = forest.pick(raycaster.ray);'
---

A `PickRegistry` holds the things of your stages a player can point at — a drawer, a key, a dial —
as targets with an id, a label, a place in the keyboard order, `enabled()` and `draggable()`, and
answers what is under a point of the screen: the hit box a ray from the camera meets first, walls in
front of it respected, and otherwise, for a finger, the nearest anchor the camera can see within
44 × 44 CSS pixels.

## Good for

- A point-and-click scene whose hotspots are small or far: a tap beside them still hits.
- Hotspots behind furniture or a wall: neither the ray nor the tolerance picks through it.
- DOM markers, a focus ring and labels for a screen reader over a WebGL scene, placed every frame.
- A keyboard focus cycle over the same targets a pointer picks.
- A dial or a slider dragged on its own plane under a perspective camera.
- A menu over the frozen game that takes the clicks, and nothing of the game behind it.

## Not for

- Which of many sprites, pixel-exact, without a semantic target: [Picking](../sprites/sprite-picking.md).
- Hover effects and a focus manager themselves: the registry answers where and what, the page draws.

## Saves you from

A raycaster against hit boxes, a second pass for touch that measures the distance to every target on
the screen, a raycast per candidate to find out whether a wall hides it, the screen positions of the
targets worked out again every frame for markers, and the walk through a stack of stages to the one
that takes the click.
