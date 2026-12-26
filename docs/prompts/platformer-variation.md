# Prompt: a new platformer demo

A prompt for a coding agent working in this repository. Every run is meant to produce a different
side-view game that shows the same set of library features. Fill in the first block or leave it
empty, and hand over everything below the line.

---

Build a new, playable side-view platformer as a demo of the lookbook (`apps/lookbook`).

```text
NAME:       <slug of the demo; empty: you choose>
THEME:      <empty: you choose>
ART STYLE:  <empty: you choose>
CORE VERB:  <what the player does besides moving; empty: you choose>
```

This prompt fixes the **building blocks**. World, story, figures, art style, palette, mood and game
idea are yours, and they are where this demo has to differ from every other one.

## 1. Before you write code

1. Read `AGENTS.md`, then "Adding a demo" and "Preview images" in `apps/lookbook/README.md`.
2. Read `packages/twopoint5d/skills/using-twopoint5d/SKILL.md` and, in its `references/recipes.md`,
   "Platformer or top-down game" and "Parallax scroller". For each block below, read the guide
   section it names, under `packages/twopoint5d/docs/`.
3. **Do not open the existing platformer**: not `apps/lookbook/src/demos/platformer/`, not its page,
   not `assets-src/platformer/` or `public/assets/platformer/`, and nothing under `made-by-agents/`.
   Reuse no asset of theirs. The guides hold all you need, and a demo written next to the old one
   turns into the old one.
4. Read the `shortDescription` of every `apps/lookbook/src/pages/lookbook/demos/_*.json`. Your theme
   and your look must not repeat any of them.

## 2. Find the variation

Write down three concepts, one line per axis, then build the one furthest from the existing demos.
Do not ask which one to take; name your choice and the reason in the handover.

| axis | the range |
| --- | --- |
| world | any place, scale or time; no classic fantasy, the odd and the uncanny are welcome |
| player | need not be human, or alive |
| core verb | need not be fighting: catch, repair, feed, photograph, wake, plant, steal, tune … |
| counterparts | what the verb acts on: opponents, animals, machines, plants, weather |
| movement | what makes moving itself fun: weight, bounce, glide, climb, momentum |
| level | flat run, tower, cave, chain of islands, one large machine |
| art | technique, line, light, palette, and how far the animation is exaggerated |
| depth | how many layers beyond three, what lives between them, what passes in front, how far one sees |

Whatever you choose has to give each block of sections 3 and 4 a real job in the game. A block that
only shows up to be ticked off is a reason to change the concept.

## 3. Features the demo has to show

**A. Animations out of Aseprite tags** — `sprites.md`, "Aseprite sheets", "Animated frames"

- The player and at least one kind of counterpart are Aseprite sheets, plain atlas items of a
  `TextureStore` catalog. Their frame tags arrive as `frameBasedAnimations`; register no animation by
  hand.
- Per-frame durations come out of the sheet, with a clearly held key frame in every action. One-shots
  carry Aseprite's *Repeat* of 1 and arrive as `'once'`; there are loops beside them.
- The GPU picks the frame: `AnimatedFrames` with the `animsMap` of `bakeDataTexture()`, started by
  `animOffset = -now`, the clock in the uniform `time`.

**B. State changes timed by `cycleDuration`** — `sprites.md`, "Animated frames"

- `animations.animation(tag).cycleDuration` says when a one-shot is over and the next state begins.
  No duration of an animation is repeated as a constant in the code.
- At least one chain of two one-shots in a row, the last of which holds its final frame.

**C. Feet on the ground by `setAnchorFromPivot()`** — `sprites.md`, "Anchor"

- Each sheet has a slice `pivot` at the point the figure stands on, and trimmed frames of different
  sizes. The figure stays put through all of them, without an offset in the code.

**D. Hit boxes read from the sheet** — `sprites.md`, "Aseprite sheets", "Animated frames"

- `isAsepriteFrameData()` narrows the `data` of a frame out of `animation(tag).frames`.
- The body box comes from a slice of the frame. The reach of the core verb comes from the trim of its
  key frame (`spriteSourceSize`), seen from the pivot. Both are mirrored with the facing.
