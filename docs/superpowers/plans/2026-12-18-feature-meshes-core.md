# Feature Meshes, phases A and B — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `defineMeshKind()` and `FeatureMeshes` — models of one's own drawn instanced, one draw call per part, every instance a handle with the sprite features — plus `InstanceScale`, `wave({weight: 'height'})` with `axis: 'wind'`, and `Dissolve`, each with guide section and catalog entry.

**Architecture:** A mesh kind is merged by the same code as a sprite kind (extracted from `defineSprite.ts`), without a base and with the quad slots refused. `FeatureMeshes` (a `Group`) builds one `VertexObjectPool` from the kind and one `InstancedVOBufferGeometry` per part over it, with the part's `BufferGeometry` as base. Each part's material is derived from the caller's: placement and mesh stages into `positionNode`, colour stages onto the lit `output` into `outputNode`, uniforms and textures in one `SpriteResources` shared by all parts.

**Tech Stack:** TypeScript (ESM), three.js 0.187 `three/webgpu` + TSL, `@spearwolf/signalize`, Vitest (specs, allocation specs), Playwright + chai browser tests under WebGPU and WebGL 2.

**Spec:** `packages/twopoint5d/docs/proposals/feature-meshes.md` (status `specified`). This plan builds §7 phases **A** and **B**. Phases C (`palm-grove`), D (`gale-wood`) and E (skill recipe) get plans of their own.

## Global Constraints

- Read `AGENTS.md` before the first edit. `pnpm run ci` passes before every commit; the pre-commit hook checks only lint and format.
- Never run `pnpm publishNpmPkg` or `scripts/publishNpmPkg.mjs`.
- The guide grows in the same commit as the feature: every task that adds or changes a public symbol extends `packages/twopoint5d/docs/sprites.md` in that commit; standalone usage blocks carry `ts check`. A new, untracked doc: run `node ../../scripts/checkDocSnippets.mjs <file>` from `packages/twopoint5d-testing`.
- A change reaches the agent package in the same commit (`AGENTS.md`): every new export is claimed by a catalog entry under `packages/twopoint5d/catalog/` (or `plumbing.yaml`), `since: unreleased`.
- Every commit with a user-facing change adds its entry to `packages/twopoint5d/CHANGELOG.md` under `## [Unreleased]` — use the `updating-changelog` skill.
- New exports go through `src/meshes/public-api.ts`, re-exported from `src/index.ts`; types must pass `pnpm checkNameableTypes` (run as part of `ci:checks`).
- No audit or review run numbers (`BUG-…` etc.) in code, tests, docs or commit messages.
- Comments and docs in English, in the dense present-tense register of the surrounding files.
- Browser tests render under WebGPU and WebGL 2, as every file in `packages/twopoint5d-testing/test/` does.
- Commit messages end with the attribution lines of the session's system reminder.

## Review Focus

1. **A `.glb` part with vertex colours under `Tint`** — the model keeps its vertex colours and is tinted on top; nothing is silently overwritten (Task 5, test `keeps the vertex colours of a part under Tint`).
2. **One `Object3D` with nested, offset meshes as `parts`** — every part lands where it sat relative to the root, all parts move together with one handle (Task 5, test `bakes the offset of a nested part into its copy`).
3. **A source material the caller keeps using** — the caller's material is never changed and stays usable; disposing the `FeatureMeshes` leaves it alive (Task 4, test `leaves the source material untouched`; Task 5, test `dispose() leaves geometries and source materials of the caller alive`).
4. **A turned, lit model** — a model turned by `yaw` is lit from the same world direction as an unturned one (Task 6, browser test `a turned model is lit from the same side`).
5. **`setMaterials()` back and forth** — switching between two source materials derives each once and keeps every instance where it stands (Task 5, test `setMaterials() back and forth derives each source once`; Task 6, browser test `setMaterials() keeps the instances in place`).

---

### Task 1: Extract the merge of features from `defineSprite()`

Pure refactor; no behaviour change, no CHANGELOG entry.

**Files:**
- Create: `packages/twopoint5d/src/sprites/mergeFeatures.ts`
- Modify: `packages/twopoint5d/src/sprites/defineSprite.ts`
- Test: `packages/twopoint5d/src/sprites/defineSprite.spec.ts` (unchanged, must stay green)

