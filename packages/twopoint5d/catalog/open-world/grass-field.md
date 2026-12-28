---
id: grass-field
title: Grass field — an endless meadow of single blades
topic: open-world
since: unreleased
exports:
  - GrassField
  - GrassFieldOptions
  - GrassGround
  - GrassArea
  - GrassLook
builds: [open-world, website-visual, demo-effects]
demos: [tall-grass, shieldmaiden-ride]
guide:
  - open-world.md#a-meadow-of-single-blades-grassfield
  - open-world.md#a-meadow-in-the-wind
  - open-world.md#on-hills-with-a-lane-behind-the-walker
  - open-world.md#withered-ripe-glowing-grass-for-other-worlds
  - open-world.md#a-roof-garden-and-a-plain-that-glows
  - open-world.md#light-dusk-and-haze
  - open-world.md#the-options-of-a-grass-field
  - open-world.md#what-a-grass-field-refuses
  - open-world.md#what-a-grass-field-costs-and-who-disposes-what
  - open-world.md#what-a-grass-field-does-not-do
combinesWith:
  - id: gusts
    why: "One `Wind` bends every blade of a `GrassField` and runs over it as a wave of light, on over the ground beyond the last blade: the gust is seen crossing the land."
  - id: terrain
    why: "`ground: terrain` stands the blades of a `GrassField` on the hills of a `Terrain`, and its layers tell where a road leaves none and where they are dry."
  - id: ground-tracks
    why: "Handed in as `tracks`, a `GroundTracks` lays the blades down where something trod and parts them around what stands there now, without a feature in a kind."
  - id: ground-shadow-map
    why: "`sunAt` of a `GrassField` reads `shadeAtPoint()`, so the shadow of a tree lies on the blades and on the ground between them as one."
  - id: water
    why: "`sunAt`, `light` and `finish` mean the same for a `GrassField` and a `Water`, so one set of functions lights the shore and the lake; `unmirrored()` keeps the blades out of its mirror."
  - id: sprite-field
    why: "Flowers, reeds and thistles of a `SpriteField` stand between the blades of a `GrassField`, each a thing one can count and move, in the same wind."
  - id: bloom
    why: "A blade of a `GrassField` whose colour is brighter than white glows under `createEmissiveBloom()`, as a sign does, and `turfGlowNode()` carries the glow on over the ground."
variants:
  - name: On hills
    description: "`ground` takes a `Terrain` or an object that answers its height to the code and to the shader."
    demo: tall-grass
  - name: A path, a mown lane, tufts
    description: "`height`, a function from a place to a node, says how high the grass grows, down to none; a texture the page writes into is a mower."
    demo: tall-grass
  - name: Withered, ripe, glowing
    description: "`lean`, `bend`, `bladeWidth`, `ears`, `earLength` and a `color` that runs from root to tip make a dead lawn, wheat, reeds or a plain of light of it; `setLook()` and uniforms in `color` turn one into another while the page runs."
    demo: tall-grass
  - name: A bed or a roof garden
    description: "`area` keeps the grass to a rectangle; nothing is drawn beside it, and `turfNode()` shows the ground of the page there."
  - name: For a slower machine
    description: "`quality` takes blades away and widens the rest, while the page runs."
    demo: tall-grass
handRolled:
  - pattern: '\bnew\s+(?:THREE\.)?InstancedMesh\s*\(\s*(?:this\.)?#?\w*(?:[bB]lade|[gG]rass)\w*'
    says: a meadow as one instanced mesh of blades of your own
    hit: 'const grass = new THREE.InstancedMesh(bladeGeometry, grassMaterial, 200000);'
    miss: 'const crates = new THREE.InstancedMesh(boxGeometry, crateMaterial, 200);'
  - pattern: '\b(?:[bB]lades?|BLADES?|GRASS)_?(?:COUNT|count|Count|PER_\w+)\s*=\s*\d'
    says: the number of blades of a meadow of your own
    hit: 'const BLADE_COUNT = 100000;'
    miss: 'const TREE_COUNT = 400;'
---

`GrassField` grows a meadow of single blades around the camera, that bends in the wind and never ends. The
blades thin out with the distance and widen as they do, without one that pops up, and `turfNode()` gives the
ground their colour, so there is no rim to be found. It draws once `update(camera)` runs in every frame, after the
camera has moved; its lengths count in blade heights, the `area` alone in units of the scene.

## Good for

- A meadow, a prairie, a savannah with the camera down in it: on foot, on a horse, in a car, low over it in
  a flight.
- Front gardens nobody mows any more, dead yellow grass around wrecks, tufts on a dune.
- Wheat, reeds or maize higher than whoever hides in it.
- A plain of glowing blades under a night sky.
- A verge, a park or a roof garden within a town.

## Not for

- Painted tufts, flowers and bushes, or plants one can pick and move: [Sprite fields](../sprites/sprite-field.md).
- A ground seen from far above, a strategy map: a texture on the ground.
- A page made for phones first: what the field costs there is not known — [Sprite fields](../sprites/sprite-field.md)
  are lighter.
- A lawn in a flat 2D scene under an orthographic camera: [Sprite fields](../sprites/sprite-field.md) with
  [Waves](../sprite-features/waves.md).

## Saves you from

An instanced mesh of blades that ends in a ring, patches moved along with the camera and culled by hand, levels of
detail that pop, the vertex shader that bends a blade without stretching it, and a ground shader tuned until it
matches the colour of the grass.