- The verb works only while its key frame is on screen: ask `animationFrameAt()` for the frame shown.
- Changing the art changes the boxes. No box is written down as numbers.

**E. One kind for all of it** — `sprites.md`, "Defining a kind", "Flip", "Fade and flash"

- `defineSprite()` with at least `Anchor`, `AnimatedFrames`, `Flip`, `Flash` and `Fade` in a single
  kind, each with a job: facing, a reaction, a coming or going.
- Show both ways of writing a static attribute: `touchVO(sprite, 'flip')` on a change for the player,
  `attributeUsage: {dynamic: ['flip']}` for a group that turns all the time.
- `PaletteSwap` is not part of this demo. Variants among the counterparts come from the art.

**F. A projection driven by hand** — `stages.md`, "Fitting the view"

- One small second picture exists inside the world or the HUD: a map, a periscope, a surveillance
  screen, a dream, whatever the theme offers. It is a `Scene` and an `OrthographicCamera` of its own,
  drawn into a `RenderTarget`, whose texture shows in the main scene.
- An `OrthographicProjection` without a stage serves that camera: `updateViewRect(width, height, 1)`
  for the size of the target, then `updateCamera(camera)`; again only when the size changes.
- Put the previous render target back after drawing. This is the only place that draws without a
  stage.

**G. Parallax, plain to see** — `stages.md`, "Orthographic or parallax", "Depth under a parallax projection"

- A platformer lives on its depth: this block is not negotiable, and the demo has to impress with it.
  At least **three layers besides the plane of the game**, each at a `z` of its own and each moving at
  a visibly different pace, under one `ParallaxProjection`. Three is the floor, not the goal.
- Beyond that you are free. Depth need not come in flat strips: scatter single things at any `z`, let
  something large pass close in front of the camera, let creatures or weather live between the
  layers, open a view into the far distance, let a layer carry a part of the story.
- Use both directions. Where the level climbs or falls, the layers part vertically as well. The rig
  may also move closer or back off where the place calls for it (`stages.md`, "Moving the camera").
- The depth comes from `z` and the camera alone, never from a scroll factor. A repeated layer is a
  `Map2D`, single things are sprites of a `FeatureSprites`, and a painted scene may be a `StageArt`
  whose layers have a `depth` (`stage-art.md`, "A painted scene made deep").
- What lies in front never hides the player, a danger or the goal for longer than a moment.

## 4. Library blocks to build the game on

Each of these has a tempting hand-written version. Do not write it.

| the game needs | use | not |
| --- | --- | --- |
| scene, camera, drawing | `Display`, `Stage2D`, `StageRenderer` | a `Scene` and a `renderer.render()` of your own for the main picture |
| a camera that follows | `CameraRig`, `rig.moveTo(target, seconds, {smooth})` | easing the camera position per frame |
| a camera shake | a listener of `OnStageUpdateFrame` that moves `rig.camera` for that frame | a second camera state |
| depth in the backdrop | `ParallaxProjection`, layers at different `z` | a scroll factor per layer |
| a layer that repeats | a `Map2D` with a `RepeatingTilesProvider(pattern, 'horizontal')` | copies of a sprite moved along with the camera |
| the level | a `Map2D` with an `IMap2DTileDataProvider` of your own and a `TileSet` | one sprite per tile, placed in a loop |
| bursts, dust, sparks | `ParticleEmitter` with a `ParticleDef` | a pool of effect sprites with timers |

Notes on fitting them together. The combination was tried out under WebGPU and under WebGL 2:

- **Order of a frame.** In `display.onRenderFrame()`: input, game, the camera target, then
  `rig.step(deltaTime)`. In `OnStageUpdateFrame`, where the rig has just written its camera: shake,
  `map2d.update()` of every map, `sprites.update()`, `emitter.step(deltaTime, rig.camera)`.
- **Look-ahead and level bounds.** Let the rig follow an `Object3D` of its own instead of the player.
  Each frame it is set to the player plus a look-ahead, clamped to the level by half of
  `stage.width` and `stage.height`; centre it where the level is smaller than the view. The rig
  trails it without overshooting, so the view stays inside the level.