**Interfaces:**
- Produces (internal, `@internal` TSDoc):
  ```ts
  export interface MergedFeatures {
    readonly description: VertexObjectDescription; // deep-frozen
    readonly usageAliases: Readonly<Record<string, readonly string[]>>;
    readonly pipeline: SpritePipeline;
  }
  export function mergeFeatures(
    features: readonly SpriteFeature[],
    base: SpriteBase | undefined,
    where: string,
  ): MergedFeatures;
  ```
  It runs, in today's order: `checkFeature` per feature, unique names (asking the first's `checkKind` on a duplicate), `requires`, `buildSpritePipeline`, `collectSpriteDeclarations`, attribute merge (refusing names the base holds when a base is given), usage aliases, methods, the initializer prototype, `checkLayout`. It does **not** run the placement checks of `defineSprite()` and not the final `checkKind` pass — callers do both.

- [ ] **Step 1:** Move `assertFeatureNames`, `mergeAttributes`, `mergeUsageAliases`, `initializerPrototype`, `checkLayout` into `mergeFeatures.ts`; the base parameter becomes `SpriteBase | undefined` (no base: no base-attribute clash check). `where` replaces the module constant `WHERE` in every message, so `defineSprite`'s messages stay byte-identical.
- [ ] **Step 2:** `defineSprite()` calls `mergeFeatures(features, base, 'defineSprite')`, keeps its options checks, base contract, placement checks and final `checkKind` loop.
- [ ] **Step 3:** Run `pnpm nx test twopoint5d -- src/sprites/` — expected: all green, no snapshot or message change.
- [ ] **Step 4:** Commit `refactor(sprites): merge the features of a kind in a module of its own`.

---

### Task 2: `defineMeshKind()` and the mesh kind types

**Files:**
- Create: `packages/twopoint5d/src/meshes/defineMeshKind.ts`, `packages/twopoint5d/src/meshes/public-api.ts`, `packages/twopoint5d/src/meshes/defineMeshKind.spec.ts`
- Modify: `packages/twopoint5d/vite.config.ts` (a coverage threshold of its own for `src/meshes/`, as every directory under `src/` has — held by `scripts/coverage/libraryCoverageThresholds.test.mjs`; start at the values of `src/particles/`), `packages/twopoint5d/src/sprites/SpriteFeature.ts` (`SpriteKindShape.base`), the `checkKind`s that read `base` (`features/FrameHull.ts`, `impostor/ImpostorHull.ts`, `features/NineSlice.ts`, `features/segmentChecks.ts`, `passes/*Placement.ts` as the compiler finds them), `packages/twopoint5d/src/index.ts`, `packages/twopoint5d/CHANGELOG.md`

**Interfaces:**
- Consumes: `mergeFeatures()` (Task 1), `runCheckKind()`.
- Produces:
  ```ts
  export interface SpriteKindShape {
    /** The base of a sprite kind; `undefined` for a mesh kind, whose base is the geometry of each part. */
    readonly base: SpriteBase | undefined;
    readonly features: readonly SpriteFeature[];
  }
  export interface MeshKind<Api extends object = object> {
    readonly features: readonly SpriteFeature[];
    readonly description: VertexObjectDescription;
    readonly usageAliases: Readonly<Record<string, readonly string[]>>;
    readonly pipeline: SpritePipeline;
    readonly __api?: Api;
  }
  export type MeshInstanceOf<K> = K extends MeshKind<infer Api> ? Api & VO : never;
  export type MeshKindApiOf<K> = K extends MeshKind<infer Api> ? Api : never;
  export function defineMeshKind<const F extends readonly SpriteFeature[]>(options: {readonly features: F}): MeshKind<SpriteApiOf<F>>;
  /** @internal */ export function checkMeshKind(kind: unknown, where: string): asserts kind is MeshKind;
  export const MESH_REFUSED_SLOTS: readonly ['frame', 'frameStage', 'local', 'uv', 'colorSource', 'placement', 'emissionSource', 'emission']; // internal, not exported from the package
  ```
- Order of checks in `defineMeshKind`: options shape → `mergeFeatures(features, undefined, 'defineMeshKind')` → refused slots → `InstancePosition` present → every `checkKind` with `{base: undefined, features}`. The kind is frozen and registered in a module-level `WeakSet`, as `defineSprite` does.

- [ ] **Step 1: Write the failing tests** in `defineMeshKind.spec.ts`:
  - `merges InstancePosition, Yaw, Visible, Tint, Fade and Flash into one description` — `Object.keys(kind.description.attributes)` equals `['instancePosition', 'yaw', 'visible', 'color', 'fade', 'flash']`; `kind.pipeline.mesh` holds `visible`; `kind.pipeline.color` holds `tint`, `fade`, `flash` in that order.
  - `refuses a kind without InstancePosition` — throws `/defineMeshKind: a mesh kind needs InstancePosition/`.
  - one test per refused slot, named `refuses a feature in the <slot> slot`, each with a minimal `defineFeature` filling that slot — throws a message matching `/feature "probe" fills the <slot> slot, which a mesh kind does not take/` and naming the reason (`/no frame, no quad space and no colour source/` for frame/frameStage/local/uv/colorSource, `/its placement is built in/` for placement, `/emission/` for the two emission slots).
  - `shows checkKind a kind without a base` — a probe feature's `checkKind` receives `base === undefined` and the feature list.
  - `refuses a kind that is not from defineMeshKind()` — `checkMeshKind({features: []}, 'probe')` throws `/the kind must be a mesh kind from defineMeshKind\(\)/`.
  - `freezes the kind and its description` — `Object.isFrozen(kind)` and `Object.isFrozen(kind.description.attributes)`.
