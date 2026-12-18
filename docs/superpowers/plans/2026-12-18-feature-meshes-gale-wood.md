# Feature meshes, phase D — `gale-wood` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The lookbook demo `gale-wood` of §8 — a large painted forest in the wind with strange trees as `FeatureMeshes` near and impostors far, grass, flowers and glowing lanterns as sprites, leaves as particles, small blue folk to find by click — with its assets and their generators.

**Architecture:** Two parts. Part 1 makes the assets under `apps/lookbook/assets-src/gale-wood/`: ComfyUI raw sources (curated, committed), Blender scripts for trees and folk, a stamp brush in code for tiling surfaces, one `generate.mjs` that writes `apps/lookbook/public/assets/gale-wood/`. Part 2 builds the page under `apps/lookbook/src/demos/gale-wood/` on the patterns of `palm-grove` — impostor sprites per species and chunk, a `FeatureMeshes` per species for the near trees, the hand-over of `palm-grove/nearPalms.ts` reused as it is.

**Tech Stack:** TypeScript, three.js WebGPU/TSL, `@spearwolf/twopoint5d`, Astro, Blender 5.3 (`bpy`, headless), Node + sharp, ComfyUI (Z-Image Turbo) only at curation time.

**Spec:** `packages/twopoint5d/docs/proposals/feature-meshes.md` §8 (the demo), §8.5 (who holds the brush, agreed 2026-12-18), §9 (tests), §11 (left out). Read §8 in full before any task.

## Global Constraints

- Name: demo `gale-wood`, page `/lookbook/demos/gale-wood`, assets `apps/lookbook/public/assets/gale-wood/`, sources `apps/lookbook/assets-src/gale-wood/`.
- Mood: cosy and happy; golden-hour light, warm autumn colours — orange, ochre, rose — with shadows in a soft violet; a haze into the depth.
- Technique: acrylic game art; flat lighting in a few soft steps, a warm rim; no outlines from a shader; the private NPR package (`ink-and-cel`) is never used.
- No classic fantasy set dressing: no elves, castles, dragons or runes. The folk copy no existing character: no horned mask, no pumpkin king, no white caps or mushroom houses.
- No texture carries the sun; the light function of the demo makes light and shade, so a tree looks the same as a model and as an impostor.
- ComfyUI never runs in `pnpm lookbook:assets`; its pictures are curated sources under `assets-src/gale-wood/raw/` with `source.json`.
- Every asset has its generator, its output committed, its contract in `apps/lookbook/assets-src/README.md` (section `## gale-wood`) — a demo is built from that file alone.
- Draw calls do not grow with the number of trees, grass tufts or folk (§8.5); the page shows `renderer.info` draws in its panel.
- Runs under WebGPU and WebGL 2; `prefers-reduced-motion`: no flight, no sway, no flying leaves.
- Lookbook demo art: crisp, not pixel art (linear filtering, mipmaps, sRGB).
- Code style: the repo's (Biome, comments in full sentences saying why); no audit numbers in code or commits.
- Commits end with the attribution lines of the session; nothing is pushed.

## Review Focus

1. **A replant while trees are still dissolving in** — the pending dissolve must be cut short and the new planting start from whole-gone, not leave a half-dissolved forest or a leaked `FeatureSprites`. Owner: Task 7.
2. **The camera switched mid-flight** (flight → map → walk) — each mode starts from the pose the camera has now, no jump; pointer lock released on Escape returns to a usable state. Owner: Task 11.
3. **A click on a folk hidden wholly behind a near trunk** — must not be taken; a folk half out from behind it must be. Owner: Task 10.
4. **Storm at the top of the slider for minutes** — particle capacity holds (no warning spam, no growth), sway stays bounded (no tree bent through the ground). Owners: Tasks 6 and 9.
5. **Assets missing or failing to load** (a 404 on `trees.glb`) — the status line says what failed instead of a black canvas. Owner: Task 7.

---

## Part 1 — assets

### Task 1: ComfyUI raw sources (the controller does this, not a subagent: it needs the GPU one at a time and a curating eye)

