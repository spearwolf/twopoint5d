---
id: terrain
title: Terrain — an endless ground of hills from a height function
topic: open-world
since: unreleased
exports:
  - Terrain
  - TerrainMesh
  - TerrainOptions
  - TerrainLevelOptions
  - TerrainLayerOptions
  - TerrainMeshOptions
  - TerrainRenderer
builds: [open-world, demo-effects, website-visual]
demos: [terrace-glider, shieldmaiden-ride]
guide:
  - open-world.md#a-ground-with-hills-terrain-and-terrainmesh
  - open-world.md#a-land-to-travel-over
  - open-world.md#out-to-the-horizon-painted-by-place
  - open-world.md#a-painted-height-map-or-a-real-mountain
  - open-world.md#terraces-blocks-and-ledges
  - open-world.md#steps-and-terraces-far-off
  - open-world.md#what-stands-on-it-drives-over-it-and-clicks-on-it
  - open-world.md#the-options-of-a-terrain
  - open-world.md#what-a-terrain-refuses
  - open-world.md#what-a-terrain-costs-and-who-disposes-what
  - open-world.md#what-a-terrain-does-not-do
combinesWith:
  - id: water
    why: "A `Water` takes `heightNode()` of the `Terrain` as its ground, so the shallows, the foam and the depth follow the shore, and `onTile` tells which tiles lie low enough to be flooded."
  - id: object-squares
    why: "Houses, lamps and colliders of `ObjectSquares` stand on the land by the height function the `Terrain` draws, both worked out within one `PlantingBudget`."
  - id: scatter
    why: "One height function for both: a `Scatter` takes it as `heightAt`, so its trees stand on the hills the `Terrain` draws, wherever they are asked for."
  - id: field-squares
    why: "A `Terrain` and the `FieldSquares` of a scene share one `PlantingBudget`: the land and what grows on it are worked out around the same viewer, within the same few milliseconds of a frame."
  - id: ground-shadow-map
    why: "The material of a `TerrainMesh` is the page's own, so the ground reads the shadows of the trees on it from the `GroundShadowMap` as any ground does."
  - id: grass-field
    why: "`ground: terrain` stands the blades of a `GrassField` on the hills of a `Terrain`, and its layers tell where a road leaves none and where they are dry."
variants:
  - name: Out to the horizon
    description: "Several `levels`, fine tiles around the viewer inside coarse ones out to the haze, each run into the next without a crack."
    demo: terrace-glider
  - name: Painted by place
    description: "`layers` keep up to four values by place beside the heights — a road, moisture, snow —, read in the material with `layerNode()`."
    demo: terrace-glider
  - name: A painted height map or a real mountain
    description: "A `heightAt` that samples a picture or a tile of an elevation service."
  - name: Terraces and blocks
    description: "A `heightAt` that rounds the hills to storeys: gardens on a slope, the plinths of a city, a quarry."
    demo: terrace-glider
  - name: Simpler far off
    description: "`heightAt` hears as its third argument how far apart the samples of its level lie, and leaves steps and fine noise out where they would turn into teeth."
  - name: Without a mesh of the library
    description: "`heightNode()` and `normalNode()` in a shader of your own: snow, dust or blades that follow the ground."
handRolled:
  - pattern: '\b(?:terrain|landscape)\w*\s*=\s*new\s+(?:THREE\.)?(?:Plane|Buffer)Geometry\b'
    says: a terrain as one bent plane of your own
    hit: 'const terrainGeometry = new THREE.PlaneGeometry(1000, 1000, 256, 256);'
    miss: 'const wallGeometry = new THREE.PlaneGeometry(4, 3);'
  - pattern: '\bpos(?:itions?)?\.set[YZ]\([^,]+,\s*[\w.]*(?:get[hH]eight|[nN]oise|fbm)\w*\('
    says: the vertices of a ground lifted one by one
    hit: 'pos.setZ(i, getHeight(pos.getX(i), pos.getY(i)));'
    miss: 'pos.setZ(i, 0);'
---

`Terrain` turns a height function into an endless ground of hills and valleys, and tells the shader and your
code the same height at every place. It works the land around a moving viewer out square by square, within a
few milliseconds of every frame; `TerrainMesh` draws it with a material of yours, fine at your feet and
coarse at the horizon, and answers the place a click hits.

## Good for

- An open world to walk, ride, drive or fly over: dunes, moors, a wasteland, a mountain road.
- Cars, feet and cameras that stay on the ground: `height()` and `normal()` answer the triangle that is drawn.
- A real or a painted landscape out of a height map.
- Terraced gardens, the blocks of a city, craters and quarries: any ground with one height for a place.
- Water, grass, dust or tracks of your own that follow the slope in the shader.

## Not for

- A flat board or a ground of tiles: [Tile maps](../tile-maps/tile-map.md).
- Caves, overhangs, bridges and houses: a mesh that stands on the ground.
- A level modelled by hand: the model itself, as a mesh of three.js.
- The plants and houses on it: [Endless fields](../sprites/field-squares.md).

## Saves you from

A bent plane that ends where the world should go on, tiles recycled around the viewer with a skirt against
the cracks between fine and coarse ones, a queue that keeps new land from halting the frame, a height texture
written round and round, and the same height worked out a second time on the CPU so that nobody sinks in.
