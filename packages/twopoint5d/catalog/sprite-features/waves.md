---
id: waves
title: Waves — sway and sine scroller
topic: sprite-features
since: 0.24.0
exports: [wave, WaveOptions]
builds: [demo-effects]
demos: [swaying-grass, sine-scroller, gale-wood]
guide:
  - sprites.md#waves-sway-and-scroller
  - sprites.md#a-grid-base
  - sprites.md#flip
  - sprites.md#writing-a-feature
combinesWith:
  - id: grid-base
    why: "Under `wave({weight: 'top'})` every row line of `gridBase({columns: 1, rows: n})` moves by its own weight: the stem bends where the quad would only shear."
  - id: drawing-on-demand
    why: "The wave moves by the uniform `time`: the frame step that writes it answers `'steady'`, and a meadow in the wind is drawn at the steady rate."
  - id: animated-frames
    why: "`time` is shared: one `setUniform()` plays the animation and moves the wave."
  - id: flip
    why: "Under `flipY` the image hangs upside down and the bottom of the quad sways: a vine hanging from a ceiling."
  - id: feature-meshes
    why: "`wave({weight: 'height'})` sways a model of `FeatureMeshes` by the height above its foot, and an impostor beside it by the same, with the same uniforms."
  - id: bitmap-text
    why: "A text written once by `writeText()` into a kind with `wave({weight: 'uniform'})` rides the sine glyph by glyph: the sine scroller."
  - id: sprite-field
    why: "A meadow of a `SpriteField` sways by `wave({weight: 'top'})`: one `setUniform('time', t)` reaches every chunk, and the phase taken from the place keeps the squares out of lockstep."
  - id: light-patches
    why: "One `windDirection` and one `time` turn the sway and the drift: the patches of light drift the way the grass leans."
  - id: wind
    why: "`windAt(strength)` answers `waveAmplitude`, `waveFrequency` and `waveSpeed` of a layer from one number: a breeze at 0, a storm at 1."
  - id: ground-tracks
    why: "`bendByTracks()` runs before `wave()`, so with `wave({weight: 'height'})` trodden grass hardly sways and the grass beside it goes on."
  - id: gusts
    why: "`wave()` sways one kind by an endless sine, `bendByWind()` bends everything in the gusts of one `Wind`; a kind takes one of the two, and `wave({weight: 'uniform'})` runs beside either."
variants:
  - name: Sway
    description: "`wave({weight: 'top'})`: the top moves, the foot stays — grass, reeds, flowers."
    demo: swaying-grass
  - name: Sine scroller
    description: "`wave({weight: 'uniform'})` moves every glyph whole along y."
    demo: sine-scroller
  - name: Height
    description: "`wave({weight: 'height'})`: models and impostors sway by the height above their foot; `axis: 'wind'` moves them along a `windDirection` on the ground."
    demo: gale-wood
  - name: Another axis
    description: "`wave({weight: 'top', axis: 'z'})` moves the vertices along another axis of the mesh."
---

`wave()` moves the placed vertices of a sprite along an axis of the mesh by a sine of the time and of
the sprite's instance position: one mesh stage, two looks. `wave({weight: 'top'})` sways grass,
flags and seaweed, the top moving and the foot standing; `wave({weight: 'uniform'})` moves the whole
sprite, the glyphs of a sine scroller. Amplitude, frequency and speed are uniforms of the mesh, and
the CPU writes nothing per sprite.

## Good for

- A meadow, reeds or a kelp forest of hundreds of plants in one draw call, swaying out of step
  across the field.
- The sine scroller of a demo; a row of coins that bob.
- A wind that swells and fades over the whole field at once: the amplitude, one uniform.
- Plants whose shadows sway with them: a pass draws the mesh stages of the kind.

## Not for

- Gusts that travel over a land and take everything on it along: [Gusts that run over the land](../open-world/gusts.md).
- A phase or an amplitude per sprite, or a second motion beside the first: a kind takes one wave — a
  mesh stage of one's own ([Writing a feature](writing-a-feature.md)).

## Saves you from

A position per sprite written by the CPU every frame, a phase from the position so the field does
not sway in lockstep, a weight that keeps the foot on the ground and bends a grid, and shadows moved
along with their plants.