**Files:**
- Create: `apps/lookbook/assets-src/gale-wood/raw/comfy-t2i.py` — the runner used, Z-Image Turbo text to image over the HTTP API (UNETLoader `z_image_turbo_int8_convrot`, ModelSamplingAuraFlow shift 3, CLIPLoader `qwen_3_4b_fp8_mixed` lumina2, EmptySD3LatentImage, KSampler euler/simple 9 steps cfg 1, VAE `ae.safetensors`).
- Create: `apps/lookbook/assets-src/gale-wood/raw/source.json` — in the layout of `ui-panels/raw/source.json`: pipeline steps (text to image, remove background with `comfy-remove-background`, store as WebP), then one entry per file with prompt, negative, seed, size.
- Create under `raw/`: `stamps-dab.webp`, `stamps-sweep.webp`, `stamps-dry.webp` (sheets of isolated strokes on white, kept opaque); `lantern-1.webp`, `lantern-2.webp`, `flower-1.webp` … `flower-4.webp`, `grass-1.webp` … `grass-3.webp`, `leaves.webp` (a sheet of single leaves and blossoms), all freed by BiRefNet, RGBA; `sky.webp` (a wide painting 2048 × 1024, opaque); `folk-concept.webp` (reference for the Blender model of Task 4, read by no generator).

- [ ] **Step 1:** Render candidates with `comfy-t2i.py` into the scratchpad, several seeds each; look at contact sheets; keep the best per file. Art direction per §8.2 and Global Constraints. Folk: angular, spindly, pointed silhouette, large blank eyes, gothic-cute, deep blue — not round-headed.
- [ ] **Step 2:** Free the motifs with `~/ai/comfyui/setup/scripts/comfy-remove-background`; store everything as WebP (quality 90, alpha quality 100), motifs at most 1024 px on the long side.
- [ ] **Step 3:** Write `source.json` with every file's seed and prompt; commit `raw/` and the runner.

### Task 2: the stamp brush and the painted surfaces

**Files:**
- Create: `apps/lookbook/assets-src/gale-wood/stamps.mjs`
- Create: `apps/lookbook/assets-src/gale-wood/paint.mjs`
- Reuse, unchanged: `Canvas`, `ramp`, `clamp01` from `../palm-grove/paint.mjs`; `Rng`, `valueNoise`, `hex` from `../lib/image.mjs`. `palm-grove`'s outputs must stay byte for byte the same (`pnpm lookbook:assets --only=palm-grove --skip-render` then `git status` clean).

**Interfaces:**
- Produces: `loadStamps(file: string): Promise<Stamp[]>` — each isolated stroke of a raw sheet as `{width, height, tone: Float32Array, alpha: Float32Array}`: alpha from the distance of the pixel to the white paper (smoothstep), tone the luminance of the paint normalized to 0–1 over the stroke; strokes are the connected components of alpha > 0.1 larger than 400 px, sorted by area then position (deterministic).
- Produces: `class StampCanvas extends Canvas` with `dab({stamp, x, y, angle, scale, ramp, toneShift, opacity, seed})` — draws the stamp rotated and scaled at a point, colour from the ramp at `stamp.tone + toneShift`, wrapping like `stroke()`.
- Produces: `paintBark(species): {width, height, data}` (1024 × 512, tiling on both axes), `paintLeaves(): {...}` (the leaf-card atlas, 2048 × 2048, rows per species of §Task 3), `paintGround(): {...}` (1024 × 1024 tiling: earth, moss, fallen leaves), `paintFolkSkin(): {...}` (512 × 512, deep blues, for the folk model).

- [ ] **Step 1:** Implement `loadStamps` and check it on the three sheets: print counts and bounding boxes; at least 6 stamps per sheet.
- [ ] **Step 2:** Implement `StampCanvas#dab`, using `Canvas`'s `data`/`width`/`height`/`wrapX`/`wrapY` (the colour put is written here, `Canvas#put` is private).
- [ ] **Step 3:** Implement the four painters; palettes in the spirit of `palm-grove/paint.mjs` ramps, autumn: bark ochre-umber-violet, leaves orange/ochre/rose per species, fir needles dark teal to violet, ground umber-ochre with rose leaves. The clear pixels of the leaf atlas keep the colour of the leaves (as `fronds` in palm-grove).
- [ ] **Step 4:** Write the four into the scratchpad as PNG and look at them; tile check: put each tiling texture 2 × 2 and look for seams.
- [ ] **Step 5:** Commit.

### Task 3: the trees in Blender

**Files:**
- Create: `apps/lookbook/assets-src/gale-wood/blender_trees.py` (seeded, headless, takes the cache directory after `--`, as `palm-grove/blender_palms.py`)

