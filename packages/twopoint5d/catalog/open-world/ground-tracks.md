---
id: ground-tracks
title: Ground tracks — footprints, tyre marks and grass that gives way
topic: open-world
since: unreleased
exports:
  - GroundTracks
  - GroundTracksOptions
  - GroundTracksRenderer
  - GroundPrint
  - GroundPrintKind
  - GroundPrintShape
  - GroundPress
  - GroundPressOptions
  - bendByTracks
builds: [open-world, character-in-a-level, strategy-2-5d, demo-effects]
demos: [ash-drift, shieldmaiden-ride]
guide:
  - open-world.md#tracks-in-the-ground-groundtracks
  - open-world.md#a-walker-who-leaves-prints-and-parts-the-grass
  - open-world.md#tyre-marks-one-line-at-any-speed
  - open-world.md#a-landing-a-horde-and-what-the-ground-is-made-of
  - open-world.md#what-gives-way-bendbytracks
  - open-world.md#the-options-of-ground-tracks
  - open-world.md#what-ground-tracks-refuse
  - open-world.md#what-ground-tracks-cost-and-who-disposes-what
  - open-world.md#what-ground-tracks-do-not-do
combinesWith:
  - id: sprite-field
    why: "A `SpriteField` of a kind with `bendByTracks()` is a meadow that parts around a walker and stays trodden down where they went."
  - id: feature-meshes
    why: "`bendByTracks()` serves a mesh kind as well: bushes, reeds and litter of your own models lean out of the way like the grass around them."
  - id: waves
    why: "`bendByTracks()` runs before `wave()`, so with `wave({weight: 'height'})` trodden grass hardly sways and the grass beside it goes on."
  - id: ground-shadow-map
    why: "Both answer a node at a place of the ground, so one ground material reads the shadows and the prints, and one grass kind takes `groundShade()` and `bendByTracks()`."
  - id: gusts
    why: "Before the gusts come the tracks: grass with `bendByTracks()` and `bendByWind(wind, {weight: 'height'})` lies where something trod and catches little wind there."
  - id: grass-field
    why: "A `GrassField` takes the `GroundTracks` as an option: hundreds of thousands of blades part around a press and lie where something trod."
variants:
  - name: Footprints
    description: "`leave()` with a `yaw` as a foot lands, `mirrored` for the other foot of the pair, the outline a function in TSL or a painted sole."
  - name: Tyre marks and skids
    description: "`length`, the way travelled since the last print, joins the prints of a wheel into one even line at any speed."
    demo: ash-drift
  - name: What stands there now
    description: "`press()` for a leg, a wheel or the wave of a landing: moved every frame, gone once freed."
    demo: ash-drift
handRolled:
  - pattern: '\b(?:[fF]oot[pP]rints?|[hH]oof[pP]rints?|[sS]kid(?:s|[mM]arks?)|[tT][iy]re(?:[mM]arks?|[tT]racks?))\.(?:push|shift|splice|unshift)\('
    says: a list of footprints or skid marks of your own, each a decal pushed on and shifted off
    hit: 'footprints.push(new Mesh(planeGeometry, printMaterial));'
    miss: 'enemies.push(new Mesh(boxGeometry, enemyMaterial));'
---

`GroundTracks` lets footsteps, wheels and landings mark the ground: grass bends away, prints stay and fade. It
draws them from straight above into one map around the viewer, which the ground reads with `at()` and sprites
and models follow through `bendByTracks()`. It is drawn only when something in it changed.

## Good for

- Footprints in snow, ash, mud or wet sand — of one walker or of a horde, thousands for one draw call.
- Tyre marks and skids behind a motorcycle or a car, one unbroken line at any speed.
- Grass, reeds and litter that part around legs and wheels and lie flat where something went.
- The shock ring of a landing, a blast or a rotor that blows everything around outwards.

## Not for

- Marks that stay for good: they belong into the texture of the ground, or are flat sprites on it:
  [Flat sprites and billboards](../sprites/flat-sprites-and-billboards.md).
- Marks on walls and on models: a decal of your own.
- The shadow under a figure: [Ground shadows](../sprites/ground-shadow-map.md).
- Dust and splashes that fly up: [Particles](../sprites/particles.md).

## Saves you from

A pool of decals recycled by hand with a timer per fade, a list of figures as uniforms that every blade of grass
runs through, a render target from above that follows the camera without its texels swimming, and the vertex
shader that lays grass over without stretching it.
