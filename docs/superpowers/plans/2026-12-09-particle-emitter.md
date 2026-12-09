# ParticleEmitter (phase A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `ParticleEmitter`, `ParticleDef` and `capacityOf()` in a new module `src/particles/` of `@spearwolf/twopoint5d`, with Vitest specs, an allocation spec, the guide section, the catalog entry, the skill row and the CHANGELOG.

**Architecture:** A `ParticleEmitter` is a three.js `Group` that owns one `FeatureSprites` of an internal billboard kind. It simulates its particles in struct-of-arrays `Float64Array`s and writes the living ones straight into the attribute arrays of slots `0 … n − 1` of the pool every `step()`, setting `usedCount = n`; no sprite handle exists. `step()` answers a `Motion` for a `FramePacer`.

**Tech Stack:** TypeScript (NodeNext, `.js` suffixes), three.js `three/webgpu`, Vitest, Biome.

**Spec:** `packages/twopoint5d/docs/proposals/particles.md` (status specified). Every section reference `§N` below is to that file.

## Global Constraints

- Read `AGENTS.md` at the repo root before the first edit; its rules hold for every task.
- Private members are ECMAScript `#private`, never TypeScript `private`.
- Messages start with their subject: `new ParticleEmitter(): …`, `ParticleEmitter: …` / `ParticleEmitter "<name>": …`, `capacityOf: …`; values quoted through `describeValue()`, three objects through `describeThreeValue()`, number checks through `assertFinite()`, `assertPositiveFinite()`, `assertFiniteAtLeast()`, `assertWholeNumber()` in `src/utils/`.
- Invalid input throws; a setter that refuses keeps its old value.
- Code, comments, docs in English. Conventional Commits; every commit ends with the two attribution lines of the session.
- Hot paths (`step()`, `hold()`, `fire()`, `share` setter) allocate nothing; fractions travel through `Float64Array`s and buffer arrays, never as arguments of calls V8 may leave un-inlined.
- One Vitest file: `pnpm nx test twopoint5d -- src/particles/<file>.spec.ts`. Full gate before the last commit: `pnpm run ci`.

## Review Focus

1. `step(0)` (a paused display hands `deltaTime` 0): must spawn nothing new from `rate`, age nothing, and answer `'steady'` while particles are alive — covered in Task 3.
2. A very large `deltaSeconds` (a tab back from background, `maxDeltaTime` 0): `rate` must not spawn more than `capacity` and must warn once, not per particle — covered in Task 3.
3. `hold(true)` twice in a row on a `burst` def: fires nothing the second time — covered in Task 3.
4. `share` changed while a puff interval runs: takes effect on the next puff, no reset of the interval — covered in Task 3.
5. An atlas frame with trim margins: the particle's quad keeps the aspect of the untrimmed frame — covered in Task 4.

---

### Task 1: `ParticleDef` — types, checks, normalized copy

**Files:**
- Create: `packages/twopoint5d/src/particles/particleDef.ts`
- Test: `packages/twopoint5d/src/particles/particleDef.spec.ts`

**Interfaces:**
- Produces:
  - `export interface ParticleDef` and `type Range`, `type Vec3` exactly as §3.2.
  - `export interface CheckedParticleDef` — the normalized form every later task reads:
    `{def: Readonly<ParticleDef>` (deep-frozen copy via `deepFreeze()` of `src/utils/`)`; mode: 'rate' | 'puffs' | 'burst'; rate: number; count: number` (puff or burst count)`; everyMin: number; everyMax: number; burstSeconds: number; burstDelay: number; lifeMin: number; lifeMax: number; sizeMin: number; sizeMax: number; grow: number; area: Vec3; velocity: Vec3; spread: Vec3; gravity: Vec3; spin: number; opacity: number; fadeIn: number; fadeOut: number; tint: readonly [r: number, g: number, b: number]` (0…1, sRGB values as written, no colour-space conversion)`; frames: readonly string[]` (`[frame]`, `frames`, or `[]`)`; fps: number` (0 = spread over the life)`; splash: CheckedSplash | undefined}`
  - `export interface CheckedSplash {drop: number; count: number; sizeMin: number; sizeMax: number; lifeMin: number; lifeMax: number; speed: number; frame: string | undefined}`
  - `export function checkParticleDef(def: unknown, subject: string): CheckedParticleDef` — throws as §8 says; does not know the atlas (frame names are checked in Task 3).