- **Side view of a map.** `map2d.rotation.x = Math.PI / 2` turns it to the camera, its rows run down:
  row `-1` stands on `y = 0`, row `0` lies below it. `CameraBasedVisibility(rig.camera)` picks the
  tiles; leave `centerX` and `centerY` at 0.
- **One truth about the level.** Collisions ask the same data provider the map draws from. It answers
  `0`, a hole, beyond the edges. Give `TileSpritesGeometry` room for every tile the widest view shows.
- **Repeated layers.** One `Map2D` per layer, moved in `z`: behind the plane it looks smaller and
  scrolls slower, in front larger and faster. `projection.getScaleFactor(d)` answers how much, `d`
  being the distance to the camera. A layer far back shows a wider piece of the world than the plane
  does: give its geometry the room, and fill its height as well.
- **Pixels.** Only the plane `z = 0` can be pixel-exact, through `pixelSnap: true`; the layers at a
  depth are scaled. Pick a style that takes this well. Hairlines between tiles show up at fractional
  zooms: check for them, and use `pixelSnap` or art that hides the joints.
- **Tile edges.** `TileSpritesMaterial` cuts out and does not blend: paint hard edges, or set
  `transparent` on it.
- **Particles.** A particle is born where `origin` stands in the `step()` after `fire()`. For bursts
  that overlap, set `capacity` to a multiple of `capacityOf(def)`. At least one def plays `frames`.

What the library does not have is yours, kept small: input, movement, collision, behaviour of the
counterparts, autoplay, the brief freeze on an impact. For a seeded random use `SeededRandom` from
`~demos/utils/seededRandom`.

## 5. The game

- Playable at once with the keyboard, by touch on a phone, and by an autoplay that shows every
  feature within its first 20 seconds. It takes over again after a few seconds without input.
- A level clearly wider than the screen, with height differences that matter, a goal, and a way to
  start over. Ending the game by accident is impossible.
- The core verb feels good: anticipation, a held key frame, an answer from the world.
- `prefers-reduced-motion`: no shake, no strong flashing, `share` below 1 on the emitters.
- A few switches that make the features visible: at least anchor at the pivot or the middle, flip on
  or off, the hit boxes and the reach drawn over the figures.
- All texts of the page are in English.

## 6. The art

- Finished art, not placeholders: figures with a readable silhouette, layers that belong together, one
  palette. Nothing is drawn larger than 2 CSS pixels per pixel of the art.
- Use the `asset-creation` skill if you have it. Generators go to `assets-src/<name>/`, output to
  `public/assets/<name>/`, and `assets-src/README.md` documents every file, tag and slice.
- An Aseprite sheet comes out of Aseprite, or out of `asepriteHash()` in `assets-src/lib/formats.mjs`,
  which writes the same json. It carries tags, *Repeat*, durations and slices, and is trimmed. Only
  one slice of a sheet has a pivot.

## 7. Into the lookbook

- Classes in `src/demos/<name>/`, the wiring in `src/pages/lookbook/demos/<name>.astro`, metadata in
  `_<name>.json` with tags for the features shown. Use `onDemoInit`, `DemoParts`, `ignoredKey` and
  `deferPreview`, and free all you build.
- Put the logic that needs no GPU, such as collision, boxes and level data, into modules of its own
  with a Vitest spec.
- Update the number of demos in `apps/lookbook/README.md` and make the preview image.
- Change nothing in the library. If a block does not do what its guide says, or something is missing,
  report it instead of working around it silently.

## 8. Done when

1. Every block A to G and every row of section 4 is in the code. List each with `file:line` and one
   sentence on its job in the game. A block you left out is named, with the reason.
2. None of the "not" column is in the code.
3. You have played it in a browser, under WebGPU and with `forceWebGL`, at a wide window and at the
   size of a phone, with a clean console. Look at screenshots of the start, the core verb at its key
   frame, both ends of the level and the second picture: no floating feet, no gap in the backdrop, no
   view beyond the level. Two more, at different camera positions, show every parallax layer shifted
   by an amount of its own.
4. `pnpm run ci` passes.
5. Nothing is committed. The handover names the concept you chose, the two you dropped, and what you
   could not check.
