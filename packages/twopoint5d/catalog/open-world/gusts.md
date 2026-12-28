---
id: gusts
title: Gusts that run over the land — one wind for grass, trees, washing, banners and your own code
topic: open-world
since: unreleased
exports: [Wind, WindSettings, bendByWind, BendByWindOptions]
builds: [open-world, character-in-a-level, strategy-2-5d, website-visual]
demos: [rooftop-duel, shieldmaiden-ride]
guide:
  - open-world.md#gusts-that-run-over-the-land-wind
  - open-world.md#grass-and-washing-in-one-wind
  - open-world.md#a-flag-and-a-cable-a-shader-of-your-own
  - open-world.md#dust-smoke-and-a-cape-the-gust-on-the-page
  - open-world.md#strength-speed-and-size-for-your-scene
  - open-world.md#trees-masts-and-what-stands-near-them
  - open-world.md#what-stays-and-what-gives-way
  - open-world.md#the-options-of-a-wind
  - open-world.md#what-a-wind-refuses
  - open-world.md#what-a-wind-costs-and-who-disposes-what
  - open-world.md#what-a-wind-does-not-do
combinesWith:
  - id: water
    why: "`setWind(wind.x, wind.z, wind.strength)` hands one `Wind` to the lake: the waves run the way the grass on its shore bends, and rise with the same storm."
  - id: waves
    why: "`wave()` sways one kind by an endless sine, `bendByWind()` bends everything in the gusts of one `Wind`; a kind takes one of the two, and `wave({weight: 'uniform'})` runs beside either."
  - id: wind
    why: "`windAt()` turns a strength into the uniforms of `wave()`, for a whole layer at once; the gusts of a `Wind` are here and not yet there. One strength can drive both."
  - id: sprite-field
    why: "Every chunk of a meadow with `bendByWind()` stands in the same gusts, with no uniform to write per frame."
  - id: impostor-field
    why: "`bendByWind(wind, {weight: 'height'})` listed once in `features` bends the near models and the far impostors alike; each species sets its own `windHeight` and `windBend`."
  - id: feature-meshes
    why: "A model of your own bends from its foot by `'height'` or swings from where it hangs by `'hang'`: masts and lamp posts, banners and laundry."
  - id: grid-base
    why: "On `gridBase({columns: 1, rows: n})` a blade curls in the gust, where the quad only shears."
  - id: ground-shadow-map
    why: "The near shadows of a field that bends in the wind bend with it, drawn in the frames in which the wind has moved on."
  - id: light-patches
    why: "One `setUniform('windDirection', wind.x, wind.z)` lets the patches of light drift the way the gusts run."
  - id: drawing-on-demand
    why: "The frame step that calls `wind.update()` answers `'steady'`, and a land in the wind is drawn at the steady rate."
  - id: ground-tracks
    why: "Before the gusts come the tracks: grass with `bendByTracks()` and `bendByWind(wind, {weight: 'height'})` lies where something trod and catches little wind there."
  - id: grass-field
    why: "A meadow of single blades: a `GrassField` takes the `Wind` as an option, bends every blade in its gusts and brightens where one passes."
variants:
  - name: On its foot
    description: "`bendByWind(wind)` for sprites, `{weight: 'height'}` for models and impostors: the foot stays, the top gives way."
    demo: rooftop-duel
  - name: Hanging
    description: "`{weight: 'hang'}`: the instance hangs from its origin and swings by its lower end — banners, laundry, lamps on a cable."
    demo: rooftop-duel
  - name: In a shader of your own
    description: "`gustNode()` brightens the ground under a gust, ripples a flag, swings a cable held at both ends."
    demo: rooftop-duel
  - name: On the page
    description: "`gustAt()` answers the same gust on the CPU: a push on dust, smoke, a cape or a glider, the volume of a howl."
    demo: rooftop-duel
  - name: Travelling along
    description: "`drift` says how far the gusts have come: mist, the shadows of clouds or a scrolling texture move by it and stay under the gust that carries them."
handRolled:
  - pattern: '\bgust\w*\s*(?::\s*\w+\s*)?=[^=>].*(?:\b[a-zA-Z]*[nN]oise\w*|\bfbm|\bsmoothstep|\bsin)\s*\(.*\b(?:x|z|xz|along|pos\w*|world\w*)\b'
    says: a gust out of a sine or a noise of your own
    hit: 'const gust = Math.sin(x * 0.1 - time * 2) * 0.5 + 0.5;'
    miss: 'const gust = wind.gustAt(x, z);'
---

`Wind` sends gusts over your land, and grass, trees, washing, flags and your own code all feel the same one
at the same place. `bendByWind()` is the feature that bends sprites, impostors and models in it;
`gustNode()` and `gustAt()` answer the gust to a shader and to the page.

## Good for

- A field a gust is seen crossing, and everything on it bending as it passes: grass, dead trees, solar
  masts, the ground between them.
- Streets and roofs, a fight on one of them: banners, laundry and signs that swing, a cable between two towers, a
  flag that flutters harder in a gust, a gust that carries a jump. In a side view the wind runs along x.
- What the CPU moves in the same weather: dust over a road, smoke, a cape, a glider, a car shoved on a bridge.
- Mist, rain and clouds that travel with the gusts at their speed.
- A storm that comes up: the strength follows a slider or the story, and nothing jumps.

## Not for

- A single swaying sprite, a bobbing coin or the glyphs of a scroller: [Waves](../sprite-features/waves.md).
- Cloud shadow drifting over a scene: [Patches of light](../sprite-features/light-patches.md).
- Cloth, hair and ropes that hang and swing by themselves: a simulation of your own, pushed by `gustAt()`.

## Saves you from

A noise that scrolls over the ground in the shader and a second copy of it for the CPU, a clock that jumps
when the wind changes its speed, a bend per material that keeps the foot in place and the plant its length,
and a uniform written into every field each frame.