- [ ] **Step 2:** Run `pnpm nx test twopoint5d -- src/meshes/defineMeshKind.spec.ts` — expected: FAIL, module not found.
- [ ] **Step 3:** Widen `SpriteKindShape.base` to `SpriteBase | undefined`; the built-in `checkKind`s that read `base` keep working on sprite kinds (they never see a mesh kind, because their slots are refused first) — use a guard that refuses `undefined` with their existing wording, not `!`.
- [ ] **Step 4:** Implement `defineMeshKind()` and `checkMeshKind()`; export `defineMeshKind`, `MeshKind`, `MeshInstanceOf`, `MeshKindApiOf` from `src/meshes/public-api.ts` and add `export * from './meshes/public-api.js'` to `src/index.ts`.
- [ ] **Step 5:** Run the spec — expected: PASS; run `pnpm nx test twopoint5d -- src/sprites/` — expected: green.
- [ ] **Step 6:** CHANGELOG `### Changed`: `SpriteKindShape.base` may be `undefined` (a mesh kind); a `checkKind` of one's own that reads the base guards it. No guide section and no catalog entry yet: `defineMeshKind` is claimed in Task 5's entry — until then list it in `packages/twopoint5d/catalog/plumbing.yaml` with the reason `claimed by the feature-meshes entry, which lands with FeatureMeshes` and remove that line in Task 5.
- [ ] **Step 7:** `pnpm run ci` green, then commit `feat(meshes): merge features into a mesh kind`.

---

### Task 3: Extract the stage context of `FeatureSpritesMaterial`

Pure refactor; no behaviour change, no CHANGELOG entry.

**Files:**
- Create: `packages/twopoint5d/src/sprites/stageContext.ts`
- Modify: `packages/twopoint5d/src/sprites/FeatureSprites/FeatureSpritesMaterial.ts`
- Test: `FeatureSpritesMaterial.spec.ts`, `pipelineStages.spec.ts`, `presetGraphs.spec.ts` (unchanged, green)

**Interfaces:**
- Produces (internal):
  ```ts
  export interface StageContextHost {
    readonly where: string;                      // e.g. 'FeatureSpritesMaterial'
    readonly features: readonly SpriteFeature[];
    readonly resources: SpriteResources;
    /** the geometry name a stage's attribute name resolves to, or undefined for a name the kind does not hold */
    resolveAttribute(name: string): string | undefined;
    /** keeps a texture node so the value effect can hand it a new texture of the same kind */
    keepSample(name: string, node: TextureNode): void;
  }
  export function frameContextFor(host: StageContextHost, feature: SpriteFeature): SpriteFrameContext;
  ```
  The body is today's `#frameContext`, with `this.#attributeNames.has(name)` replaced by `host.resolveAttribute(name)` (and `attribute(resolved)`), and `this.#samples[scope].push(...)` by `host.keepSample(...)`. Messages stay byte-identical.

- [ ] **Step 1:** Move the body; `FeatureSpritesMaterial` implements the host per scope with an identity `resolveAttribute` over its attribute name set.
- [ ] **Step 2:** Run `pnpm nx test twopoint5d -- src/sprites/` — expected: green; run `pnpm test:allocations` — expected: green.
- [ ] **Step 3:** Commit `refactor(sprites): build the context of a stage in a module of its own`.

---

### Task 4: The derived mesh material, the built-in placement and `InstanceScale`

**Files:**
- Create: `packages/twopoint5d/src/meshes/meshMaterial.ts`, `packages/twopoint5d/src/meshes/meshPlacement.ts`, `packages/twopoint5d/src/meshes/toNodeMaterial.ts`, `packages/twopoint5d/src/sprites/features/InstanceScale.ts`, specs `meshMaterial.spec.ts`, `toNodeMaterial.spec.ts`, `src/sprites/features/InstanceScale.spec.ts`
- Modify: `packages/twopoint5d/src/sprites/public-api.ts` (export `InstanceScale`, `InstanceScaleApi`), `packages/twopoint5d/CHANGELOG.md`

