# Emissive Glow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sprites glow where an emission map or a value per sprite says — through a second MRT output `emissive`, a selective bloom per stage, glowing reflections, and an emission ramp over the life of a particle.

**Architecture:** A sprite kind gets an emission pipeline (`emissionSource` slot + ordered `emission` stages) that `FeatureSpritesMaterial` folds into `mrtNode = mrt({emissive})`. `createEmissiveBloom()` is a `StagePostProcess` that sets the MRT on its scene pass and blooms the `emissive` texture alone. `ParticleKind` takes `Emissive`; the emitter writes a ramp per particle.

**Tech Stack:** TypeScript (NodeNext, `.js` import suffixes), three.js 0.187 WebGPU/TSL, `@spearwolf/signalize`, Vitest, web-test-runner (WebGPU + WebGL 2), Astro lookbook.

**Spec:** `packages/twopoint5d/docs/proposals/emissive-glow.md` (status `specified`). Cite its sections; where this plan and the spec disagree, stop and ask.

## Global Constraints

- Read `AGENTS.md` at the repo root before the first edit; its rules hold for every task.
- `pnpm run ci` passes before every commit; the pre-commit hook checks only lint/format.
- A change a consumer sees reaches the guide, the catalog entry, the skill and `CHANGELOG.md` (`## [Unreleased]`) **in the same commit** (`AGENTS.md`, "A change reaches the agent package in the same commit"; skill `updating-changelog`).
- Public symbols go into the module's `public-api.ts`.
- Private members are `#private`; error messages start with their subject and quote values through `describeValue()`; number checks through the helpers in `src/utils/`.
- Hot paths allocate nothing (`pnpm test:allocations`).
- Every rendering change gets a Vitest spec **and** a browser test that runs under WebGPU and WebGL 2.
- The heading "Glow: emissive sprites with bloom" in `docs/sprites.md` keeps its exact text (anchor recorded in `apps/lookbook/published-urls.txt`).
- Code, comments and docs in English; Conventional Commits; no audit/run IDs anywhere.
- Names fixed by the spec: `Emissive`, `EmissiveApi` (`emissionR/G/B`, `emissionIntensity`, `setEmission`), `EmissiveMap`, attribute `emission`, texture `emissiveMap`, `EmissionOrder` `{Base: 0, Pass: 1000}`, `createEmissiveBloom`, `EmissiveBloomOptions` (`strength` default 1, `radius` default 0, in `[0, 1]`), MRT output name `'emissive'`, `ParticleDef#emission`.

## Review Focus