**Interfaces:**
- Consumes: the textures of Task 2, written into `gale-wood/.render-cache/` by Task 5's `generate.mjs` before Blender runs.
- Produces: `.render-cache/trees.glb` — four top-level nodes, unturned, unscaled, foot at the origin at y = 0, units metres, y up; every primitive with normals, one UV set, a vertex colour that multiplies the texture:

| node | height | what |
| --- | --- | --- |
| `tree_corkscrew` | 8–9 m | a trunk winding 1.5 turns of a helix, a crown of 5–7 flat stacked discs of leaf cards, ochre and orange |
| `tree_lantern` | 5–6 m | a short bulbous trunk, 5–6 long arching branches hanging down, pods along them like closed eyes (spindle bodies with a seam), loose rose leaf cards |
| `tree_knot` | 7–8 m | a trunk that splits and joins again, leaving a hole to look through, a crown of 3–4 offset round puffs, orange-red |
| `fir_spire` | 10–12 m | a fir whose tiers rise in a spiral, the tips curled up, dark teal-violet needles |

Triangles per node 2 000 – 6 000. Materials (`FeatureMeshes` parts): `bark` (opaque, front), `leaves` (`MASK`, cutoff 0.4, double-sided), `pods` (opaque, front; only `tree_lantern`). The normals of a crown point partly outwards from its middle, so it takes the light as one body (as the fronds in `blender_palms.py`). Textures as WebP (`EXT_texture_webp`, required). Same bytes on every run.

- [ ] **Step 1:** Model the four species; export.
- [ ] **Step 2:** Render a turntable contact sheet of each node into the scratchpad (Workbench or Eevee, flat) and look at it: the silhouettes must read as strange, not as a generic oak.
- [ ] **Step 3:** Run twice, compare bytes.
- [ ] **Step 4:** Commit.

### Task 4: the folk in Blender, rendered as frames

**Files:**
- Create: `apps/lookbook/assets-src/gale-wood/blender_folk.py`

**Interfaces:**
- Consumes: `raw/folk-concept.webp` as reference (read by the builder, not by the script); `paintFolkSkin()` of Task 2 in the cache.
- Produces: `.render-cache/folk/<anim>-<nn>.png`, orthographic from the front, 256 × 384 px, transparent film, lit in three soft steps from the front left with a warm rim — the sprites cannot be relit, so their light is baked (the one exception to "no sun in a texture", stated in the README). A figure 0.9 m tall, angular and spindly, long limbs, pointed silhouette, large blank eyes. Animations: `peek` 8 frames (leans out sideways from behind cover and back), `blink` 4 frames, `hide` 1 frame (crouched, only head and eyes). Same pose per frame number on every run.

- [ ] **Step 1:** Model and pose the figure; render the frames.
- [ ] **Step 2:** Contact sheet into the scratchpad; look at it: does it read at 60 px tall?
- [ ] **Step 3:** Commit.

### Task 5: `generate.mjs`, the atlases, the sky, the README section

**Files:**
- Create: `apps/lookbook/assets-src/gale-wood/generate.mjs` (on the pattern of `palm-grove/generate.mjs`: `runBlender`, cache, `--skip-render`, checks)
- Create: `apps/lookbook/assets-src/gale-wood/paint-world.mjs` — `makeSky(): {width:4096, height:2048, data}`: the raw painting laid around the middle band of an equirectangular picture, its seam closed by a cross-fade over 10 % of the width with its mirror, fading up into one zenith colour and down into one nadir colour; `packPlants()` and `packLeaves()`.
- Modify: `apps/lookbook/assets-src/README.md` — section `## gale-wood` after `## palm-grove`, in its layout: what, the tables of files, nodes, materials, textures, frames.

**Outputs** (`public/assets/gale-wood/`):

| file | what |
| --- | --- |
| `trees.glb` | Task 3, at most 2.5 MB |
| `folk.webp` + `folk.json` | the frames of Task 4 trimmed and packed (`lib/pack.mjs`, 4 px apart), TexturePacker hash, frame names `peek-00` … `peek-07`, `blink-00` … `blink-03`, `hide-00` |
| `plants.webp` + `plants.json` | grass `grass-0..2`, flowers `flower-0..3`, lanterns `lantern-0..1`, each trimmed, cleaned alpha edge (straight alpha, no white fringe: the colour under alpha < 1 is that of the nearest opaque pixel), foot at the bottom middle of its frame |
| `leaves.webp` + `leaves.json` | 8–12 single leaves and blossoms for the particles, `leaf-0..n` |
| `ground.webp` | 1024², tiling, about 6 m a tile |
| `sky.webp` | 4096 × 2048, equirectangular, near-lossless (no seam) |

