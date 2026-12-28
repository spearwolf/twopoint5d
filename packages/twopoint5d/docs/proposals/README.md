# Proposals

A proposal is the design of one feature of the library, written before it is built: what it is
for, the API it adds, how it works in the shader and the buffers, what it leaves out, and the
tests that hold it.

## Proposals and guides

The guides of the library are [`sprites.md`](../sprites.md), [`text.md`](../text.md),
[`map2d.md`](../map2d.md), [`display.md`](../display.md), [`textures.md`](../textures.md),
[`stages.md`](../stages.md), [`stage-art.md`](../stage-art.md) and
[`open-world.md`](../open-world.md) in `packages/twopoint5d/docs/`.
([`architecture.md`](../architecture.md), [`resource-lifecycle.md`](../resource-lifecycle.md) and
the READMEs under `src/*/` are not guides in this sense.)

The two are written for different readers, and neither takes on the other's:

- **A guide is for the users of the library.** It says what a user can do with a module and how:
  the API, its options and defaults, what it refuses, what it costs, a recipe. It is the state of
  the code as it is, without exception — a guide that disagrees with the code is wrong, and it is
  fixed along with the code. It names no internal module, no test, no proposal, no reason a
  maintainer weighed, and no history: it says what is, never what was or what changed.
- **A proposal is for the developers who maintain and extend the library.** It describes the
  idea of a feature and, where it is not built yet, its future: why it is built the way it is,
  how it works inside, which files and tests hold it, what it leaves out. It is the basis of the
  development: a plan for a build is derived from it. It is no tutorial; for how a user uses the
  feature, it points to the guide section instead of repeating it. While a feature is in
  development, the code may move ahead of its proposal; at the end of that development at the
  latest, the proposal is caught up.
- **Where a proposal and a guide disagree about what is built, the guide holds** — the proposal
  lags behind and is caught up.
- **Neither describes code that no longer exists.** git keeps what was; a proposal keeps only the
  list of where the build left its first draft (see below).

The [feature catalog](../../catalog/README.md) is a third kind of text, for **deciders** — a
developer or a coding agent choosing what to use: one entry per feature, what it is for and when to
reach for it. It follows the rules of a guide on internals and history, and it states no API detail
a guide owns; it links to the guide section instead.

## Before you build a feature

Look here for a proposal that covers it. A change that adds or changes what a user of the library
can do gets a proposal before the code; a bug fix or a refactor that changes no behaviour does
not. The library's API and its guides are written from the proposal, so a plan for the build cites
its sections (`gpu-picking.md` §3.2).

## The status line

Every proposal opens with one line `Status: **…**` under its title. It is the only place the status
is kept — nothing else repeats it, so nothing else can drift from it.

| status | meaning |
| --- | --- |
| `idea, not scheduled` | an idea kept so that it is not lost; nothing is built and nothing is planned |
| `design sketch` | a design in progress; nothing is built |
| `proposed` | the design is complete and waits to be agreed on |
| `specified` | agreed on; the build follows it |
| `phase … implemented` | some phases of a proposal that is built in phases are done; the line names which |
| `implemented` | built; the line names the guide sections, fixtures and browser tests that carry it |

## Reading an implemented proposal

The sections of an implemented proposal state what is built: they were caught up at the end of its
development. The list of deviations under the status line names every place the build left the
first draft, each with the section that now states it — the one place a proposal keeps where the
design moved, and why.

A proposal can still lag behind: a later change of the feature may reach the guide first. Where the
guide says something else than an implemented proposal, the guide holds, and the proposal is
caught up.

## Building a proposal

- The guide grows in the same commit as the feature: a new feature gets its section in
  [`docs/sprites.md`](../sprites.md) (or the guide of its module) before the work counts as done,
  and a change to a built feature changes its guide section with it.
- At the end of the development at the latest, the proposal is caught up: its status moves from
  `specified` to `implemented` (or `phase … implemented`), its deviations name every place the
  build left the design, and its status line links the guide sections that now document the
  feature.
- The code blocks of a proposal are excerpts of an API that did not exist yet when it was
  written; they are plain `ts` blocks and are not type-checked (see "Code blocks in Markdown" in
  [`AGENTS.md`](../../../../AGENTS.md)).

## What is still open

[`docs/roadmap.md`](../roadmap.md) lists what is scheduled, in the order it is built, each step a phase of
a proposal, ticked off as it is done; the steps of the open world stand in
[`docs/fahrplan.md`](../../../../docs/fahrplan.md). Beyond it, what is open lives in the proposals themselves:

