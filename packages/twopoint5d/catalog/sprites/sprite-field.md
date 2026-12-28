---
id: sprite-field
title: Sprite fields — standing sprites in chunks of the ground
topic: sprites
since: 0.29.0
exports:
  - SpriteField
  - SpriteFieldOptions
  - SpriteFieldHandle
  - SpriteFieldPlace
builds: [open-world, strategy-2-5d, boomer-shooter, website-visual]
demos: [gale-wood, hacker-wood]
guide:
  - sprites.md#fields-standing-sprites-in-chunks-spritefield
  - sprites.md#a-meadow-of-billboards
  - sprites.md#what-a-field-takes-off-your-hands
  - sprites.md#the-options-and-what-is-refused
  - sprites.md#who-owns-what-and-what-it-costs
combinesWith:
  - id: impostor-field
    why: "An `ImpostorField` draws the impostors of each species through a `SpriteField` and adds the models near the camera, the hand-over between the two forms and their shadow."
  - id: impostors
    why: "A `SpriteField` draws `ImpostorSpriteKind` in chunks of the ground: a forest that is only ever seen from afar, without the models an `ImpostorField` keeps for the near trees."
  - id: feature-sprites
    why: "Every chunk is a `FeatureSprites` of the kind: the options, features and passes of the field reach each one, and `chunks` hands them out."
  - id: sprite-picking
    why: "`field.chunks` goes to a `SpritePicker` as it is; the pick answers the sprite of a chunk, and `forEachWithin()` at its foot finds its handle."
  - id: waves
    why: "A meadow of a `SpriteField` sways by `wave({weight: 'top'})`: one `setUniform('time', t)` reaches every chunk, and the phase taken from the place keeps the squares out of lockstep."
  - id: scatter
    why: "A `Scatter` lays out the places a field plants — tufts dense in a thicket, none in a clearing — and answers a square the same whether it is planted alone or beside its neighbours."
  - id: ground-shadow-map
    why: "A meadow takes the shadow of the ground at the foot of each tuft with `groundShade()` of a `GroundShadowMap`, which a field planted square by square follows with `endless`."
  - id: light-patches
    why: "A meadow lies under drifting light: `LightPatches` listed once in `features` darkens each tuft, and its ground reads `lightPatchesAt(positionWorld, field.uniforms!)`, which follows every `setUniform()`."
  - id: field-squares
    why: "A meadow without an end: `FieldSquares` plants the squares a `Map2D` hands in around the camera into a `SpriteField` from a function of places, and frees those behind, their chunks with them."
  - id: ground-tracks
    why: "A `SpriteField` of a kind with `bendByTracks()` is a meadow that parts around a walker and stays trodden down where they went."
  - id: gusts
    why: "A meadow with `bendByWind()` stands in the gusts of one `Wind`, every chunk alike, with no uniform to write per frame."
  - id: grass-field
    why: "Flowers, reeds and thistles of a `SpriteField` stand between the blades of a `GrassField`, each a thing one can count and move, in the same wind."
variants:
  - name: Planted at once
    description: "`plant()` sees every place before it builds, so each chunk is built at the size of its square."
  - name: Added one by one
    description: "`createInstance()` puts a sprite into the chunk of its square and grows a full chunk; it never answers `undefined`."
  - name: A free spot
    description: "`forEachWithin()` calls back with the sprites within a circle on the ground, reading only the chunks the circle touches."
handRolled:
  - pattern: 'Math\.floor\(\s*\(?\s*[\w.]*(?<![hH])[zZ]\d*(?:\s*[-+][^()]*\))?\s*\/'
    says: patches of the ground keyed by x and z in a map of your own
    hit: 'const row = Math.floor((worldZ + HALF) / PATCH);'
    miss: 'const col = Math.floor(x / tileWidth);'
---

`FeatureSprites` draws your pictures; `SpriteField` lays them out over the ground in chunks. Thousands
of standing sprites of one kind are cut into squares of the ground, one `FeatureSprites` per square,
so only the squares in view are drawn and only the squares written to are uploaded. The field builds,
sizes, grows, bounds and disposes the chunks, and every sprite is a handle that keeps working when its
sprite moves into another square.

## Good for

- A meadow of grass tufts and flowers that sways in the wind under a camera close to the ground.
- A field of rocks, bushes or lanterns over a wide map.
- The standing scenery of a level — signs, crates, plants — planted from a list of places.

## Not for

- Sprites that move every frame — units, bullets, sparks: a [FeatureSprites](feature-sprites.md),
  or [Particles](particles.md).
- A handful of sprites that all fit in the view: one [FeatureSprites](feature-sprites.md) is one
  draw call.
- A meadow of single blades with the camera down in it: a [Grass field](../open-world/grass-field.md).

## Saves you from

A `Map` of patches keyed by `floor(x / size)` and `floor(z / size)`, a `FeatureSprites` per patch
sized to its count, a `Sphere` around the feet of its sprites widened by their reach with
`frustumCulled` turned on, the list of patches to `update()`, and a sprite carried from one patch to
the next with the patch it emptied disposed.