The generator checks: node names, feet at y = 0, triangles per node in [2 000, 6 000], materials and their `alphaMode`, frame names, sizes; all outputs together at most 6 MB.

- [ ] **Step 1:** Write `generate.mjs` and `paint-world.mjs`; run `pnpm lookbook:assets --only=gale-wood`.
- [ ] **Step 2:** Look at every output (contact sheet in the scratchpad).
- [ ] **Step 3:** `pnpm lint && pnpm typecheck` pass (the latter checks the generators as JavaScript).
- [ ] **Step 4:** Write the README section; commit generator and outputs together.

## Part 2 — the page

### Task 6: light, wind and the planting — the pure modules

**Files:**
- Create: `apps/lookbook/src/demos/gale-wood/woodShade.ts` — `woodShade: ImpostorShade` (as `palm-grove/palmShade.ts`: three soft steps by `dot(normal, towardsSun)`, shade a soft violet, sun a golden warm white, plus a warm rim where the normal turns from the camera) and `SHADE_LIGHT`, `SUN_LIGHT`.
- Create: `apps/lookbook/src/demos/gale-wood/wind.ts` + `wind.spec.ts`
- Create: `apps/lookbook/src/demos/gale-wood/plant.ts` + `plant.spec.ts`

**Interfaces:**
- Produces: `windAt(strength: number): Wind` with `Wind = {treeAmplitude, grassAmplitude, frequency, speed, leafRate, leafSpeed}` — strength 0 breeze … 1 storm, clamped; amplitudes and rates rise monotonically; `treeAmplitude` at 1 bends the top of a 12 m fir at most 1.5 m.
- Produces: `plantForest({count, minDistance, seed, clearings}): TreePlace[]` — `TreePlace = {x, z, yaw, scale, species: 0 | 1 | 2 | 3}` in the order of `TREE_NAMES = ['tree_corkscrew', 'tree_lantern', 'tree_knot', 'fir_spire']`, shares 0.3 / 0.2 / 0.25 / 0.25. It calls `scatterPalms()` of `~demos/palm-grove/scatter` for the places and draws the species with its own `SeededRandom` (reuse, no copy of the scatter).
- Produces: `plantUndergrowth({trees, radius, seed}): {grass: Place[], flowers: Place[], lanterns: Place[]}` — grass on a jittered grid, 1.2 m apart, kept 0.8 m from every trunk; flowers in clumps; lanterns in the shade near trunks (within 3 m of a tree).

- [ ] **Step 1: Write the failing specs**

```ts
// wind.spec.ts
it('a calm breeze at 0 and a storm at 1, clamped beyond', () => {
  expect(windAt(-1)).toEqual(windAt(0));
  expect(windAt(2)).toEqual(windAt(1));
  expect(windAt(1).treeAmplitude).toBeGreaterThan(windAt(0).treeAmplitude * 4);
});
it('rises monotonically', () => { /* 11 steps of 0.1, each field ≥ the one before */ });
it('never bends a 12 m fir more than 1.5 m', () => { /* treeAmplitude at 1 with the weight of 'height' at 12 m */ });

// plant.spec.ts
it('plants the same forest for the same seed and a different one for another', …);
it('draws each species near its share', () => { /* 4000 trees, each share within ±0.03 */ });
it('keeps grass off the trunks', () => { /* no grass within 0.8 m of a tree */ });
it('sets the lanterns into the shade near trunks', () => { /* each within 3 m of a tree */ });
```

- [ ] **Step 2:** `pnpm nx test lookbook -- src/demos/gale-wood/` — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests PASS; commit.

### Task 7: the page and the forest — impostors far, models near, planted by dissolving

