---
id: water
title: Water — a lake, a sea, a harbour, a wet or a flooded street
topic: open-world
since: unreleased
exports:
  - Water
  - WaterOptions
  - GroundArea
  - WaterLook
  - GroundHeight
builds: [open-world, strategy-2-5d, website-visual, demo-effects]
demos: [drowned-district, shieldmaiden-ride]
guide:
  - open-world.md#water-water
  - open-world.md#a-lake-in-a-landscape
  - open-world.md#a-flooded-street-that-mirrors-its-neon
  - open-world.md#sludge-in-a-ruined-basin
  - open-world.md#a-harbour-and-a-tarn-above-a-sea
  - open-world.md#shadows-sun-and-wind-on-the-water
  - open-world.md#what-stands-before-the-water-and-what-the-mirror-leaves-out
  - open-world.md#water-that-is-out-of-sight
  - open-world.md#the-options-of-the-water
  - open-world.md#what-the-water-refuses
  - open-world.md#what-the-water-costs-and-who-disposes-what
  - open-world.md#what-the-water-does-not-do
combinesWith:
  - id: terrain
    why: "A `Water` takes the `Terrain` as its `ground`, so the shallows, the foam and the depth follow the shore, and `onTile` tells which tiles lie low enough to be flooded."
  - id: gusts
    why: "`setWind(wind.x, wind.z, wind.strength)` hands one `Wind` to the lake: the waves run the way the grass on its shore bends, and rise with the same storm."
  - id: ground-shadow-map
    why: "The shadows of a `GroundShadowMap` lie on the water as well: `sunAt` of the water reads them, and what lies in the shade has no sparks of the sun."
  - id: bloom
    why: "Under `createEmissiveBloom()` a sign brighter than white glows a second time in the water that mirrors it, and so do the sparks of the sun."
  - id: impostor-field
    why: "A forest of an `ImpostorField` stands on its head in the lake before it, and `unmirrored()` leaves out a field too large to be drawn twice."
  - id: shadows-and-reflections
    why: "`Water` mirrors a whole scene in a level surface seen through a perspective camera; the reflection passes mirror the sprites of one kind, in any plane and under any camera."
  - id: grass-field
    why: "`sunAt`, `light` and `finish` mean the same for a `GrassField` and a `Water`, so one set of functions lights the shore and the lake; `unmirrored()` keeps the blades out of its mirror."
variants:
  - name: A lake with a shore
    description: "`ground: terrain`, or an object with a `heightNode(xz)`: the water turns from clear to its deep colour, and foam runs along the line where the ground rises out of it."
  - name: A basin without a shore
    description: "`depth` and an `area` in place of a `ground`: a tank, a pool, a harbour between straight walls."
  - name: Without a mirror
    description: "`mirror: false`: the `sky` colour lies on the water, and the scene is drawn once."
  - name: A water that changes
    description: "`setLook()` and `level` while it lies in the scene: a storm, a spill, a cellar that fills."
    demo: drowned-district
  - name: Something floats, something wades, rain falls
    description: "`height()` answers the wave under a boat, `stir()` sends rings and foam out around a wader and a ring from every drop."
    demo: drowned-district
handRolled:
  - pattern: '\breflector\s*\('
    says: a mirror of your own under the water
    hit: 'const mirror = reflector({resolutionScale: 0.5});'
    miss: 'const mirrored = reflect(view, normal);'
  - pattern: '\bnew\s+(?:THREE\.)?Water2?Mesh\b'
    says: a water out of normal maps, without a depth and a shore
    hit: 'const lake = new WaterMesh(geometry, {waterNormals});'
    miss: 'const lake = new Water({level: 0});'
---

`Water` lays a lake into your scene: clear over its bed, blue in its depth, with foam on the shore and the
world mirrored in it. It asks for a level and the height of the ground, brings its own textures, and by its
colours, its absorption and its waves it becomes a sea, a harbour, a black flooded street or a basin of
sludge.

## Good for

- A lake in the hills, a sea to the horizon, a pond in a garden, several at different levels in one scene.
- A wet street in the rain: puddles that mirror the neon, a ring where each drop falls.
- A street under water at night that stands every neon sign on its head.
- A cellar, a subway or a ruined basin that fills while one plays, with whatever has leaked into it.
- A boat that rides the waves one sees, and a figure that wades and leaves rings.

## Not for

- A river with a slope, or a waterfall: the sheet is level — a mesh along the course with a flow in its shader.
- The view from under water: the surface is drawn from above alone — a fog of the page's own.
- Water in a flat 2D scene under an orthographic camera: [Shadows and reflections](../sprites/shadows-and-reflections.md) mirror the sprites, and [Waves](../sprite-features/waves.md) move them.

## Saves you from

A copy of the picture taken in the middle of the draw, a second camera under the ground with its clip plane, a
`renderOrder` on everything that lies in the water, the shader that bends, tints and foams by the depth, and a
twin of the waves on the CPU for what floats.