**Interfaces:**
- Consumes: `MeshKind`, `checkMeshKind` (Task 2), `frameContextFor` (Task 3), `SpriteResources`.
- Produces:
  ```ts
  // InstanceScale.ts — public
  export interface InstanceScaleApi { scale: number } // 1 for a new instance; static attribute
  export const InstanceScale: SpriteFeature<InstanceScaleApi>; // name 'instanceScale', attributes {scale: {size: 1}}, no stage
  // toNodeMaterial.ts — internal
  export function toNodeMaterial(source: Material, where: string): NodeMaterial;
  // meshMaterial.ts — internal
  export function deriveMeshMaterial(
    kind: MeshKind,
    source: Material,
    resources: SpriteResources,
    resolveAttribute: (name: string) => string | undefined,
  ): NodeMaterial & {readonly isFeatureMeshMaterial: true};
  export function disposeMeshMaterial(material: NodeMaterial): void; // tears down its effects; never the source
  ```
- Decisions the implementer cannot make alone:
  - `InstanceScale` shares the attribute name `scale` with `ImpostorScale`, so a hand-over writes `sprite.scale` and `instance.scale` alike; the two stay separate features (spec §3.3 left this to the build: decided here).
  - `toNodeMaterial`: a `NodeMaterial` is `clone()`d. Any other material is converted as three's own `NodeLibrary#fromMaterial` does (three 0.187, `src/renderers/common/nodes/NodeLibrary.js:45`): a node class by `material.type` — `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshPhongMaterial`, `MeshStandardMaterial`, `MeshPhysicalMaterial`, `MeshToonMaterial` mapped to their `…NodeMaterial` — then every enumerable key copied, then a fresh `uuid`. Another type throws `TypeError` `${where}: cannot draw a ${type} with features — a node material or one of MeshBasic, MeshLambert, MeshPhong, MeshStandard, MeshPhysical, MeshToon`.
  - Placement order on the vertex: `scale` (when `instanceScale` is listed), turn about +Y by `yaw` in the sense of `Object3D.rotation.y` (when `yaw` is listed), move by `instancePosition` — the same as `ImpostorPlacement`, so a model and its impostor stand alike. The normal turns by the same yaw; which TSL hook carries it is the implementer's, the browser test in Task 6 holds the result.
  - `positionNode` = mesh stages (in `kind.pipeline.mesh` order, inactive ones skipped as in the sprite material) over the placed `positionLocal`.
  - `outputNode` = colour stages over `output` (three/tsl), then fragments whose alpha ≤ 0.001 are discarded — the threshold of the sprites' default alpha test.
  - The context of a mesh stage: `frameContextFor(host, feature)` plus `frame` and `uv` getters that throw `${where}: feature "<name>" reads the <frame|uv> of a sprite, which a model does not have`.
  - Effects are attached as in `FeatureSpritesMaterial` (signalize `createEffect`, rebuild on texture shape), torn down by `disposeMeshMaterial`.

- [ ] **Step 1: Write the failing tests:**
  - `InstanceScale.spec.ts`: `starts a new instance at scale 1`; `shares the attribute name scale with ImpostorScale`.
  - `toNodeMaterial.spec.ts`: `clones a node material`; `converts a MeshStandardMaterial with its map, color, roughness and vertexColors` — result `instanceof MeshStandardNodeMaterial`, `map === source.map`, `color.equals(source.color)`, `vertexColors === true`, `uuid !== source.uuid`; `refuses a ShaderMaterial naming the materials it takes`.
  - `meshMaterial.spec.ts`: `leaves the source material untouched` — `positionNode`, `outputNode`, `version` of the source unchanged; `builds a positionNode and an outputNode`; `throws for a stage that reads the frame` — a probe mesh-stage reading `ctx.frame` throws `/feature "probe" reads the frame of a sprite, which a model does not have/`; same for `uv`; `reads a uniform of a feature through the shared resources`.
- [ ] **Step 2:** Run `pnpm nx test twopoint5d -- src/meshes/ src/sprites/features/InstanceScale.spec.ts` — expected: FAIL.
- [ ] **Step 3:** Implement `InstanceScale`, `toNodeMaterial`, `meshPlacement` (`placeModelVertex`, `turnModelNormal`, internal), `deriveMeshMaterial`, `disposeMeshMaterial`.
- [ ] **Step 4:** Run the specs — expected: PASS.
- [ ] **Step 5:** CHANGELOG `### Added`: `InstanceScale`. Catalog: add `InstanceScale`, `InstanceScaleApi` to the `exports` of the entry Task 5 writes — until then to `plumbing.yaml` as in Task 2, removed in Task 5.
- [ ] **Step 6:** `pnpm run ci` green, then commit `feat(meshes): derive a node material that draws a mesh kind`.