**Files:**
- Create: `apps/lookbook/src/demos/gale-wood/Forest.ts`
- Create: `apps/lookbook/src/pages/lookbook/demos/gale-wood.astro` (layout `~layouts/VanillaDemo.astro`, `fullscreenCanvas`, `<demo-ui>` with a status line and the panel; script on the pattern of `palm-grove.astro`: `onDemoInit`, `DemoParts`, `deferPreview`, `assetsUrl`)
- Create: `apps/lookbook/src/pages/lookbook/demos/_gale-wood.json` (title, short description, description, url, tags — the tags hold every library export the page constructs; `pnpm test:scripts` checks them)

**Interfaces:**
- Consumes: `trees.glb`, `ground.webp`, `sky.webp`; `plantForest`, `windAt`, `woodShade`; from `~demos/palm-grove/nearPalms`: `NearPalms`, `meshDistance`, `sphereAround` (reused as they are).
- Produces: `class Forest` — `constructor(scene, assets)`, `plant(places, sheets)`, `replant(places)` (dissolves the old forest out over 0.8 s, then the new one in over 1.5 s, staggered by distance from the camera), `update(renderer, camera, reach, time, wind: Wind)`, `get trunks(): readonly {x, z, radius, height}[]` of the near trees (for Task 10), `dispose()`.

The trees: per species a sprite kind of the features of `ImpostorSpriteKind` + `impostorLight({shade: woodShade})` + `wave({weight: 'height', axis: 'wind'})` + `Dissolve` + `Visible`, one `FeatureSprites` per species and chunk of 120 m with a bounding sphere; per species a `defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, wave({weight: 'height', axis: 'wind'}), Dissolve]})` and one `FeatureMeshes` of its parts, lit by `woodShade` as `palm-grove`'s `#lit()` lights the palms. The hand-over as in `Grove#handOver`: at most 120 near trees, the reach from `meshDistance()`. One `windDirection` and the wave uniforms are written from `Wind` into every kind each frame. 4 000 trees, `minDistance` 6, a clearing at the start; sheets baked in the page by `bakeImpostor()` (12 × 12 views, 128 texels), as `palm-grove`. Ground: a plane with `ground.webp` lit by `woodShade` with the normal up; sky: a back-side sphere with `sky.webp`; fog in the haze colour of the sky's horizon.

- [ ] **Step 1:** Build page and `Forest`; status line "planting the wood …", on a failed load the status names the file that failed and stays.
- [ ] **Step 2:** `pnpm lookbook` (once, background), open `/lookbook/demos/gale-wood` with the Playwright MCP under WebGPU, screenshot near and from above; and in Firefox, which runs WebGL 2 (as `palm-grove` was measured, §7) — same picture.
- [ ] **Step 3:** Check Review Focus 1 by hand: replant twice in quick succession; the forest ends whole, `renderer.info.memory` does not grow over ten replants.
- [ ] **Step 4:** `pnpm lint && pnpm typecheck && pnpm test:scripts`; commit.

### Task 8: grass, flowers and glowing lanterns

**Files:**
- Create: `apps/lookbook/src/demos/gale-wood/Undergrowth.ts`
- Modify: `gale-wood.astro` (wire it in)

**Interfaces:**
- Consumes: `plants.webp/json`, `plantUndergrowth()`, `Wind`.
- Produces: `class Undergrowth` — `constructor(scene, assets, places)`, `update(wind: Wind, time)`, `replant(places)`, `dispose()`.

Grass: a kind on `gridBase({columns: 1, rows: 4})`, axis billboards, `wave({weight: 'top', axis: 'wind'})`, chunked like the trees. Flowers: the same plus `Dissolve` (they grow in with the trees). Lanterns: as the flowers plus `Emissive` (warm amber, intensity 2), and `stage.postProcess = createEmissiveBloom({strength: 0.8, radius: 0.4})` so only they bloom (catalog `bloom.md`). Grass lit flat by `woodShade` facing up.

- [ ] **Step 1:** Build; screenshot at the ground in the shade of a tree: lanterns glow, grass sways with the trees under one gust front (same `windDirection`).
- [ ] **Step 2:** Draw calls in the panel unchanged when the grass count doubles (§8.5 measure); note both numbers for Task 12.
- [ ] **Step 3:** Lint, typecheck, `_gale-wood.json` tags; commit.

### Task 9: leaves and blossoms in the wind

**Files:**
- Create: `apps/lookbook/src/demos/gale-wood/Leaves.ts` + `leaves.spec.ts`