- a proposal whose status is `idea, not scheduled`, `design sketch`, `proposed` or `specified`;
- the sections of a proposal that collect open questions or what it leaves for later — for
  example "Open questions" in [`pool-groups.md`](pool-groups.md), or "Open after the build" in
  [`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md).

[`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md) is a proposal like the others,
not an index of them and not a roadmap of the project: a review of the Trello board lists `sprites`
and `texture-mapping` against v0.23.0, which split its proposals into the phases A to F, each built
from a proposal of its own. Its §8 lists what the build of those phases left open. None of it is
scheduled, and each item would get a proposal of its own before it is built.

## The proposals

| proposal | what it covers |
| --- | --- |
| [`sprite-features.md`](sprite-features.md) | composable sprite features — kinds, features, bases and passes |
| [`sprite-uniform-bindings.md`](sprite-uniform-bindings.md) | binding sprite uniforms to the scene graph |
| [`flat-placement-orientation.md`](flat-placement-orientation.md) | a plane for flat sprites, a yaw or a quaternion per sprite |
| [`atlas-frame-sampling.md`](atlas-frame-sampling.md) | sampling atlas frames on meshes of one's own |
| [`sprite-and-texture-roadmap.md`](sprite-and-texture-roadmap.md) | review of the board lists `sprites` and `texture-mapping`, phases A to F |
| [`fade-flash-axis-billboards.md`](fade-flash-axis-billboards.md) | `Fade`, `Flash`, axis billboards, the warning of a full pool, free-tex-packer, the glow recipe |
| [`animation-playback-and-aseprite.md`](animation-playback-and-aseprite.md) | playback modes, per-frame durations, Aseprite sheets |
| [`pipeline-stages-and-grid-base.md`](pipeline-stages-and-grid-base.md) | frame stages, uv stages, a grid base, shared uniforms |
| [`flip-anchor-nine-slice.md`](flip-anchor-nine-slice.md) | `Flip`, `Anchor`, `NineSlice` |
| [`wave-and-segment-sprites.md`](wave-and-segment-sprites.md) | `wave()`, segment sprites, `RepeatingTextureColor` |
| [`dynamic-atlas-and-bitmap-text.md`](dynamic-atlas-and-bitmap-text.md) | `DynamicAtlas`, bitmap fonts, `writeText()` |
| [`table-frames-and-palette-swap.md`](table-frames-and-palette-swap.md) | `tableFrame()`, directional frames, `PaletteSwap` |
| [`pool-sorting.md`](pool-sorting.md) | draw order — sorting a vertex object pool |
| [`growing-capacity.md`](growing-capacity.md) | pools that grow instead of running out of slots |
| [`gpu-picking.md`](gpu-picking.md) | GPU picking — which sprite is under the pointer |
| [`pool-groups.md`](pool-groups.md) | instanced pools that move in lockstep |
| [`texture-dx-gaps.md`](texture-dx-gaps.md) | wrap classes, the frames of an animation, `isAsepriteFrameData()`, a second filter of a `DynamicAtlas`, `playback` per tag in a catalog |
| [`pixel-exact-projection-fit.md`](pixel-exact-projection-fit.md) | `pixelSnap` — a projection fit at a whole number of buffer pixels per unit, and a frustum aligned to whole units |
| [`agent-check.md`](agent-check.md) | the `handRolled` patterns of the catalog and the briefing eval's count over them |
| [`shorter-library-paths.md`](shorter-library-paths.md) | when a helper is added because agents rebuild a long path; the pointer helpers of a stage |
| [`tsdoc-see-also.md`](tsdoc-see-also.md) | `@see` hints to catalog entries in the declarations agents read |
| [`sprite-visibility.md`](sprite-visibility.md) | `Visible` — a flag per sprite that collapses its vertices in the last mesh stage |
| [`display-fullscreen.md`](display-fullscreen.md) | `display.fullscreen` — native fullscreen, fullscreen on landscape, a pseudo fullscreen as opt-in fallback |
| [`stage-transitions.md`](stage-transitions.md) | `StageDirector` — a stack of stage layers changed through transitions, and the transition effects in TSL |
| [`stage-masks.md`](stage-masks.md) | `StageMask` — a stage whose picture masks a slot of a `StageDirector`, `matte()` transitions through a living stage, stencil and masks in 3D |
| [`drawing-on-demand.md`](drawing-on-demand.md) | `FramePacer` — a frame is drawn only when the picture changed: the frame-step contract, the steady stride, the director option, the verify mode |
| [`stage-post-process.md`](stage-post-process.md) | `Stage2D#postProcess` — an effect on one stage, drawn with the stage as a layer of a director, under a composing renderer or alone |
| [`camera-rig.md`](camera-rig.md) | `CameraRig` and `CameraProjection` — eased camera moves on a stage, the cameras of glTF assets, tracks for a scroll, framing a box, a flight across a transition |
| [`stage-art-layers.md`](stage-art-layers.md) | `StageArt` — named, pivoted art layers read from a paint file and drawn in one mesh in the plane of the stage, posed in artwork pixels, at a depth of their own that keeps the composition under a parallax projection; `artTrack()` and `animationFrameAt()` as pure functions of time |
| [`particles.md`](particles.md) | `ParticleEmitter` — CPU particles from a plain-data `ParticleDef`, drawn as billboards in one mesh: emission while a condition holds, puffs, bursts on its rising edge, splashes, a `Motion` for drawing on demand, `share` for reduced motion |
| [`emissive-glow.md`](emissive-glow.md) | `Emissive` — a second output `emissive` of a sprite through MRT, from a map or a value per sprite, glowing in reflections; `createEmissiveBloom()` on one stage; an emission ramp over the life of a particle |
| [`octahedral-impostors.md`](octahedral-impostors.md) | `bakeImpostor()` and `ImpostorSpriteKind` — a 3D object as one sprite seen from the whole upper hemisphere, three baked views blended, drawn as a strip of bands cut to its content; `ImpostorShadowPass`, `FrameHull` for ordinary sprites, the lookbook demo `palm-grove` |
| [`feature-meshes.md`](feature-meshes.md) | `FeatureMeshes` and `defineMeshKind()` — models of one's own drawn instanced, one draw call per part, every instance a handle with the sprite features; `wave({weight: 'height'})`, `Dissolve`, the lookbook demo `gale-wood` |
| [`sprite-fields.md`](sprite-fields.md) | `SpriteField` — standing sprites of one kind in chunks of the ground, sized, grown, culled and uploaded by the field; `ImpostorField` on top of it — standing objects drawn as models near the camera and as impostors far off, one handle per object, the hand-over and the impostor shadow the field's; `plantFrom()` out of an instanced `.glb`; `gale-wood` onto the fields, the lookbook demo `hacker-wood` |
| [`natural-scatter.md`](natural-scatter.md) | `Scatter` — places that grow as a forest grows: thickets and clearings out of a noise, groves out of Voronoi cells, spacing and size by place, undergrowth under its trees; the same places for the same ground, seamless across the squares of an endless field |
| [`scenery-effects.md`](scenery-effects.md) | `GroundShadowMap` — the shadows of impostors on the ground and what stands low on it; `LightPatches` — light that drifts over a still scene; `windAt()` — breeze to storm as the uniforms of `wave()`; `Glitch` — an object that breaks up like a broken render, on sprites and models |
| [`pick-targets.md`](pick-targets.md) | `PickRegistry` — pick targets per stage: a ray against hit boxes and occluders, a touch tolerance to the nearest visible anchor, sprite targets through a `SpritePicker`, the top layer of a `StageDirector`, `project()` for markers |
| [`terrain.md`](terrain.md) | `Terrain` and `TerrainMesh` — an endless ground of hills out of a height function: heights in maps written round and round, near and far levels, layers of one's own, the same height for the shader and the page |
| [`water.md`](water.md) | `Water` — a lake over its bed: swell, refraction, absorption by depth, foam on the shore, a mirror of the scene, a net of light for the ground, `height()` for boats |
| [`shadows-on-hills.md`](shadows-on-hills.md) | `GroundShadowMap` on a ground that is not flat — `heightAt` and `shadeAtPoint()` |
| [`object-squares.md`](object-squares.md) | `ObjectSquares` — houses, lamps and colliders of an endless world, square by square; `PlantingBudget#join()` for work of the page's own |
| [`ground-tracks.md`](ground-tracks.md) | `GroundTracks` — prints that fade and what stands on the ground now, in a map from above; `bendByTracks()` — grass that gives way |
| [`wind.md`](wind.md) | `Wind` — gusts that travel over the land, the same for the shader and the page; `bendByWind()` for sprites, impostors and models |
| [`grass-field.md`](grass-field.md) | `GrassField` — a meadow of single blades around the camera, thinned out with the distance, in the wind and out of the way of tracks |

A new proposal is a file of its own here, named after its subject, with a row in this table.