---

### Task 5: `FeatureMeshes`

**Files:**
- Create: `packages/twopoint5d/src/meshes/FeatureMeshes.ts`, `packages/twopoint5d/src/meshes/resolveParts.ts`, `packages/twopoint5d/src/meshes/instanceAttributeNames.ts`, specs `FeatureMeshes.spec.ts`, `instanceAttributeNames.spec.ts`, and `FeatureMeshes` cases in `packages/twopoint5d/src/sprites/hot-path-allocations.spec.ts` (or a new `src/meshes/hot-path-allocations.spec.ts` — it must match the `allocations` project glob `src/**/hot-path-allocations*.spec.ts`)
- Create: `packages/twopoint5d/catalog/sprites/feature-meshes.md`
- Modify: `packages/twopoint5d/src/meshes/public-api.ts`, `packages/twopoint5d/docs/sprites.md`, `packages/twopoint5d/catalog/plumbing.yaml` (remove the interim lines of Tasks 2 and 4), the `combinesWith` of `catalog/sprites/impostors.md`, `catalog/sprite-features/visibility.md`, `catalog/sprite-features/fade-and-flash.md`, `catalog/sprite-features/tint.md` (both directions), `packages/twopoint5d/CHANGELOG.md`

**Interfaces:**
- Consumes: Tasks 2 and 4; `VertexObjectPool`, `InstancedVOBufferGeometry` (form `[pool, capacity, BufferGeometry]`), `descriptionOf`-style handling of `attributeUsage` as in `FeatureSpritesGeometry`.
- Produces:
  ```ts
  export interface FeatureMeshesPart { readonly geometry: BufferGeometry; readonly material: Material }
  export interface FeatureMeshesOptions {
    /** an Object3D — every Mesh under it is a part, its matrix relative to the root baked into the copy — or parts as a list */
    readonly parts: Object3D | readonly FeatureMeshesPart[];
    readonly capacity: number;                 // whole number ≥ 1
    readonly attributeUsage?: {readonly static?: readonly string[]; readonly dynamic?: readonly string[]; readonly stream?: readonly string[]};
    readonly uniforms?: Readonly<Record<string, SpriteUniformValue>>;
    readonly textures?: Readonly<Record<string, Texture>>;
  }
  export class FeatureMeshes<Api extends object = object> extends Group {
    readonly isFeatureMeshes: true;
    readonly kind: MeshKind<Api>;
    constructor(kind: MeshKind<Api>, options: FeatureMeshesOptions);
    get meshes(): readonly Mesh[];                                 // one per part, children of this group
    get instancePool(): VertexObjectPool<Api & VO> | undefined;    // undefined once disposed
    createInstance(): (Api & VO) | undefined;                      // undefined when full (warns once) or disposed
    freeInstance(instance: VO): void;
    update(): void;                                                // uploads once for every part
    get uniforms(): Readonly<Record<string, SpriteUniformNode>> | undefined;
    setUniform(name: string, x: number, y?: number, z?: number, w?: number): void;
    bindUniform(name: string, source: SpriteUniformSource): void;
    unbindUniform(name: string): void;
    getTexture(name: string): Texture | undefined;
    setTexture(name: string, texture: Texture | undefined): void;
    touchTexture(name: string): void;
    setMaterials(source: Material | readonly Material[]): void;     // one per part, or one for all
    dispose(): void;
  }
  // instanceAttributeNames.ts — internal
  export function instanceAttributeNames(
    description: VertexObjectDescription,
    baseAttributeNames: ReadonlySet<string>,
    where: string,
  ): {readonly description: VertexObjectDescription; readonly resolve: (featureName: string) => string | undefined};
  ```