1. **A kind with `Emissive` on a stage without the emissive bloom** — drawn directly, as a director layer (render target, no MRT), or via `renderTo()` — must draw exactly as without `Emissive` (three answers a material's `mrtNode` alone in a render target without MRT: `NodeMaterial.js`, `// MRT`). Pinned in Task 0 and Task 6.
2. **Draw order and occlusion** — a plain sprite in front of a glowing one hides its glow whether it is drawn before or after it. Pinned in Task 6 (both orders).
3. **Half-covered glow** — a glowing sprite at `fade = 0.5` glows about half as strongly, not fully and not at all. Pinned in Task 6.
4. **`SpritePicker` on a kind with `Emissive`** — picks it as any other sprite; the renderer's MRT state is restored. Pinned in Task 6.
5. **Graph rebuilds** — setting `emissiveMap` after creation switches from color base to map base; swapping it for one of the same kind does not rebuild; reassigning `stage.postProcess` away and back draws the glow again. Pinned in Task 2 (spec) and Task 6 (browser).

---

## File Structure

| file | responsibility |
| --- | --- |
| `packages/twopoint5d/src/sprites/SpriteFeature.ts` | modify: fields `emissionSource`, `emission`; `EmissionOrder`; `SpriteEmissionContext` |
| `packages/twopoint5d/src/sprites/checkFeature.ts` | modify: check the two new fields |
| `packages/twopoint5d/src/sprites/spritePipeline.ts` | modify: slots `emissionSource`, `emission` |
| `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSpritesMaterial.ts` | modify: build `mrtNode` in the color effect |
| `packages/twopoint5d/src/sprites/features/Emissive.ts` | create: `Emissive`, `EmissiveMap` |
| `packages/twopoint5d/src/sprites/passes/Darken.ts`, `ShadowMask.ts` | modify: emission stages |
| `packages/twopoint5d/src/stage/emissiveBloom.ts` | create: `createEmissiveBloom()` |
| `packages/twopoint5d/src/particles/particleDef.ts`, `particleKind.ts`, `ParticleEmitter.ts` | modify: ramp |
| `packages/twopoint5d-testing/test/emissive-mrt-ground.test.js` | create: Task 0 |
| `packages/twopoint5d-testing/test/sprites-emissive.test.js` | create: Task 6 |

---

### Task 0: The test of the ground (decision gate)

Spec §4.2, §7 phase 0. Decides MRT (§4) versus second draw (§5). No library code.

**Files:**
- Create: `packages/twopoint5d-testing/test/emissive-mrt-ground.test.js` (model it on `sprites-glow.test.js`: same fixtures, 64 × 64 target, `TexturedSpriteKind`, white 1 × 1 `colorMap` via `makeColorTexture`)

**Interfaces:**
- Produces: the verdict "MRT holds under both backends" or "fails under <backend>: <what>".

- [ ] **Step 1: Write the test** with a `StagePostProcess` whose `build({pass, onDispose})` calls `pass.setMRT(mrt({output, emissive: <default>}))` and answers `pass.getTextureNode('emissive')`; the glowing sprites' material gets `material.mrtNode = mrt({emissive: vec4(2, 0, 0, 1)})` by hand. Cases:
  - `the emissive output carries the emission of the material that writes it` — center pixel red channel > 0.9 (after reading the post-process output into a half-float target, value ≥ 1.9 if the target holds floats);
  - `a material without mrtNode writes no emission` — a second sprite without `mrtNode` reads `[0, 0, 0]` in `emissive`;
  - `a plain sprite in front hides the emission behind it` — plain sprite at z in front, both draw orders;
  - `a material with mrtNode on a stage without MRT draws its plain color` — same sprite, stage without post-process: center pixel white, equal to the same kind without `mrtNode`.
  The default node for `emissive` is the builder's to choose (spec §4.2): start with `vec4(0, 0, 0, output.a)`.
- [ ] **Step 2: Build and run it under all launchers**

Run: `pnpm build:twopoint5d && pnpm --filter @spearwolf/twopoint5d-testing test -- --files test/emissive-mrt-ground.test.js`
Expected: four cases pass under every launcher (WebGPU and WebGL 2).

- [ ] **Step 3: Decide**
  - All pass → continue with Task 1; keep the test.
  - The last case fails only → the fix is that the material names `output` in its own `mrtNode` too; prove it in this test, record the finding in the spec §4.2, continue.
  - MRT itself fails under a backend → **stop**. Write the fallback section of spec §5 with the finding and bring it to the human before any further task.
- [ ] **Step 4: Commit** (`pnpm run ci` first)

```bash
git add packages/twopoint5d-testing/test/emissive-mrt-ground.test.js
git commit -m "test(sprites): hold MRT through a stage post-process under WebGPU and WebGL 2"
```

---

### Task 1: The emission slots of a sprite kind

Spec §4.1.

**Files:**
- Modify: `packages/twopoint5d/src/sprites/SpriteFeature.ts` (interface `SpriteFeature`, beside `colorSource`/`color`; the order constants at the end)
- Modify: `packages/twopoint5d/src/sprites/checkFeature.ts` (`FUNCTION_SLOTS`, `STAGE_SLOTS`)
- Modify: `packages/twopoint5d/src/sprites/spritePipeline.ts` (`SpritePipeline`, `SingleSlot`, `OrderedSlot`, `buildSpritePipeline`)
- Modify: `packages/twopoint5d/src/sprites/public-api.ts` (export `EmissionOrder`, type `SpriteEmissionContext`)
- Test: `packages/twopoint5d/src/sprites/defineSprite.spec.ts`, `src/sprites/SpriteFeature.spec.ts`

**Interfaces:**
- Produces:
  - `interface SpriteEmissionContext extends SpriteShaderContext { readonly color: Node<'vec4'> }` — the color after the kind's color stages, before `ColorOrder.Pass`.
  - `SpriteFeature.emissionSource?: (frame: SpriteFrameNodes, ctx: SpriteEmissionContext) => Node<'vec3'>`
  - `SpriteFeature.emission?: SpriteStage<'vec3'>` — `transform(emission, ctx: SpriteShaderContext & {color})`; reuse `SpriteStage<'vec3'>` if its `transform` context type allows it, otherwise add `SpriteEmissionStage`.
  - `export const EmissionOrder = Object.freeze({Base: 0, Pass: 1000} as const)`
  - `SpritePipeline.emissionSource: SpriteFeature | undefined`, `SpritePipeline.emission: readonly SpriteFeature[]`

- [ ] **Step 1: Write the failing specs**
  - `defineSprite.spec.ts`: `refuses two features that each bring an emissionSource` — message contains both names and `each contribute a emissionSource stage` (the wording `single()` already produces); `sorts emission stages by order, ties in list order`.
  - `SpriteFeature.spec.ts`: `refuses an emissionSource that is no function`; `refuses an emission stage without a finite order` — messages as the existing slot checks write them.
- [ ] **Step 2: Run, expect FAIL**

Run: `pnpm nx test twopoint5d -- src/sprites/defineSprite.spec.ts src/sprites/SpriteFeature.spec.ts`

- [ ] **Step 3: Implement** — add `'emissionSource'` to `FUNCTION_SLOTS` and `SingleSlot`, `'emission'` to `STAGE_SLOTS` and `OrderedSlot`; TSDoc on both fields in the words of spec §4.1.
- [ ] **Step 4: Run, expect PASS** (same command), then `pnpm typecheck`.
- [ ] **Step 5: Docs** — `docs/sprites.md`, "Writing a feature" and "The pipeline": the two slots and `EmissionOrder`; catalog `plumbing.yaml` claims `EmissionOrder`, `SpriteEmissionContext`; `CHANGELOG.md` Unreleased "Added".
- [ ] **Step 6: Commit** (`pnpm run ci` first) — `feat(sprites): add an emission source slot and emission stages to sprite features`

---

### Task 2: `FeatureSpritesMaterial` writes the emission

Spec §2.2, §4.1.

**Files:**
- Modify: `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSpritesMaterial.ts` (the `#colorEffect`)
- Test: `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSpritesMaterial.spec.ts`

**Interfaces:**
- Consumes: Task 1 slots.
- Produces: `material.mrtNode` — `null` without an active emission source; otherwise `mrt({emissive: vec4(emission × coverage, coverage)})` (plus `output` if Task 0 required it).

- [ ] **Step 1: Write the failing specs** (stub features defined inline in the spec):
  - `leaves mrtNode null for a kind without an emission source`
  - `sets an mrtNode with an emissive output for a kind with one`
  - `hands the emission source the color before the band ColorOrder.Pass` — a pass with a stub `color` stage at `ColorOrder.Pass` that multiplies by 0: the emission source still sees the unmultiplied color (assert by a source that records `ctx.color` and a node identity check, or by evaluating via the graph's structure — whichever the existing material specs do)
  - `runs emission stages after the source, in order`
  - `drops an emission source whose textures are unset, and builds it once they are` (Review Focus 5)
- [ ] **Step 2: Run, expect FAIL** — `pnpm nx test twopoint5d -- src/sprites/FeatureSprites/FeatureSpritesMaterial.spec.ts`
- [ ] **Step 3: Implement** in the color effect: while looping the color stages, keep the color before the first stage with `order >= ColorOrder.Pass` as `kindColor`; after the loop, if `#pipeline.emissionSource` is active, `emission = source(frame, {...ctx, color: kindColor})`, fold the active `emission` stages, and set `this.mrtNode = mrt({emissive: vec4(emission.mul(color.a), color.a)})`; else `this.mrtNode = null`. Same effect, so a rebuild of the color graph rebuilds the emission.
- [ ] **Step 4: Run, expect PASS**; `pnpm typecheck`.
- [ ] **Step 5: Commit** (`pnpm run ci` first) — `feat(sprites): fold the emission of a sprite kind into the mrtNode of its material`

---

### Task 3: `Emissive` and `EmissiveMap`

Spec §3.1, §2.2.

**Files:**
- Create: `packages/twopoint5d/src/sprites/features/Emissive.ts`
- Modify: `packages/twopoint5d/src/sprites/public-api.ts`
- Test: `packages/twopoint5d/src/sprites/features/Emissive.spec.ts`; `src/sprites/hot-path-allocations.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`EmissionOrder`, slots), Task 2.
- Produces: `Emissive: SpriteFeature<EmissiveApi>` (name `'emissive'`), `EmissiveMap: SpriteFeature` (name `'emissiveMap'`), `interface EmissiveApi` exactly as spec §3.1.

- [ ] **Step 1: Write the failing specs**
  - `Emissive declares the attribute emission, vec4, components emissionR/G/B/emissionIntensity, setter setEmission, usage dynamic`
  - `a new sprite starts at (1, 1, 1, 1)`
  - `setEmission(r, g, b, i) writes all four; setEmission([r, g, b]) keeps the intensity`
  - `Emissive brings an emissionSource: color.rgb × emission.rgb × emission.a`
  - `EmissiveMap declares the texture emissiveMap, requires emissive, brings an emission stage at EmissionOrder.Base`
  - `defineSprite refuses EmissiveMap without Emissive` (message from the existing `requires` check)
  - allocation spec: `setEmission() allocates nothing` — model on the `setFlash` case in `src/sprites/hot-path-allocations.spec.ts`
- [ ] **Step 2: Run, expect FAIL** — `pnpm nx test twopoint5d -- src/sprites/features/Emissive.spec.ts` and `pnpm test:allocations`
- [ ] **Step 3: Implement** — `Emissive` modeled on `Flash.ts` (attribute + `setEmission` overloads + `initialize`); `EmissiveMap` modeled on `TextureColor.ts`: `textures: {emissiveMap: {}}`, `requires: ['emissive']`, `emission: {order: EmissionOrder.Base, transform: (_, {sample, frame, uv, attribute}) => sample('emissiveMap', frameUv(frame.texCoords, uv, frame.flipDiagonal)).rgb × emission.rgb × emission.a}` — its TSDoc says it takes the place of the base. Export both and `EmissiveApi`.
- [ ] **Step 4: Run, expect PASS**; `pnpm typecheck`.
- [ ] **Step 5: Docs** — `docs/sprites.md`: the part "Glow: emissive sprites with bloom" (heading unchanged) grows a second half after the recipe: when to use which, a `ts check` block with `Emissive`/`EmissiveMap` (it may reference `createEmissiveBloom` only once Task 5 exists — write the block in Task 5 if so); the table "Built-in features". Catalog: create `catalog/sprite-features/emissive.md` per `catalog/README.md`. Skill rows that show glow. `CHANGELOG.md` Unreleased.
- [ ] **Step 6: Commit** (`pnpm run ci` first) — `feat(sprites): add Emissive and EmissiveMap`

---

### Task 4: Reflections glow, shadows do not

Spec §4.3.

**Files:**
- Modify: `packages/twopoint5d/src/sprites/passes/Darken.ts`, `ShadowMask.ts`
- Test: `packages/twopoint5d/src/sprites/passes/pass-features.spec.ts`

**Interfaces:**
- Consumes: `EmissionOrder.Pass` (Task 1).

- [ ] **Step 1: Write the failing specs**
  - `Darken brings an emission stage at EmissionOrder.Pass that multiplies by reflectionColor.rgb`
  - `ShadowMask brings an emission stage at EmissionOrder.Pass that answers vec3(0)`
  - `a pass with without: ['emissive'] folds no emission source` (via `passFeatures`)
- [ ] **Step 2: Run, expect FAIL** — `pnpm nx test twopoint5d -- src/sprites/passes/pass-features.spec.ts`
- [ ] **Step 3: Implement** — one `emission` field on each feature; TSDoc of each names what it does to the glow.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Docs** — `docs/sprites.md` sections of `ReflectionPass`/`ShadowPass`: one sentence each on the glow; `CHANGELOG.md`.
- [ ] **Step 6: Commit** (`pnpm run ci` first) — `feat(sprites): let reflections glow and keep shadows dark`

---

### Task 5: `createEmissiveBloom()`

Spec §3.2, §4.4.

**Files:**
- Create: `packages/twopoint5d/src/stage/emissiveBloom.ts`
- Modify: `packages/twopoint5d/src/stage/public-api.ts`
- Test: `packages/twopoint5d/src/stage/emissiveBloom.spec.ts`

**Interfaces:**
- Consumes: `StagePostProcess`, `StagePostProcessInput` (`src/stage/StagePostProcess.ts`); the default node of `emissive` settled in Task 0.
- Produces: `createEmissiveBloom(options?: EmissiveBloomOptions): StagePostProcess`.

- [ ] **Step 1: Write the failing specs**
  - `checks strength as a finite number` — `createEmissiveBloom: strength must be a finite number, got "x"` (through `assertFinite()`)
  - `checks radius within [0, 1]` — own message in the same words (`… must be a finite number from 0 to 1, got 2`)
  - `build() sets an MRT with output and emissive on the pass` — a stub `pass` recording `setMRT`
  - `build() registers a release of the bloom through onDispose`
  - `one object builds new nodes for each stage`
- [ ] **Step 2: Run, expect FAIL** — `pnpm nx test twopoint5d -- src/stage/emissiveBloom.spec.ts`
- [ ] **Step 3: Implement** per spec §4.4: `setMRT`, `bloom(pass.getTextureNode('emissive'), strength, radius, 0)`, `onDispose(() => glow.dispose())`, answer `vec4(pass.rgb.add(glow.rgb), pass.a)`.
- [ ] **Step 4: Run, expect PASS**; `pnpm typecheck`.
- [ ] **Step 5: Docs** — `docs/stages.md`: `createEmissiveBloom()` under "An effect on one stage"; the output name `emissive` beside "More than the color: MRT", with a `ts check` block that combines it with another effect. `docs/sprites.md` glow part: the `ts check` block of the full path (kind with `Emissive` + `EmissiveMap`, stage with `createEmissiveBloom`). Catalog `masks-and-post-process/bloom.md` extended, `handRolled` pattern for a selective bloom built by hand with `setMRT`. `CHANGELOG.md`.
- [ ] **Step 6: Commit** (`pnpm run ci` first) — `feat(stage): add createEmissiveBloom, a bloom of the emissive output of one stage`

---

### Task 6: Browser test of the whole path

Spec §8.2, Review Focus 1–5.

**Files:**
- Create: `packages/twopoint5d-testing/test/sprites-emissive.test.js` (fixtures from `helpers/fixtures.js`; JSDoc types; `spawnSprite()`; `readTargetPixels()`; probe 6 px outside a 16 px sprite as in `sprites-glow.test.js`)

- [ ] **Step 1: Write the tests** — one `it` per line, each under WebGPU and WebGL 2:
  - `a sprite with Emissive glows, and is not brighter itself` — probe lit; center equals the same sprite without bloom
  - `a tint above white without Emissive does not glow` — `[4, 3, 1, 1]`, probe black
  - `a pure red emission at intensity 1 glows`
  - `an emissiveMap lit in its left half glows on the left only`
  - `intensity 0, fade 0 and visible 0 do not glow`
  - `a sprite at fade 0.5 glows about half as strong` — probe red within 0.35–0.65 of the fade-1 probe
  - `a plain sprite in front hides the glow, drawn before or after it`
  - `the reflection glows dimmer; the shadow does not glow` (`ReflectionPass`, `ShadowPass`)
  - `a kind with Emissive draws as without it on a stage without the bloom, and as a director layer`
  - `setting the emissiveMap later switches the glow to the map; reassigning postProcess draws the glow again`
  - `a SpritePicker picks a sprite with Emissive`
- [ ] **Step 2: Run** — `pnpm build:twopoint5d && pnpm --filter @spearwolf/twopoint5d-testing test -- --files test/sprites-emissive.test.js`. Expected: all pass under every launcher. A failure is a bug of Tasks 2–5: fix there, with a Vitest spec if logic.
- [ ] **Step 3: Commit** (`pnpm run ci` first) — `test(sprites): hold the emissive glow under WebGPU and WebGL 2`

---

### Task 7: The emission ramp of particles

Spec §3.3, §4.5.

**Files:**
- Modify: `packages/twopoint5d/src/particles/particleDef.ts` (`ParticleDef`, the checked def, its check beside `tintOf()`)
- Modify: `packages/twopoint5d/src/particles/particleKind.ts` (features + `ParticleSpriteApi` + `EmissiveApi`)
- Modify: `packages/twopoint5d/src/particles/ParticleEmitter.ts` (`#attribute('emission')`, the write loop beside `color`/`fade`)
- Test: `particleDef.spec.ts`, `ParticleEmitter.spec.ts`, `hot-path-allocations.particles.spec.ts`, `packages/twopoint5d-testing/test/particles.test.js`

**Interfaces:**
- Consumes: `Emissive` (Task 3).
- Produces: `ParticleDef.emission?: readonly (readonly [t: number, color: string, intensity: number])[]`; checked def field `emission: Float64Array` (5 numbers per stop: `t, r, g, b, intensity`; length 0 without a ramp).

- [ ] **Step 1: Write the failing specs**
  - `particleDef.spec.ts`: refusals, each with its message in the words of `tintOf()`: empty list; `t` outside `[0, 1]`; `t` below the `t` before it; bad color; intensity negative or not finite. `spells the ramp out into t, r, g, b, intensity per stop`.
  - `ParticleEmitter.spec.ts`: `writes the emission of a stop at its t`, `interpolates linearly between stops`, `holds the first before and the last after`, `one stop is constant`, `writes intensity 0 without a ramp`, `a droplet takes the emission of its def`.
  - allocation spec: `a step with an emission ramp allocates nothing` — model on the existing step case.
- [ ] **Step 2: Run, expect FAIL** — `pnpm nx test twopoint5d -- src/particles/` and `pnpm test:allocations`
- [ ] **Step 3: Implement** — `ParticleKind` features gain `Emissive` with `attributeUsage` keeping `emission` dynamic; the loop finds the stop pair by linear search from the start, interpolates, writes four floats.
- [ ] **Step 4: Run, expect PASS**; `pnpm bench` and note the change against the last results (spec §9: measured, not held).
- [ ] **Step 5: Browser** — `particles.test.js`: `an emitter with a ramp glows at its start and not at its end` under `createEmissiveBloom()`. Run with `--files test/particles.test.js`.
- [ ] **Step 6: Docs** — `docs/sprites.md` "Particles": `emission`; `docs/proposals/particles.md` §3.2 gains the field; catalog `sprites/particles.md`; `CHANGELOG.md`.
- [ ] **Step 7: Commit** (`pnpm run ci` first) — `feat(particles): add an emission ramp over the life of a particle`

---

### Task 8: Lookbook demo — the glowing maze

Spec §10. Rules: `AGENTS.md` "Creating assets"; `apps/lookbook/README.md`; `apps/lookbook/assets-src/README.md`; high-quality art, no classic fantasy, `maxPixelZoom` ≤ 2.

**Files:**
- Create: `apps/lookbook/assets-src/emissive-maze/` (generator), its outputs under `apps/lookbook/public/assets/emissive-maze/`, the demo under `apps/lookbook/src/demos/emissive-maze/` — follow the layout of an existing demo such as `particles`

- [ ] **Step 1: Assets** — use the `asset-creation` skill: a figure atlas and its emission atlas laid out frame for frame alike (eyes, stripes, visor lit); maze walls/floor; a spark frame. Document every output in `assets-src/README.md`.
- [ ] **Step 2: Demo** — maze on a mirror floor (`ReflectionPass` on the figures), figures with `Emissive` + `EmissiveMap` pulsing their intensity, walls without glow, a small firework burst with an emission ramp, stage with `createEmissiveBloom()`.
- [ ] **Step 3: Measure** — frame time of the demo with `createEmissiveBloom()` against the same stage with `createBloomOutputNodeBuilder({threshold: 1})`; note the numbers in the commit message body (spec §9 bar).
- [ ] **Step 4: Preview** — `pnpm lookbook:generate-previews --only=emissive-maze`; demo metadata tags per `scripts` checks (`pnpm test:scripts`).
- [ ] **Step 5: Commit** (`pnpm run ci` first) — `feat(lookbook): add the emissive maze demo`

---

### Task 9: Catch the proposal up

**Files:**
- Modify: `packages/twopoint5d/docs/proposals/emissive-glow.md`, `sprite-and-texture-roadmap.md` (§8 row and §4.13), `docs/proposals/README.md` row

- [ ] **Step 1:** status `implemented` with the guide sections, specs and browser tests that carry it; a list of every deviation from the spec, each with its section.
- [ ] **Step 2:** the §8 row of the roadmap points to `emissive-glow.md` as built.
- [ ] **Step 3: Commit** (`pnpm run ci` first) — `docs(proposals): catch emissive-glow up with the build`
- [ ] **Step 4:** ask the human before updating the Trello cards "2D-Sprites mit emissivem Glow" and "StageRenderer".
