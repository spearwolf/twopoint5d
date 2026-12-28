---
id: impostor-field
title: Impostor fields — your own models near the camera, impostors far off
topic: sprites
since: 0.29.0
exports:
  - ImpostorField
  - ImpostorFieldOptions
  - ImpostorFieldHandle
  - ImpostorFieldHit
  - ImpostorFieldPlace
  - ImpostorSpeciesOptions
  - PlantFromOptions
  - ImpostorFieldSpecies
  - ImpostorFieldApiOf
  - UniformReach
  - OnFieldChange
  - IFieldChange
  - ImpostorFieldChange
assets: [gltf-model]
builds: [open-world, strategy-2-5d, website-visual]
demos: [gale-wood, hacker-wood]
guide:
  - sprites.md#fields-of-your-own-models-impostorfield
  - sprites.md#a-forest-of-two-species
  - sprites.md#a-wood-out-of-blender-plantfrom
  - sprites.md#near-and-far-what-the-field-does
  - sprites.md#uniforms-in-three-reaches
  - sprites.md#reading-the-objects-and-their-changes
  - sprites.md#the-object-under-the-pointer-pick
  - sprites.md#the-options-of-an-impostor-field-and-what-is-refused
  - sprites.md#who-owns-what-in-an-impostor-field-and-what-it-costs
  - sprites.md#what-an-impostor-field-does-not-do
combinesWith:
  - id: water
    why: "A forest stands on its head in the lake before it, and `unmirrored()` of the `Water` leaves out a field too large to be drawn twice."
  - id: sprite-field
    why: "The impostors of each species are a `SpriteField` of the field's `chunkSize`: only the squares in view are drawn, and only the squares written to are uploaded."
  - id: feature-meshes
    why: "The near objects of each species are a `FeatureMeshes` of `nearLimit` instances, and every feature the field lists runs on them as it runs on the impostors."
  - id: impostors
    why: "A species is a sheet out of `bakeImpostor()` and the model it was baked from: the field draws the sheet far off and the model near, and hands over between them."
  - id: shadows-and-reflections
    why: "`shadow: true` throws the `ImpostorShadowPass` shadow of every object, the near ones included, so nothing jumps where a model takes over from its impostor."
  - id: scatter
    why: "The field plants what a `Scatter` with groves answers — each species the places of its own groves, old and large in their middle — and tells a free spot for a new tree through `forEachWithin()`, on which the page builds the `isFree` of `findPlace()`."
  - id: ground-shadow-map
    why: "A forest of your own models casts its shadows on the ground and on the grass at its foot through a `GroundShadowMap`, near objects included, so nothing jumps at the hand-over."
  - id: light-patches
    why: "`LightPatches` listed once in `features` darkens the near models and the far impostors by the same patches — an impostor reads its patch at the surface it shows, so the hand-over keeps the patch — and `lightPatchesAt(positionWorld, field.species('oak').uniforms!)` drifts the ground in step with every `setUniform()`."
  - id: glitch
    why: "`Glitch` listed once in `features` breaks up the near models and the far impostors in the same bands, and their shadows go with them."
  - id: field-squares
    why: "A forest without an end: `FieldSquares` plants the squares a `Map2D` hands in around the camera into an `ImpostorField`, each place as its species, and frees those behind, the hand-over between model and impostor going on as always."
  - id: gusts
    why: "`bendByWind(wind, {weight: 'height'})` listed once in `features` bends the near models and the far impostors in the same gusts; each species sets its own `windHeight` and `windBend`."
variants:
  - name: Out of an instanced `.glb`
    description: "`plantFrom()` plants the copies of an `InstancedMesh`, a group of them or linked duplicates, into a species of `species` or one it adds and bakes under the name of the object, its models drawn with the `materials` given where they are lit as its impostors; a tilted copy stays tilted or is stood upright."
    demo: hacker-wood
  - name: The reach out of the screen
    description: "By default an object becomes a model where a texel of its sheet would cover more than `texelZoom` device pixels, worked out from the camera and the renderer."
  - name: A fixed reach
    description: "`reach` sets the near distance as a multiple of the radius, for any camera and without a renderer."
  - name: Shadows on the ground
    description: "`shadow: true` with `shadowLight` towards the light: every object throws the shadow of its impostor."
handRolled:
  - pattern: '\bnew\s+(?:THREE\.)?LOD\b'
    says: a near and a far form of each object swapped by distance
    hit: 'const lod = new THREE.LOD();'
    miss: 'const forest = new ImpostorField({chunkSize: 100, nearLimit: 150});'
---

`FeatureSprites` draws your pictures, `FeatureMeshes` your models; `SpriteField` lays your pictures out
over the ground in chunks, `ImpostorField` your models — near as models, far as impostors, with the same
features. Every object is one handle, whichever form it has: the field picks the objects near the
camera, hands them over between impostor and model, keeps the values of both forms in step and throws
the shadow of every object. `OnFieldChange` reports what was planted, freed, moved or hidden.
`plantFrom()` turns an instanced `.glb` node into a field in one call, `pick()` finds the object under the
pointer, model or impostor.

## Good for

- A forest or an orchard of your own `.glb` trees under a camera that walks through it and flies over it.
- Rocks, ruins and standing stones of a few species of your own models over a wide map.
- A town of a few house models along streets of your own layout, a graveyard, a yard of containers.
- A wood authored in Blender with GPU instances, turned into a field with one call.
- The trees and buildings of a strategy map that the camera zooms in on, close enough to see the model.

## Not for

- One hero model, or a few dozen copies the camera sees up close: [Feature meshes](feature-meshes.md).
- A meadow of pictures — grass, flowers, lanterns as billboards: [Sprite fields](sprite-field.md).
- Objects that move every frame — units, animals, rolling barrels: [Feature meshes](feature-meshes.md)
  or [FeatureSprites](feature-sprites.md) of your own.

## Saves you from

The set of near objects picked again as the camera moves, `visible` toggled on a sprite and its model
at every hand-over, values copied by hand between the two forms, a raycast of your own over thousands
of objects in two forms, and the instance matrices of a `.glb` taken apart into places by hand.