- Decisions:
  - **Clash of a base and an instance attribute** (spec §2.5): a colliding instance attribute is stored as `instance_<name>` on the geometry; `resolve('color')` answers `'instance_color'`, `resolve('normal')` answers `'normal'`. It renames only when `vertexObjectPropertyNames()` of the renamed description equals that of the original — the handle's property names do not change; otherwise it throws `${where}: feature "<owner>" names its attribute "<name>" as the base geometry names one, and renaming it would change the properties of the instance — rename the attribute of the feature`. `attributeUsage` keeps taking the feature's names.
  - **Parts from an `Object3D`**: every `Mesh` found by `traverse()`, its geometry cloned and `applyMatrix4(root⁻¹ · mesh.matrixWorld)` after `updateWorldMatrix(true, true)`; a list of parts is taken as given (geometries cloned, so `dispose()` disposes the clones only). Throws `${where}: the parts hold no Mesh` and `${where}: part <i> has no position attribute`.
  - **Uploads with a shared pool:** `update()` must upload each pool buffer once per call for all parts; whether three re-uploads an interleaved buffer shared by several geometries is to be measured in the allocation/upload spec below, and if it double-uploads, `update()` calls the geometry update of the first part only and marks the others' attributes as already current. Record the finding in the proposal's §4.1 in Task 9.
  - A full pool warns once per `FeatureMeshes`: `FeatureMeshes: all <capacity> instances are in use — raise capacity`.
  - `setMaterials()` keeps a `Map<Material, NodeMaterial>` per part; derived materials are disposed with the group, sources never.
  - Frustum culling of the part meshes is off (as `VertexObjects` does); the guide says so.
- [ ] **Step 1: Write the failing tests** (`FeatureMeshes.spec.ts`, Vitest without a renderer):
  - `builds one mesh per part over one pool` — a three-part `Object3D` → `meshes.length === 3`, every `mesh.geometry.instancedPool === fm.instancePool`.
  - `bakes the offset of a nested part into its copy` — a child mesh at `(0, 2, 0)` under a group at `(1, 0, 0)` under the root: the copy's bounding box centre is `(1, 2, 0)` relative to the root.
  - `writes an instance once and every part sees it` — `setPosition(3, 0, 4)` on one handle; each part geometry's `instance…` attribute array holds `3, 0, 4` at slot 0.
  - `keeps the vertex colours of a part under Tint` — base geometry with `color`; the part geometry holds the base `color` and `instance_color`; `instance.setColorValues([1, 0, 0, 1])` writes `instance_color`.
  - `refuses a clash that would rename the properties of an instance` (probe feature with `attributes: {color: {size: 4}}` over a coloured geometry).
  - `warns once when full and answers undefined`.
  - `setMaterials() back and forth derives each source once` — spy on `deriveMeshMaterial`: two switches A→B→A→B derive 2 per part.
  - `dispose() leaves geometries and source materials of the caller alive` — `source.dispose` and the caller's geometry `dispose` not called; derived ones called.
  - `instanceAttributeNames.spec.ts`: `resolves a colliding name to instance_<name>`, `leaves a free name as it is`, `refuses a rename that changes the property names`.
  - allocations: `FeatureMeshes#update() allocates nothing` for 3 parts and 100 instances after warm-up, as the `FeatureSprites#update()` case does.
- [ ] **Step 2:** Run `pnpm nx test twopoint5d -- src/meshes/` — expected: FAIL.
- [ ] **Step 3:** Implement `resolveParts`, `instanceAttributeNames`, `FeatureMeshes`; export `FeatureMeshes`, `FeatureMeshesOptions`, `FeatureMeshesPart` from `src/meshes/public-api.ts`.
- [ ] **Step 4:** Run `pnpm nx test twopoint5d -- src/meshes/` and `pnpm test:allocations` — expected: PASS.
- [ ] **Step 5: Guide** — in `docs/sprites.md`, a new `## Features on models of your own: FeatureMeshes` after `## Impostors: a 3D object as a sprite`, user-first (memory of the maintainer: scenarios, then cheat sheet, then reference):
  - `### A forest of your own models` — a `ts check` block with a `BoxGeometry` trunk and a `ConeGeometry` crown as two parts, `MeshStandardMaterial`s, `defineMeshKind({features: [InstancePosition, Yaw, InstanceScale, Visible, Tint]})`, 400 instances, `update()` per frame;
  - `### What runs on a mesh kind` — the slot table of spec §2.2, the refusals in one line each, the colour-after-light rule (§4.3), the `instance_<name>` rule (§2.5);
  - `### The instances, their uniforms and materials` — handle API, `setMaterials()`, ownership (§2.4), frustum culling off.
  - "Writing a feature" gains one paragraph: a feature runs on a mesh kind when it fills only `mesh` and `color` slots and reads neither `ctx.frame` nor `ctx.uv`.