- [ ] **Step 1: Write the failing tests** — `describe('checkParticleDef')`:
  - normalizes `{rate: 12, life: 1, size: [0.1, 0.2]}` to `mode 'rate'`, `lifeMin === lifeMax === 1`, `grow 1`, `opacity 1`, `fadeIn 0`, `gravity [0,0,0]`, `tint [1,1,1]`, `frames []`, `fps 0`, `splash undefined`.
  - `gravity: -0.05` becomes `[0, -0.05, 0]`; `tint: '#dfe8ff'` becomes `[0xdf/255, 0xe8/255, 1]`; `'#fff'` becomes `[1,1,1]`.
  - `frame: 'puff'` gives `frames ['puff']`.
  - the copy is frozen and not the object handed in (`checked.def !== def`, mutating `def` afterwards leaves `checked.def` alone).
  - refusals, each `toThrow` with the subject at the start: no emission field; two of `rate`/`puffs`/`burst`; an unknown key (`{rate: 1, life: 1, size: 1, colour: 'x'}` names `colour`); `life: 0`; `size: [0.2, 0.1]` (min above max); `fade: [0.6, 0.5]` (sum > 1); `opacity: 1.5`; `fps: 10` without `frames`; `frame` beside `frames`; `splash` with `gravity` 0 or absent; `tint: 'blue'`; `puffs: {count: 1.5, every: 1}`; `burst: {count: 3, seconds: -1}`; a def that is `null`.

- [ ] **Step 2: Run** `pnpm nx test twopoint5d -- src/particles/particleDef.spec.ts` — expected FAIL (module missing).

- [ ] **Step 3: Implement `checkParticleDef()`** in `particleDef.ts`. Known keys checked against a constant list; ranges through one local `range(value, name, min)` helper that answers `[min, max]`; messages name the field path (`puffs.every`, `splash.life`).

- [ ] **Step 4: Run** the same command — expected PASS. Then `pnpm lint`.

- [ ] **Step 5: Commit** — `feat(particles): check a ParticleDef into its normalized form`

### Task 2: `capacityOf()`

**Files:**
- Create: `packages/twopoint5d/src/particles/capacityOf.ts`
- Test: `packages/twopoint5d/src/particles/capacityOf.spec.ts`

**Interfaces:**
- Consumes: `checkParticleDef()`, `CheckedParticleDef` (Task 1).
- Produces: `export function capacityOf(def: ParticleDef): number` (checks with subject `capacityOf`) and `export function capacityOfChecked(checked: CheckedParticleDef): number` (internal, for the emitter).

- [ ] **Step 1: Write the failing tests** — values from §5.2:
  - `{rate: 12, life: [1.2, 1.8], size: 1}` → `ceil(12 · 1.8) + 1 = 23`.
  - `{puffs: {count: 6, every: [3.5, 4.5]}, life: [1.2, 1.8], size: 1}` → `6 · (floor(1.8 / 3.5) + 1) = 6`.
  - `{burst: {count: 40, seconds: 0.4}, life: 1, size: 1}` → `40`.
  - `{rate: 2, life: 2, size: 1, gravity: -1, splash: {drop: 1, count: 3, size: 0.1, life: 0.5, speed: 1}}` → `ceil(2·2)+1 + 3 · (ceil(2·2.5)+1) = 5 + 18 = 23`.
  - `capacityOf({})` throws with subject `capacityOf`.

- [ ] **Step 2: Run** `pnpm nx test twopoint5d -- src/particles/capacityOf.spec.ts` — FAIL.
- [ ] **Step 3: Implement** both functions; `births(L)` as a local function of the checked def.
- [ ] **Step 4: Run** — PASS; `pnpm lint`.
- [ ] **Step 5: Commit** — `feat(particles): add capacityOf(), the bound of the particles a def has alive`

### Task 3: `ParticleEmitter` — mesh, emission, simulation, writing, Motion

**Files:**
- Create: `packages/twopoint5d/src/particles/particleKind.ts`, `packages/twopoint5d/src/particles/ParticleEmitter.ts`
- Test: `packages/twopoint5d/src/particles/ParticleEmitter.spec.ts`