**Interfaces:**
- Produces: `leafDef(wind: Wind): ParticleDef` (pure, specced) and `class Leaves` — one `ParticleEmitter` in a box of 40 × 20 × 40 m around the camera, upwind, its rate and speed from `Wind`, `capacity` from `capacityOf(leafDef(windAt(1)))` so the storm never runs out.
- [ ] **Step 1: spec** — `leafDef(windAt(1))` has a higher rate and speed than `leafDef(windAt(0))`; `capacityOf(leafDef(windAt(1)))` ≥ the particles alive at the storm's rate over the longest life.
- [ ] **Step 2:** Implement; with reduced motion no emitter.
- [ ] **Step 3:** Review Focus 4: run the storm for two minutes in the browser; no console warnings; commit.

### Task 10: the blue folk — hiding, peeking, found by a click

**Files:**
- Create: `apps/lookbook/src/demos/gale-wood/Folk.ts` + `folkSchedule.ts` + `folkSchedule.spec.ts`

**Interfaces:**
- Consumes: `folk.webp/json`; `Forest#trunks`.
- Produces: `class FolkSchedule` (pure): 12 folk; each hides at a tree, peeks every 3–8 s, is found → gone for 4–8 s → turns up at another tree away from the camera's view direction; `found` count. `class Folk` draws them: a sprite kind with `AnimatedFrames` (`peek` 1.6 s ping-pong, `blink`, `hide`), `Flash`, `Dissolve`, axis billboards; picked through a `PickRegistry` built with a `SpritePicker`; the trunks of the near trees registered as occluders, invisible proxy cylinders (`CylinderGeometry`, radius of the trunk, its height) that follow `Forest#trunks` after each hand-over.
- A click on a folk: `Flash` for 0.15 s, then `dissolve` 0 → 1 over 0.6 s, count +1.

- [ ] **Step 1: spec** — `FolkSchedule`: a found folk is gone for 4–8 s and turns up at a different tree; the count rises by one per find and never for a folk already gone; seeded and deterministic.
- [ ] **Step 2:** Implement; Review Focus 3 by hand: stand so a trunk hides a folk wholly — click → nothing; step aside so half shows → found.
- [ ] **Step 3:** Commit.

### Task 11: the camera — flight, map, on foot and flying

**Files:**
- Create: `apps/lookbook/src/demos/gale-wood/cameras.ts`
- Modify: `gale-wood.astro` — the panel

**Interfaces:**
- Produces: `class Cameras` with `mode: 'flight' | 'map' | 'walk' | 'fly'`, `update(dt)`, `dispose()`. Flight: a `CameraRig` and `rig.track()` over 6–8 poses through the wood, `rig.lerp()` driven by the clock in a loop of 60 s; any input ends it. Map: `MapControls` of three.js from 60 m up, pan and zoom, picking by pointer. Walk/Fly: `PointerLockControls` of three.js, WASD, Space/Shift up/down in fly, eye height 1.6 m over the ground in walk; a crosshair in the middle picks. Each mode starts from the camera's current pose (Review Focus 2); Escape releases pointer lock and stays in the mode, clickable again.
- Panel (bottom left, as `palm-grove`'s HUD): wind slider (breeze → storm), camera mode buttons, replant, "folk found: n", the line of numbers (trees, near models, draws, triangles from `renderer.info`).

- [ ] **Step 1:** Implement; under reduced motion the page starts in map mode.
- [ ] **Step 2:** Switch modes in every order during the flight; no jump, no stuck lock.
- [ ] **Step 3:** Commit.

### Task 12: measures, preview, docs

**Files:**
- Modify: `packages/twopoint5d/docs/proposals/feature-meshes.md` — §8.5 the measured numbers (trees, grass, draws per frame at 4 000 and 8 000 trees, frame time on the machine `palm-grove` was measured on), status line: phase D implemented; the working-title sentence of §8 removed if the name stays.
- Modify: `_gale-wood.json` — final description in the style of `_palm-grove.json`.
- Create: the preview image via `pnpm lookbook:generate-previews --only=gale-wood`.

- [ ] **Step 1:** Measure draws and triangles at 4 000 / 8 000 trees and 2× grass under WebGPU (Chromium) and WebGL 2 (Firefox); write them into §8.5.
- [ ] **Step 2:** Generate the preview; look at it.
- [ ] **Step 3:** `pnpm run ci` green.
- [ ] **Step 4:** Commit.