- [ ] **Step 6: Catalog** — `catalog/sprites/feature-meshes.md`: `id: feature-meshes`, `title: Feature meshes — the sprite features on your own models`, `topic: sprites`, `since: unreleased`, `exports: [FeatureMeshes, FeatureMeshesOptions, FeatureMeshesPart, defineMeshKind, MeshKind, MeshInstanceOf, MeshKindApiOf, InstanceScale, InstanceScaleApi]`, `builds: [strategy-2-5d, website-visual]`, `guide:` the three anchors of Step 5, no `demos` yet. Lead: *`FeatureSprites` draws your pictures, `FeatureMeshes` draws your models — with the same features.* "Good for": many instances of one's own `.glb` models with sway, fade, flash or dissolve; the near models of an impostor forest; props of a 2.5D scene. "Not for": a single model (a plain `Mesh`); skinned characters; picking or raycasting an instance. `combinesWith` both ways with `impostors`, `visibility`, `fade-and-flash`, `tint`. Remove the interim `plumbing.yaml` lines.
- [ ] **Step 7:** CHANGELOG `### Added`: `defineMeshKind()`, `FeatureMeshes`.
- [ ] **Step 8:** `pnpm run ci` green, then commit `feat(meshes): draw a mesh kind over models of your own`.

---

### Task 6: Browser test — the existing features on meshes

**Files:**
- Create: `packages/twopoint5d-testing/test/meshes-features.test.js`
- Modify: `packages/twopoint5d-testing/test/helpers/fixtures.js` only if a helper for a two-part model is needed.

**Interfaces:**
- Consumes: `FeatureMeshes`, `defineMeshKind`, `InstanceScale` (Tasks 2–5); the fixtures `renderToPixels`, `rgbAt`, `diffPixels`, `makeContainer`, `disposeDisplay` as in `sprites-fade-flash.test.js`.

- [ ] **Step 1: Write the tests** (each runs under WebGPU and WebGL 2 as the other files do):
  - `draws 1 000 instances of a three-part model in 3 draw calls` — `renderer.info.render.drawCalls === 3` after one render (reset `info` before).
  - `places an instance by position, yaw and scale as an impostor stands` — a unit box part at `setPosition(2, 0, 0)`, `yaw = π/2`, `scale = 2`: the box covers the expected pixels of an orthographic top view.
  - `a turned model is lit from the same side` — a `MeshLambertMaterial` box under one directional light, one instance at yaw 0 and one at yaw π: the face towards the light is equally bright in both (`isNearColor`).
  - `Visible hides an instance` — `visible = 0` → background at its pixels.
  - `Tint tints the lit model and keeps its vertex colours` — a geometry with a red/green vertex colour split, tint `(0.5, 0.5, 0.5, 1)`: both halves halve.
  - `Fade fades a model of a transparent material` and `Flash whitens a model` — same expectations as the sprite cases of `sprites-fade-flash.test.js`, on a model.
  - `setMaterials() keeps the instances in place` — switch to a second source material: same covered pixels.
- [ ] **Step 2:** Run `pnpm build:twopoint5d`, then `pnpm --dir packages/twopoint5d-testing exec web-test-runner --files test/meshes-features.test.js` (the browser tests import the built library) — expected: PASS under every launcher. Do not start it beside a running `pnpm run ci`.
- [ ] **Step 3:** Commit `test(meshes): hold the sprite features on models under both renderers`.

---

### Task 7: `wave({weight: 'height'})` and `axis: 'wind'`

**Files:**
- Modify: `packages/twopoint5d/src/sprites/features/Wave.ts`, `Wave.spec.ts`, `docs/sprites.md` (section `### Waves: sway and scroller`), `catalog/sprite-features/waves.md` (variants, `combinesWith` with `feature-meshes` both ways), `CHANGELOG.md`, `packages/twopoint5d-testing/test/meshes-features.test.js`

**Interfaces:**
- Produces:
  ```ts
  export interface WaveOptions {
    readonly weight: 'top' | 'uniform' | 'height';
    /** default: 'x' for 'top' and 'height', 'y' for 'uniform' */
    readonly axis?: 'x' | 'y' | 'z' | 'wind';
  }
  ```
  New uniforms: `waveHeight` (float, start 1) for `'height'`; `windDirection` (vec2, start `[1, 0]`, **shared**) for `axis: 'wind'`, normalized in the stage, moving along `(dir.x, 0, dir.y)`. `'height'` weight: `clamp((vertex.y − instancePosition.y) / waveHeight, 0, 1)²` over the placed vertex — reads neither frame nor uv. Its `checkKind` refuses `'top'` on a kind without a base: `wave: on a mesh kind the top of the image means nothing — take wave({weight: 'height'})`. Each new option set is one more cached feature in the existing `waves` map, still named `wave`.