**Interfaces:**
- Consumes: Tasks 1–2; `FeatureSprites`, `defineSprite`, `QuadBase`, the features `InstancePosition`, `BillboardPlacement`, `QuadSize`, `Rotation`, `AtlasFrame`, `TextureColor`, `Tint`, `Fade`; `prepareSpriteFrame()` (`src/sprites/features/AtlasFrame.ts`); `TextureAtlas` (`src/texture/TextureAtlas.ts`); `Motion` (`src/display/FramePacer.ts`).
- Produces:
  - `particleKind.ts`: `export type ParticleSpriteApi` (intersection of the eight feature apis) and `export const ParticleKind: SpriteKind<ParticleSpriteApi>`, built once at module load.
  - `ParticleEmitter.ts`: `export class ParticleEmitter extends Group` and `export interface ParticleEmitterOptions`, the API of §3.1 exactly (`def`, `mesh`, `capacity`, `count`, `busy`, `isDisposed`, `origin`, `share`, `hold()`, `fire()`, `step()`, `clear()`, `dispose()`).
  - Internal and read by Task 4's tests only through the public surface and `mesh` buffers: slot `i` of the pool holds the `i`-th written particle.

- [ ] **Step 1: Write the failing tests**, with a seeded `random` (a small LCG in the spec file) and `new Texture()`:
  - construction: `mesh` is the only child, `mesh.frustumCulled === false`, `capacity === capacityOf(def)`, `count === 0`, `busy === false`; `options.capacity: 5` wins.
  - `rate`: `def {rate: 2.5, life: 10, size: 1}`, `hold(true)`, then steps of 0.1 s → `count` 1 after 4 steps, 5 after 20 steps; the same with steps of 0.25 s after 8 steps.
  - first `hold(true)` on a `burst` def fires nothing; `hold(false)`, `hold(true)` fires `count`; a second `hold(true)` nothing; `fire()` while not held fires; `burst.seconds: 1` spreads 10 particles so that after 0.5 s 5 are born; `burst.delay: 0.2` births none in the first 0.2 s.
  - `puffs: {count: 3, every: 1}`: a puff on `hold(true)`, the next after 1 s, none after `hold(false)`.
  - the life: a particle with `life: 1` is gone after steps summing above 1 s; `step()` answers `'steady'` while alive, `true` in the step the last one went, then `false`; `clear()` makes the next step answer `true`.
  - `step(0)` with particles alive answers `'steady'` and changes no position (Review Focus 1).
  - `step(100)` on `{rate: 50, life: 1, size: 1}` held: `count <= capacity`, `console.warn` called once over two such steps (Review Focus 2).
  - `share`: `0.5` on `rate 10` gives half the births over 2 s (±1); `share 0.1` on `puffs count 3` still births 1; `share = 0` and `1.5` throw and keep the old value; a `share` change during a puff interval does not move the next puff time (Review Focus 4).
  - motion: `{rate: 1, life: 10, size: 1, velocity: [1, 0, 0], gravity: -2}` after 1 s born at 0: the slot-0 `instancePosition` in the mesh buffer reads x ≈ 1 − (age of birth step) within 1e-6 tolerance computed from the steps taken, y ≈ −1 · t²; verify through `mesh.geometry` attribute array read at slot 0 (`instancePosition` layout from `mesh.spritePool.buffer.bufferAttributes`).
  - size with `grow 3` at half the life is `2 · size`; alpha with `fade [0.5, 0.5]`, `opacity 0.8` at a quarter life is `0.4`.
  - `usedCount` of `mesh.spritePool` equals `count` after each step.
  - refusals of the options (§8): `texture` missing, `capacity: 0`, `random: 3`, unknown option key, `hold('yes')`, `step(-1)`, `step(NaN)`, `step(0.1, {})`.
  - dispose: leaves its parent, `step()` answers `false`, `count 0`, `busy false`, second `dispose()` no-op, `share = 0` still throws.

- [ ] **Step 2: Run** `pnpm nx test twopoint5d -- src/particles/ParticleEmitter.spec.ts` — FAIL.