- [ ] **Step 1: Write the failing tests** in `Wave.spec.ts`: `takes the weight height`; `takes the axis wind with a shared windDirection`; `refuses wave top on a mesh kind naming height`; `refuses an unknown weight naming the three` (message lists `'top', 'uniform' or 'height'`).
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS.
- [ ] **Step 5:** Browser test in `meshes-features.test.js`: `wave height sways a model and an impostor-like sprite alike` — at the same `time`, `waveAmplitude`, `waveHeight`, a model's top and a `gridBase` sprite on a placement whose vertex height matches move by the same pixel offset (±1 px).
- [ ] **Step 6:** Guide: the waves section gains the `'height'` weight and `axis: 'wind'` with a breeze-to-storm recipe in a `ts check` block (the page swells `waveAmplitude` over time, as `swaying-grass` does). Catalog `waves.md`: variant `Height` ("models and impostors sway by the height above their foot"), `combinesWith` `feature-meshes` both ways. CHANGELOG `### Added`.
- [ ] **Step 7:** `pnpm run ci` green, then commit `feat(sprites): sway models and impostors by the height above their foot`.

---

### Task 8: `Dissolve`

**Files:**
- Create: `packages/twopoint5d/src/sprites/features/Dissolve.ts`, `Dissolve.spec.ts`, `packages/twopoint5d/catalog/sprite-features/dissolve.md`
- Modify: `packages/twopoint5d/src/sprites/SpriteFeature.ts` (`ColorOrder`), `src/sprites/public-api.ts`, `docs/sprites.md`, `catalog/sprites/feature-meshes.md` and `catalog/sprite-features/fade-and-flash.md` (`combinesWith` both ways), `CHANGELOG.md`, `packages/twopoint5d-testing/test/meshes-features.test.js`

**Interfaces:**
- Produces:
  ```ts
  export const ColorOrder: {Palette: 50; Tint: 100; Light: 120; Mask: 150; Fade: 200; Flash: 300; Dissolve: 400; Pass: 1000};
  export interface DissolveApi {
    /** 0 whole, 1 gone; dynamic attribute */
    dissolve: number;
  }
  export const Dissolve: SpriteFeature<DissolveApi>; // name 'dissolve'
  ```
  Uniforms: `dissolveScale` (float, 4 — noise cells per unit of the base position), `dissolveEdge` (float, 0.06), `dissolveEdgeColor` (vec3, `[1, 0.6, 0.2]`). Colour stage at `ColorOrder.Dissolve`: `n = noise(attribute('position') · dissolveScale)` in [0, 1]; alpha 0 where `n < dissolve`; mixed towards `dissolveEdgeColor` where `n < dissolve + dissolveEdge`, only while `dissolve > 0`. The noise: a 3D value noise of the implementer's choice, deterministic, no texture (no `textures` declared, so the stage never waits). On a sprite the alpha test drops the cut fragments; on a model the discard of Task 4 does.
- [ ] **Step 1: Write the failing tests** in `Dissolve.spec.ts`: `starts a new sprite whole`; `declares its stage in the band Dissolve after Flash`; `runs on a sprite kind and a mesh kind` (both `defineSprite` and `defineMeshKind` accept it).
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS.
- [ ] **Step 5:** Browser tests in `meshes-features.test.js`: `dissolve 0 draws whole and 1 draws nothing, on a sprite and a model`; `dissolve 0.5 cuts about half the pixels and colours an edge` — between 35 % and 65 % of the covered pixels remain, at least one pixel near `dissolveEdgeColor`.
- [ ] **Step 6:** Guide: `### Dissolve` after `### Fade and flash` (a sprite and a model growing in by easing `dissolve` from 1 to 0, `ts check`). Catalog `dissolve.md`: `topic: sprite-features`, `since: unreleased`, `exports: [Dissolve, DissolveApi]`, `builds: [demo-effects]`, guide anchor; "Good for": spawning and vanishing on sprites and models alike; "Not for": a plain fade of the whole object (`Fade`). `combinesWith` both ways with `feature-meshes`, `fade-and-flash`. CHANGELOG `### Added` (also `ColorOrder.Dissolve`).
- [ ] **Step 7:** `pnpm run ci` green, then commit `feat(sprites): dissolve sprites and models through a noise`.

---

### Task 9: Catch the proposal up

**Files:**
- Modify: `packages/twopoint5d/docs/proposals/feature-meshes.md`

- [ ] **Step 1:** Status line: `**phase A, B implemented**`, naming the guide sections, the specs under `src/meshes/`, `InstanceScale.spec.ts`, `Wave.spec.ts`, `Dissolve.spec.ts` and the browser test `meshes-features.test.js`; open: phases C, D, E. Add the numbered list of deviations from the design, each with its section (at least: §3.3 decided — `InstanceScale` and `ImpostorScale` stay two features sharing the attribute name `scale`; §4.1 the measured upload behaviour of a shared pool; §4.2 the conversion table; §12 items answered, moved into their sections).
- [ ] **Step 2:** `pnpm run ci` green, then commit `docs(proposals): catch feature-meshes up with phases A and B`.