- [ ] **Step 3: Implement `particleKind.ts` and `ParticleEmitter`.** Decisions the tests leave open:
  - Per-particle state in `Float64Array`s of length `capacity` (×3 for vectors): `pos`, `vel`, `born` (birth point, for the splash fall), `age`, `life`, `size`, `angle`, `spin`, `isDroplet` (`Uint8Array`). A death copies the last living particle into the dead slot.
  - Emission state: `#hold: -1 | 0 | 1` (unknown, off, on); `#rateCarry`; `#nextPuff` (seconds until the next puff); burst as `#burstLeft`, `#burstTime`, `#burstDelay` — a new burst replaces a pending one's remainder.
  - Births within one step happen at the start of the step and then age by the remainder of the step for `rate` and spread bursts (born at their exact time inside the step), so the result does not depend on the step size.
  - Writing: resolve each attribute's `{array, stride, offset}` once at construction from `mesh.spritePool.buffer.bufferAttributes` / `.buffers` as `scalarAttributeOf()` in `src/stage-art/StageArt.ts:113` does (re-read the `array` at each step, the record stays); after writing set `pool.usedCount = n`, `pool.buffer.touch(0, n - 1)` when `n > 0`, then `mesh.update()`.
  - Quad size: height `size(t)`, width `height · aspect`, aspect from the frame's untrimmed pixel size (`frame.coords` original width/height) or the texture image; frames prepared once with `prepareSpriteFrame()`; without an atlas `texCoords [0,0,1,1]`, trim `[0,0,0,0]`.
  - Capacity overflow: drop the birth, `console.warn` once per emitter naming the capacity and the option `capacity`.

- [ ] **Step 4: Run** — PASS; `pnpm lint`; `pnpm nx run twopoint5d:typecheck` (or `pnpm typecheck`).

- [ ] **Step 5: Commit** — `feat(particles): add ParticleEmitter, CPU particles written straight into one FeatureSprites`

### Task 4: splash, origin, frames, draw order, determinism

**Files:**
- Modify: `packages/twopoint5d/src/particles/ParticleEmitter.ts`
- Test: `packages/twopoint5d/src/particles/ParticleEmitter.spec.ts` (new `describe` blocks)

**Interfaces:**
- Consumes: Task 3's class.
- Produces: nothing new on the surface.

- [ ] **Step 1: Write the failing tests:**
  - splash: `{burst: {count: 1}, life: 10, size: 0.1, gravity: -1, splash: {drop: 0.5, count: 3, size: 0.05, life: 1, speed: 1}}`, `fire()`, step until the particle has fallen 0.5: `count === 3`; each droplet's y velocity (read via its position over the next step with gravity removed) is ≥ 0; droplets never splash (step on until `count === 0`, it never exceeds 3).
  - origin: an `Object3D` at world `(5, 0, 0)` and the emitter at world `(1, 0, 0)`: a particle is born at local x 4; moving the origin to `(9, 0, 0)` after the birth leaves that particle at 4; `emitter.origin = 3` throws and keeps the old origin.
  - frames: an atlas with frames `a` (16×16) and `b` (16×32, trimmed in the atlas): `frames: ['a', 'b'], fps: 1` shows `a`'s tex coords in the first second, `b`'s in the second; without `fps` and `life: 2`, `b` from age 1; `frame: 'b'` → quad width/height ratio 0.5 (Review Focus 5); `frame: 'nope'` throws listing names; `frame` without `atlas` throws.
  - draw order: three particles at z −1, −5, −3 (via `area`/seeded random or `velocity`), a camera at z 10 looking down −z: slots hold them in z order −5, −3, −1; without a camera, birth order.
  - determinism: two emitters with the same def and two `random`s of one seed, the same steps: equal `instancePosition`, `quadSize`, `rotation`, `fade` arrays.

- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Splash landing test: displacement from `born` projected onto the unit vector of gravity ≥ `drop`. Droplet direction: draw a random unit vector, flip it when its dot with gravity is positive. View depth: `-(viewMatrix · worldMatrix · p).z` with matrices refreshed once per step (`camera.updateMatrixWorld()`, `this.updateMatrixWorld()`), an index `Uint32Array` sorted by insertion sort on a `Float64Array` of keys, descending depth first (farthest first).
- [ ] **Step 4: Run** — PASS; `pnpm lint`.
- [ ] **Step 5: Commit** — `feat(particles): splash, origin, atlas frames and a back-to-front order for ParticleEmitter`

### Task 5: allocation spec

**Files:**
- Create: `packages/twopoint5d/src/particles/hot-path-allocations.particles.spec.ts`

**Interfaces:**
- Consumes: `measureSettledBytes()` from `src/testing/`; follow `src/stage-art/hot-path-allocations.stage-art.spec.ts` for structure and limits.

- [ ] **Step 1: Write the spec** — one round each for: `rate` held, `puffs`, `burst` with `fire()` per round, a splash def, each with and without a camera; `hold()` toggling; `share` set to the same and to another value. Each round calls `step(1/60)` with a constant `deltaSeconds` (a constant, per AGENTS.md "Two test surfaces"). Limit: below 1 B per call, as the sibling specs.
- [ ] **Step 2: Run** `pnpm test:allocations` — PASS (fix the emitter where it allocates; the usual culprits are closures in `step()`, a `Vector3` per particle, array destructuring).
- [ ] **Step 3: Commit** — `test(particles): hold the hot path of ParticleEmitter free of allocations`

### Task 6: publish, docs, catalog, skill, changelog

**Files:**
- Create: `packages/twopoint5d/src/particles/public-api.ts`, `packages/twopoint5d/catalog/sprites/particles.md`
- Modify: `packages/twopoint5d/src/index.ts`, `packages/twopoint5d/docs/sprites.md` (new section "Particles" after "Picking: which sprite is under the pointer"), `packages/twopoint5d/docs/display.md` ("Drawing on demand"), `packages/twopoint5d/skills/using-twopoint5d/SKILL.md` (a row in the "you are about to write …" table), `packages/twopoint5d/CHANGELOG.md` (`## [Unreleased]` → `### Added`), `apps/lookbook/published-urls.txt` (the new atlas URL, sorted), `packages/twopoint5d/docs/proposals/particles.md` (status: in progress, phase A built)

- [ ] **Step 1:** `public-api.ts` names `ParticleEmitter`, `capacityOf` and the types `ParticleDef`, `ParticleEmitterOptions`, `ParticleSpriteApi` one by one; `src/index.ts` re-exports it.
- [ ] **Step 2:** Guide section, user-first (memory: scenarios, then cheat sheet, then reference): breath at a door as the opening scenario; the four defs of §4 (breath, a dripping pipe with a splash, sparks on a click with `AdditiveBlending` and no camera, snow); hold and fire; drawing on demand; reduced motion with `matchMedia('(prefers-reduced-motion: reduce)')`; draw order; capacity; the field table; refusals. Standalone blocks marked `ts check`.
- [ ] **Step 3:** `display.md`: one paragraph and a `ts check` block — `pacer.onFrame((frame) => emitter.step(frame.deltaTime, camera), stage)`.
- [ ] **Step 4:** Catalog entry `catalog/sprites/particles.md` in the format of `catalog/stage-art/art-tracks.md`: `id: particles`, `topic: sprites`, `since:` the next version from the CHANGELOG, `exports: [ParticleEmitter, ParticleEmitterOptions, ParticleDef, ParticleSpriteApi, capacityOf]`, `builds: [demo-effects]`, no `demos` yet (phase B), guide anchors of Step 2, Good for / Not for (a thousand fire-and-forget sparks — none yet; a sprite you place yourself: FeatureSprites) / Saves you from.
- [ ] **Step 5:** Skill row: `| a particle pool: spawn by rate or burst, ages and fades per frame, a free list, a sort back to front | [Particles](https://twopoint5d.dev/atlas/sprites/particles/) |`; append that URL to `apps/lookbook/published-urls.txt` in sorted place.
- [ ] **Step 6:** CHANGELOG `### Added` line in the style of the 0.26.0 entries (follow the `updating-changelog` skill, including its step 6 agent-package walk).
- [ ] **Step 7:** Proposal status line: `**in progress** — phase A built (…), phase B open`; add a "Where the build left the first draft" list only if the build deviated.
- [ ] **Step 8: Run** `pnpm run ci` — expected: every part passes. Fix and rerun until it does.
- [ ] **Step 9: Commit** — `feat(particles): publish ParticleEmitter, with its guide section, catalog entry and skill row`
