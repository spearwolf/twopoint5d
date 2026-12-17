# Octahedral Impostors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any three.js object becomes one sprite that looks right from the whole upper hemisphere, drawn as a strip cut to its content, with light, shadow, the same cut for ordinary sprites, and the lookbook demo `palm-grove`.

**Architecture:** `bakeImpostor()` renders `views × views` pictures in one call into a sheet of two textures and works out one cut per triangle of pictures on the CPU. The sprite side is features on the existing pipeline: `ImpostorView` fills the frame slot, frame stages add the cut and the depth correction, and everything travels in `SpriteFrameNodes.impostor`. Nothing changes in `FeatureSprites` or `FeatureSpritesMaterial`.

**Tech Stack:** TypeScript (NodeNext, `.js` import suffixes), three.js 0.187 WebGPU/TSL, Vitest, web-test-runner (WebGPU + WebGL 2), Blender headless for assets, Astro lookbook.

**Spec:** `packages/twopoint5d/docs/proposals/octahedral-impostors.md` (status `specified`, phase 0 done). Cite its sections; where this plan and the spec disagree, stop and ask.

## Global Constraints

- Read `AGENTS.md` before the first edit; its rules hold for every task.
- `pnpm run ci` passes before every commit. One gate per checkout: nothing else builds or tests beside it.
- `src/sprites/**` is held at 100 % coverage, lines, branches and functions. So: no `Fn()` whose body a spec cannot run, and every `onObjectUpdate`-style callback is called by a spec.
- A change a consumer sees reaches guide, catalog, skill and `CHANGELOG.md` in the same commit. Until Tasks 5 and 6, which go into one commit, only the order bands and the type `ImpostorFrameNodes` are public.
- Error messages start with their subject and quote values through `describeValue()`; number checks go through the helpers in `src/utils/`; private members are `#private`.
- Hot paths allocate nothing (`pnpm test:allocations`). Every rendering change gets a Vitest spec and a browser test under WebGPU and WebGL 2.
- WebGL 2 reads a target back from the bottom row up, WebGPU from the top down.
- Code, comments and docs in English; Conventional Commits; nothing from `docs/octa-impostor/` enters the repo, as file, texture, traced shape or generator input.
- Values fixed by the spec: `views` 4 to 24, default 12; `cellSize` a power of 2 from 32 to 512, default 128; margin `cellSize / 32` per side; last mip level `log2(cellSize) − 3`; 8 bands; cut raster 64 × 64, grown by 1; `alphaTest` 0.5, threshold spread ±0.2; consensus constant 0.1; far cut below 32 px; nearest distance 6 radii.
- Bands: `FrameOrder.Hull` 200, `FrameOrder.Surface` 300, `ColorOrder.Light` 120.
- Textures: `impostorColor`, `impostorSurface`, `impostorHull`. Uniforms: `impostorSheet` `[views, cellSize, radius, 0]` and `impostorCenter`, both declared `shared`; `impostorSun`, `impostorSunColor`, `impostorSkyColor`, `impostorGroundColor`.

## Review Focus

1. **The eye at the zenith, below the horizon, or inside the bounding sphere** — finite numbers everywhere; below the horizon the pictures of the horizon; nothing smeared over the screen from inside. Pinned in Tasks 1, 2 and 5.
2. **A page whose display keeps rendering while a bake awaits its read-back** — the renderer has its own target, MRT and clear colour back before the first `await`. Pinned in Task 4.
3. **An object that is not a tidy mesh** — nested transforms, an origin off centre, `visible = false` children, several materials, an alpha-tested map. Pinned in Tasks 4 and 5.
4. **Pictures without content** — a flat card seen edge on. The cut is a strip without area, with no `NaN`. Pinned in Task 7.
5. **A caller's `uniforms` next to `...sheet.options`** — one spread replaces the other silently. The guide sets uniforms with `setUniform()`, and a radius of 0 in the sheet uniform draws nothing instead of garbage. Pinned in Tasks 2 and 6.

---

## File Structure

| file | responsibility |
| --- | --- |
| `src/sprites/impostor/octahedron.ts` | the map between direction and picture, its triangles and bases, in TypeScript and in TSL |
| `src/sprites/impostor/impostorNodes.ts` | `ImpostorFrameNodes`, the eye, the projection into a picture, `flat()` |
| `src/sprites/impostor/ImpostorView.ts`, `ImpostorScale.ts`, `ImpostorPlacement.ts` | the vertex side |
| `src/sprites/impostor/ImpostorSurface.ts`, `ImpostorColor.ts`, `ImpostorLight.ts` | the fragment side |
| `src/sprites/impostor/ImpostorSheet.ts`, `bakeImpostor.ts` | the sheet and the bake |
| `src/sprites/impostor/cutHull.ts`, `ImpostorHull.ts` | the cut on the CPU, and its feature |
| `src/sprites/impostor/impostorKind.ts`, `ImpostorShadowPass.ts` | the preset and the pass |
| `src/sprites/features/FrameHull.ts` | the cut for ordinary sprites |
| `packages/twopoint5d-testing/test/sprites-impostor.test.js`, `sprites-frame-hull.test.js` | the browser tests |
| `apps/lookbook/assets-src/palm-grove/`, `src/demos/palm-grove/`, `src/pages/lookbook/demos/palm-grove.astro` | the demo |

Paths starting with `src/sprites/` are under `packages/twopoint5d/`. Every `.ts` gets its `.spec.ts` beside it. One file: `pnpm nx test twopoint5d -- src/sprites/impostor/<name>.spec.ts`.

---

## Phase A: the impostor

### Task 1: The octahedral map

Spec §2.1, §2.2.

**Files:** Create `src/sprites/impostor/octahedron.ts`; test `octahedron.spec.ts`.

**Interfaces — Produces:**

```ts
export function encodeView(d: {x: number; y: number; z: number}, out: Vector2): Vector2; // [-1, 1]², y < 0 taken as 0
export function decodeView(u: number, v: number, out: Vector3): Vector3;                 // unit, y ≥ 0
export function viewBasis(d: Vector3, right: Vector3, up: Vector3): void;                // right = (d.z, 0, −d.x), (1, 0, 0) at the zenith; up = d × right
export function cellDirection(views: number, i: number, j: number, out: Vector3): Vector3; // decodeView(2i/(views−1) − 1, 2j/(views−1) − 1)
export interface ViewTriangle {i: number; j: number; upper: 0 | 1; cells: [number, number][]; weights: [number, number, number]}
export function viewTriangle(views: number, d: Vector3): ViewTriangle;
export const triangleIndex = (views: number, i: number, j: number, upper: 0 | 1): number => 2 * (j * (views - 1) + i) + upper;
// TSL, the same maths
export const encodeViewNode: (d: Node<'vec3'>) => Node<'vec2'>;
export const decodeViewNode: (uv: Node<'vec2'>) => Node<'vec3'>;
export const viewRightNode: (d: Node<'vec3'>) => Node<'vec3'>;
export const viewTriangleNode: (views: Node<'float'>, d: Node<'vec3'>) =>
  {cells: [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>]; weights: Node<'vec3'>; record: Node<'float'>};
```

With `g = (uv · 0.5 + 0.5) · (views − 1)`, `c = min(floor(g), views − 2)`, `f = g − c`, `upper = f.x + f.y > 1`: the cells are `c + (upper ? (1, 1) : (0, 0))`, `c + (1, 0)`, `c + (0, 1)`, in this order; the weights are `upper ? f.x + f.y − 1 : 1 − f.x − f.y`, `upper ? 1 − f.y : f.x`, `upper ? 1 − f.x : f.y`.

- [ ] **Step 1: Write the failing spec**
  - `decode and encode are inverse` over a 21 × 21 grid of `uv`, within 1e-6, corners included.
  - `the border is the horizon and the middle the zenith`: `decodeView(1, 0.3)` has y 0; `decodeView(0, 0)` is `(0, 1, 0)`.
  - `a direction below the horizon is taken at the horizon`: `encodeView({x: 1, y: -1, z: 0})` equals that of `(1, 0, 0)`.
  - `the weights sum to 1, are never negative and rebuild the point` over 1000 seeded directions: `Σ w · cell = g`.
  - `the weight that changes at a border is 0`: both sides of `f.x + f.y = 1` and of a cell border, 1e-6 apart, give each shared cell the same weight within 1e-5.
  - `the basis is orthonormal and right-handed`, also at the zenith.
  - `no direction is farther from a picture than the table of the spec says`: 20 000 seeded directions, `views` 12, worst below 12.5°, mean below 6°.
  - `the nodes answer what the functions answer`: 50 seeded directions through `evaluateNode()` of `src/testing/spriteGraph.ts`, within 1e-5. Add an operator it lacks there.
- [ ] **Step 2: Run it, expect FAIL** (module not found).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run it, expect PASS.**
- [ ] **Step 5: Commit** — `feat(sprites): add the hemi-octahedral map of the impostors`

### Task 2: The vertex side

Spec §3.2, §4.2.

**Files:**
- Create: `impostorNodes.ts`, `ImpostorView.ts`, `ImpostorScale.ts`, `ImpostorPlacement.ts` in `src/sprites/impostor/`
- Modify: `src/sprites/SpriteFeature.ts` (`SpriteFrameNodes`, `FrameOrder`, `ColorOrder`)
- Test: a spec beside each

**Interfaces:**
- Consumes: Task 1.
- Produces:

```ts
export interface ImpostorFrameNodes {
  readonly cells: readonly [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>];
  readonly weights: Node<'vec3'>;
  readonly record: Node<'float'>;   // triangleIndex()
  readonly level: Node<'float'>;
  readonly height: Node<'float'>;   // of the square, in pixels
  readonly right: Node<'vec3'>;     // the basis of the quad, in the space of the object
  readonly up: Node<'vec3'>;
  readonly eye: Node<'vec4'>;       // from the centre, in radii, space of the object; w 1 a point, 0 a direction
  readonly turn: Node<'vec2'>;      // cos and sin of the yaw
  readonly quad: Node<'vec2'>;      // the vertex on the quad, [−1, 1]², y up
  readonly at?: readonly [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>]; // where the sheet is read (Task 3)
  readonly normal?: Node<'vec3'>;   // in the space of the mesh (Task 3)
}
// SpriteFrameNodes gains: readonly impostor?: ImpostorFrameNodes
export const impostorFrame: (ctx: SpriteFrameContext, eyeLocal: Node<'vec4'>) => SpriteFrameNodes;
export const cameraEyeLocal: () => Node<'vec4'>;   // (camera position, 1), or (camera back, 0) where projectionMatrix[3][3] is 1
export const flat: <T extends string>(node: Node<T>) => Node<T>;   // one flat varying per node, kept in a WeakMap
export const IMPOSTOR_UNIFORMS: {impostorSheet: {value: [12, 128, 1, 0]; shared: true}; impostorCenter: {value: [0, 0, 0]; shared: true}};
export interface ImpostorScaleApi {scale: number}
```

- `ImpostorView`: name `impostorView`, requires `instancePosition`, `yaw`, `impostorScale`; `frame: (ctx) => impostorFrame(ctx, cameraEyeLocal())`, with `texCoords: vec4(0, 0, 1, 1)`.
- `eye.xyz = R_y(−yaw) · (e.xyz − e.w · (position + scale · R_y(yaw) · center)) / (scale · radius)`.
- `height = 2 · radius · scale · |modelViewMatrix[0]| · |projectionMatrix[1][1]| · screenSize.y / 2 / clip.w`, `clip.w` that of the centre; `level = clamp(log2(cellSize · 15/16 / height), 0, log2(cellSize) − 3)`.
- `quad` here is the base uv: `(2u − 1, 1 − 2v)`.
- `ImpostorScale`: attribute `scale`, starts at 1; `local` at `LocalOrder.Scale` multiplies the unit quad by `2 · radius · scale`.
- `ImpostorPlacement`: `position + R_y(yaw) · (scale · center + right · local.x + up · local.y)`.

- [ ] **Step 1: Write the failing specs** (node graphs through `evaluateNode()`, the camera nodes stubbed)
  - `the eye follows position, yaw and scale`: position `(5, 0, 0)`, yaw π/2, scale 2, centre `(0, 1, 0)`, radius 1, camera `(5, 2, 8)` → eye `(−4, 0, 0, 1)`.
  - `an orthographic camera gives a direction`: `w` is 0 and the position has no influence.
  - `the quad stands across the direction to the eye`, `right` horizontal.
  - `the placement of the centre is the centre`: local `(0, 0, 0)` → position plus the turned, scaled centre.
  - `an eye at the zenith, at the centre and below the horizon gives finite numbers`; `a radius of 0 collapses the sprite onto one point`.
  - `flat() answers one varying per node`.
  - `a new sprite has scale 1`; add `scale` and `yaw` to `hot-path-allocations.spec.ts`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Add `FrameOrder.Hull`, `FrameOrder.Surface`, `ColorOrder.Light` with a sentence each in the TSDoc of the order constants.
- [ ] **Step 4: Run, expect PASS**; then `pnpm typecheck`.
- [ ] **Step 5: Docs** — the new bands in "The pipeline" of `docs/sprites.md`, and `CHANGELOG.md`: they are public. Export the type `ImpostorFrameNodes`, which `SpriteFrameNodes` names, and claim it in `catalog/plumbing.yaml`.
- [ ] **Step 6: Commit** — `feat(sprites): place an impostor and pick its three pictures`

### Task 3: The fragment side and the kind

Spec §3.2, §3.3, §4.4.

**Files:** Create `ImpostorSurface.ts`, `ImpostorColor.ts`, `ImpostorLight.ts`, `impostorKind.ts` in `src/sprites/impostor/`, specs beside them.

**Interfaces:**
- Consumes: Task 2.
- Produces:

```ts
export const ImpostorSurface: SpriteFeature;  // frameStage at FrameOrder.Surface, texture impostorSurface
export const ImpostorColor: SpriteFeature;    // colorSource, texture impostorColor
export type ImpostorShade = (albedo: Node<'vec3'>, normal: Node<'vec3'>, towardsSun: Node<'vec3'>) => Node<'vec3'>;
export function impostorLight(options?: {shade?: ImpostorShade}): SpriteFeature; // name 'impostorLight'
export const ImpostorLight: SpriteFeature;    // impostorLight(), the same object every time
export const ImpostorSpriteKind: SpriteKind;  // features as in spec §3.2; without ImpostorHull until Task 8
```

Algorithm the signatures leave open, for a fragment with the ray `P + t · D`, `P` the interpolated quad point, `D = normalize(P · e.w − e.xyz)` with `e = flat(eye)`, `n_k, r_k, u_k` the basis of picture `k`:

```
plane    t_k = −dot(P, n_k) / dot(D, n_k)                     where the ray meets the plane of picture k
surface  s_k = surface at picture(k, P + t_k · D), at the level      a_k = s_k.a, h_k = 2 · s_k.b / a_k − 1
depth    t_k = (h_k − dot(P, n_k)) / dot(D, n_k)
shared   t   = Σ(w_k · a_k · t_k) / (Σ(w_k · a_k) + 0.1)
at[k]    = picture(k, P + t · D)
picture(k, X) = (cell_k + 0.5 + clamp((dot(X, r_k), −dot(X, u_k)), ±33/32) · 0.5 · 15/16) / views
normal   = normalize(R_y(yaw) · Σ w_k · a'_k · (r_k · x + u_k · y + n_k · √(1 − x² − y²))),  (x, y) = (2 · rg − a') / a'  at at[k]
```

`ctx.sample(name, uv)` answers a texture node; `.level(level)` on it keeps following the texture the material binds. `ImpostorColor` answers `vec4(c.rgb / c.a, c.a < threshold ? 0 : 1)`, the threshold `materialAlphaTest` ±0.2 by interleaved gradient noise on `screenCoordinate`. Where `impostor.at` is missing it reads at the plane hits. `ImpostorLight` returns the colour unchanged where `impostor.normal` is missing.

- [ ] **Step 1: Write the failing specs**
  - `a flat surface reads every picture where the ray meets its plane`: with `h = 0` in all three, `at` equals the plane hits.
  - `one shared distance`: two pictures without coverage, one at `h = 0.5`, weight 0.4 → `t` is `0.4 · t_k / 0.5`.
  - `a lookup stays within the margin of its cell`, for a quad point of `(1.4, 1.4)`.
  - `the colour is divided by its coverage, and its alpha is 0 or 1`; `no coverage gives no NaN`.
  - `without a surface the colour is blended at the planes and stays unlit`.
  - `the light of a normal towards the sun is sun plus ambient, away from it the ambient alone`; `shade takes its place`; `impostorLight() answers the same feature`; `refuses options that are no object and a shade that is no function`.
  - `the kind builds a graph with all textures, without the surface, and with none`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** `ImpostorLight` default: `albedo · (mix(ground, sky, normal.y · 0.5 + 0.5) + sunColor · max(dot(n, sun), 0))`. `impostorSun` is homogeneous; a point light is taken from the position of the sprite.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(sprites): blend and light the pictures of an impostor`

### Task 4: The bake

Spec §3.1, §4.1, §5.

**Files:** Create `ImpostorSheet.ts`, `bakeImpostor.ts` in `src/sprites/impostor/`, specs beside them.

**Interfaces:**
- Consumes: Task 1; the uniform names of Task 2.
- Produces: `bakeImpostor()`, `BakeImpostorOptions`, `ImpostorSheet`, `ImpostorSpriteOptions` as in spec §3.1. `sheet.options` is frozen: `{textures: {impostorColor, impostorSurface}, uniforms: {impostorSheet: [views, cellSize, radius, 0], impostorCenter: [x, y, z]}, alphaTest: 0.5}`. `@internal sheet.alpha: Uint8Array`, the coverage of the sheet from the top row down, for Task 7.

Decided by the spike, so keep it: one scene of clones, one `OrthographicCamera(0, views, 0, −views, −1, 1)`, clone `(i, j)` centred at `(i + 0.5, −(j + 0.5))`, scaled by `(15/16) / (2 · radius)`, turned by the matrix with the rows `right, up, d`. Output names `output` and `surface`, both cleared to 0 with alpha 0 through `setClearColor()` of the `mrt()`. `depth = positionView.z / (15/16) + 0.5`. Working target `{count: 2, samples: 4}`; the sheet a second target `{count: 2, depthBuffer: false, generateMipmaps: true}`, trilinear, `SRGBColorSpace` on the colour texture of both; `initRenderTarget()`, then `copyTextureToTexture()` per texture, then dispose the working target.

- [ ] **Step 1: Write the failing specs**, with a stub renderer that records its calls and answers pixels
  - `refuses …`, one case each, message in full: `views` 3, 25, 12.5; `cellSize` 100, 16, 1024; options that are no object; an object that is no `Object3D`; without a visible mesh; with a `SkinnedMesh`; with an empty or infinite bounding sphere; a renderer that is not initialized; a sheet above the texture limit. Nothing is rendered in any of them.
  - `frames the visible content`: a hidden child far away does not change `center` and `radius`; the radius is the farthest vertex from the centre, not the half diagonal of the box.
  - `leaves the object alone`: parent, matrices, materials and `userData` are the same afterwards.
  - `gives the renderer back before the first await`: the state is restored when `bakeImpostor()` has returned its promise; also when `render()` throws and when the read-back rejects, and both targets are disposed then.
  - `turns the rows of WebGL 2 around`: the same picture from both row orders gives the same `alpha`.
  - `dispose() disposes the textures once`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(sprites): bake a three.js object into an impostor sheet`

### Task 5: The impostor in real browsers

Spec §1, §9.

**Files:** Create `packages/twopoint5d-testing/test/sprites-impostor.test.js`. It imports the library's public API, so export everything of Tasks 2 to 4 in this task, and commit it together with Task 6.

**Interfaces — Produces:** in the test file `makeBox()` (faces in six colours, 1 × 1.6 × 0.7) and `makeTree()` (a leaning trunk, 11 thin arched fronds), and `overlap(a, b)`, the share of covered pixels two pictures have in common.

- [ ] **Step 1: Write the tests**, target 256 × 256, camera 8 radii off unless said otherwise
  - `shows the face the camera looks at` from 12 directions, on cells and between them.
  - `covers what the mesh covers`: the tree from azimuth/elevation 20/3, 77/12, 140/25, 215/40, 300/55, 10/70, 100/84, 0/90: each overlap at least 0.7, the mean at least 0.82.
  - `does not pop`: 49 pictures of an orbit, 0.01 rad apart at 0.5 rad: the largest change at most twice the median.
  - `a yaw turns picture and light`: yaw 90° and the camera turned along give the same picture, with the sun turned along the same light.
  - `its normals are those of the mesh`: through a `shade` that answers the normal, median angle below 3°.
  - `an object with nested transforms, its origin at its foot, a hidden child and an alpha-tested map` stands where the mesh stands.
  - `an orthographic camera`; `a moved, turned and evenly scaled mesh`; `a target half the size picks the next level`.
  - `an eye at the zenith, below the ground and inside the sphere`: no page error, and from inside no colour beyond the box of the projected sphere.
  - `SpritePicker hits the trunk and misses the empty corner`.
  - `a display that renders during a bake` draws its own scene, unchanged.
- [ ] **Step 2: Build and run under all launchers**

Run: `pnpm build:twopoint5d && pnpm --filter @spearwolf/twopoint5d-testing test -- --files test/sprites-impostor.test.js`
Expected: every case passes under WebGPU and WebGL 2.

- [ ] **Step 3: Fix what fails in the task that owns it, with a spec there first.** Go on with Task 6 before the commit.

### Task 6: The palms, the constants, and the guide

Spec §4.4, §8.2, §10.

**Files:**
- Create: `apps/lookbook/assets-src/palm-grove/generate.mjs`, `blender_palms.py`; output `apps/lookbook/public/assets/palm-grove/palms.glb`; register the demo in `assets-src/build.mjs`, document it in `assets-src/README.md`. Model: `camera-rig-two-rooms/`.
- Create: `packages/twopoint5d/catalog/sprites/impostors.md`, figures under `packages/twopoint5d/docs/images/sprites/`
- Modify: `src/sprites/public-api.ts`, `docs/sprites.md`, `catalog/sprite-features/table-frame.md`, `skills/using-twopoint5d/`, `CHANGELOG.md`, `docs/architecture.md` (`sprites/`)

**Interfaces — Produces:** `palms.glb` with the top-level nodes `palm_tall`, `palm_young`, `palm_pair`, each with its foot at its origin, 3 000 to 5 000 triangles, in metres, seeded.

- [ ] **Step 1: Model the palms** (spec §8.1: date palms, painted strokes in the albedo, a darker heart of the crown). Load the `asset-creation` skill. Look at a render from the side, from 45° and from above before going on.
- [ ] **Step 2: Set the constants on them.** On a throwaway page in the scratchpad, for each palm: the consensus constant 0.05, 0.1, 0.2; the spread ±0.1, ±0.2, ±0.3; the factor that raises the alpha with the level, against the coverage of level 0 at heights of 64, 32 and 16 px. Keep the values with the best overlap among those whose largest step is at most twice the median. Write them into the code and into §4.4.
- [ ] **Step 3: Write the guide part** "Impostors: a 3D object as a sprite" in `docs/sprites.md`: scenario and recipe first, the options, the limits (6 radii, memory table, opaque only), the forest recipe with chunks. Uniforms are set through `setUniform()`, with the reason. Code blocks are `ts check`. Catalog entry, skill row, changelog.
- [ ] **Step 4: Run** `pnpm build && pnpm typecheck && pnpm test:scripts`. Expected: pass; the catalog test finds every export claimed.
- [ ] **Step 5: Commit** two commits after one gate: `feat(lookbook): model the palms of the palm grove`, then `feat(sprites): add octahedral impostors` with Task 5.

---

## Phase B: the cut

### Task 7: The cut on the CPU

Spec §2.3, §4.3.

**Files:** Create `src/sprites/impostor/cutHull.ts` with spec; modify `bakeImpostor.ts`, `ImpostorSheet.ts`.

**Interfaces — Produces:**

```ts
export const HULL_BANDS = 8;
export const HULL_TEXELS = HULL_BANDS + 2; // nine lines and the rectangle
/** mask: size × size, row 0 at the top, non-zero where covered. Writes HULL_TEXELS · 4 floats into out at offset, in [−1, 1], y up. */
export function cutHull(mask: Uint8Array, size: number, out: Float32Array, offset: number): void;
export function cutImpostorHulls(alpha: Uint8Array, views: number, cellSize: number): Float32Array; // HULL_TEXELS × 2(views − 1)² texels
```

`sheet.options.textures` gains `impostorHull`: a float RGBA `DataTexture`, nearest, `HULL_TEXELS` wide, one row per `triangleIndex()`. Lines from the top: `(y, left, right, 0)`; the last texel `(top, left, right, bottom)`.

`cutHull()`: rows with their leftmost and rightmost cell; the nine lines by dynamic programming over the area of at most eight rectangles; then single lines moved by 1 to 3 rows while the area of the strip shrinks; an end goes inwards as far as both edges of every row of its two bands allow. `cutImpostorHulls()`: pictures shrunk to 64 × 64 by "any texel set", their outline points carried as `X = a · r_k + b · u_k` onto `(X · right, −X · up)` of the quad, for 7 directions per triangle and 45 for the 18 triangles around the zenith, the mask grown by one.

- [ ] **Step 1: Write the failing specs**
  - `covers every set cell`, checked at both edges of each row: 200 seeded blobs, a one-cell diagonal, a full mask, a single cell, a cross, a trunk with a crown.
  - `is never larger than the tight rectangle`.
  - `an empty mask gives a strip without area and no NaN`.
  - `the lines run from the top to the bottom, never back`.
  - `the fixture palm`: a seeded point palm as in spec §2.3, 12 views: mean area between 0.44 and 0.52 of the square.
  - `no point of the palm leaves the cut` from 200 seeded directions, the camera far away and 6 radii off.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** The hull texture belongs to the sheet and goes with its `dispose()`.
- [ ] **Step 4: Run, expect PASS.** Measure the time for a 12 × 128 sheet in Node and write it into §4.3. Above 150 ms, work from outlines with fewer points before anything else.
- [ ] **Step 5: Commit** — `feat(sprites): cut the pictures of an impostor into strips of eight bands`

### Task 8: The strip in the shader

Spec §2.3, §2.4, §3.2.

**Files:** Create `src/sprites/impostor/ImpostorHull.ts` with spec; modify `impostorKind.ts` (base `gridBase({columns: 1, rows: 8})`, the feature), `public-api.ts`, guide, catalog, `CHANGELOG.md`, `sprites-impostor.test.js`.

**Interfaces — Produces:** `ImpostorHull`, name `impostorHull`, requires `impostorView`. Its `frameStage` at `FrameOrder.Hull` replaces `impostor.quad`; its `local` at `LocalOrder.Slice` answers `vec3(quad · 0.5, z)`.

Line `l = round(v · 8)`, side `u`. At a `height` of 32 px or more the texel `l`: `(mix(left, right, u), y)`. Below, the last texel: `(mix(left, right, u), l < 8 ? top : bottom)`. One fetch, through `texCoordsFromIndex()` as `TableFrame` reads its table.

- [ ] **Step 1: Write the failing spec**: each line and side lands on its texel; below 32 px the inner lines lie on the top; `checkKind` refuses another base and each of `QuadSize`, `Shear`, `Rotation`, `Anchor`, `Flip`, `NineSlice`, with a message that names the fix.
- [ ] **Step 2: Run, expect FAIL. Step 3: Implement. Step 4: Run, expect PASS.**
- [ ] **Step 5: Extend the browser test**: `the cut changes no pixel`, the tree from the eight directions with `impostorHull` set and unset; `nor does the far cut`, at 40, 33, 31 and 12 px; `the strip is watertight`, a solid box rolled by 17° shows no hole; `the strip covers at most 0.55 of the square`, counted through a pass that paints every fragment.
- [ ] **Step 6: Commit** — `feat(sprites): draw an impostor as a strip cut to its content`

### Task 9: Measure (decision gate)

Spec §7 phase B. No library code unless a saving wins.

- [ ] **Step 1: Measure** on a throwaway page, `trackTimestamp: true`, the palms of Task 6, 10 000 sprites, 1920 × 1080, two views: low between the trunks and 45° from above. GPU time, median of 200 frames, on the GPU of this machine and, where reachable, an integrated or mobile one: square; tight rectangle; strip; strip with a far cut at 16, 32, 64 px; strip with a `Discard` before the normals; strip without the depth correction below 32 px.
- [ ] **Step 2: Decide**
  - The strip beats the tight rectangle in both views → keep it, with the far cut that won.
  - It does not → **stop** and bring the table to the human: spec §7 says the rectangle stays and the strip goes.
  - A saving that gains more than 5 % goes in, with a spec and the overlap test still passing. A `Discard` needs an `Fn()`, whose body the 100 % coverage has to reach; if it cannot, name that in the report instead of lowering the threshold.
- [ ] **Step 3: Write the table into the spec** (§2.3, §2.4), with the machine and the date. Put the measured area of the palms beside the model's.
- [ ] **Step 4: Commit** — `docs(proposals): measure the strips of the octahedral impostors`

---

## Phase C: shadow and demo

### Task 10: `ImpostorShadowPass`

Spec §3.4.

**Files:** Create `src/sprites/impostor/ImpostorShadowPass.ts` with spec; modify `passes/LightFacingPlacement.ts`, `passes/MirroredBillboardPlacement.ts` (`checkKind`), `public-api.ts`, guide "Passes", catalog, skill, `CHANGELOG.md`, `sprites-impostor.test.js`.

**Interfaces — Produces:** `ImpostorLightView`, frame slot, `impostorFrame(ctx, uniform('shadowLight'))`, requires `planarShadow`; `ImpostorShadowPass = definePass({...ShadowPass, features: [ImpostorLightView, PlanarShadow, ShadowMask], without: ['impostorView', 'impostorLight']})`.

- [ ] **Step 1: Write the failing spec**: the pass folds over `ImpostorSpriteKind` and over a kind with `Tint`; its eye is the light, as a direction and as a point; `ShadowPass` on an impostor kind throws and names `ImpostorShadowPass`; `BillboardReflectionPass` throws and names `ReflectionPass`.
- [ ] **Step 2: Run, expect FAIL. Step 3: Implement. Step 4: Run, expect PASS.** The level of the shadow comes from the camera, as the sprite's does.
- [ ] **Step 5: Browser test**: `the shadow is the one of the mesh`, overlap at least 0.75 with the mesh flattened by the same projection, light at 35° and 70°; `it does not change when the camera moves`, two cameras, compared on the ground.
- [ ] **Step 6: Commit** — `feat(sprites): throw the shadow of an impostor as the light sees it`

### Task 11: The art of the grove

Spec §8.1, §8.2.

**Files:** Extend `apps/lookbook/assets-src/palm-grove/` and its README section; output `dish.glb`, `sand.webp` (tiling, at most 1024²), `sky.webp` (at most 4096 × 2048) in `public/assets/palm-grove/`; curated sources under `raw/` with their `source.json`.

- [ ] **Step 1: Make them** with the `asset-creation` skill, in the look of §8.1: visible strokes, warm sand against violet shade, dust in low light, no sea, no beach. The dish: half sunk, rusted ribs with gaps a trunk fits through, about 14 m across.
- [ ] **Step 2: Check**: `sand.webp` tiled 3 × 3 shows no seam; the sky closes at its left and right edge; everything together below 3 MB.
- [ ] **Step 3: Show the human** one still of dish, sand, sky and the three palms, and wait for a yes before Task 12.
- [ ] **Step 4: Commit** — `feat(lookbook): paint the sand, the sky and the dish of the palm grove`

### Task 12: The grove

Spec §4.5, §8.3.

**Files:** Create in `apps/lookbook/src/demos/palm-grove/`: `scatter.ts`, `nearPalms.ts` (both with specs, both listed in `coverage.include` of `vitest.config.ts`), `palmShade.ts`, `Grove.ts`, `GroundShade.ts`; `src/pages/lookbook/demos/palm-grove.astro`.

**Interfaces — Produces:**

```ts
export interface PalmPlace {x: number; z: number; yaw: number; scale: number; growth: 0 | 1 | 2}
export function scatterPalms(options: {count: number; radius: number; minDistance: number; clearings: {x: number; z: number; r: number}[]; seed: number}): PalmPlace[];
export function chunkPalms(places: PalmPlace[], size: number): Map<string, PalmPlace[]>;   // key 'cx,cz,growth'
/** The distance below which a texel of the sheet covers more than `zoom` device pixels. */
export function meshDistance(o: {radius: number; cellSize: number; fov: number; height: number; zoom: number}): number;
export const palmShade: ImpostorShade;   // three soft steps, for the sprites and for the meshes
```

- [ ] **Step 1: Write the failing specs**: the same seed gives the same grove; no two palms closer than `minDistance`, none in a clearing; density falls towards the rim; every palm is in exactly one chunk; `meshDistance` for radius 5, cell 128, fov 40°, height 1080, zoom 1.5 is 82.4 ± 0.2 — `2 · radius / (cellSize · 15/16) · (height / 2) / tan(fov / 2) / zoom` —, and never below 6 radii.
- [ ] **Step 2: Run, expect FAIL. Step 3: Implement. Step 4: Run, expect PASS.**
- [ ] **Step 5: Build the scene** (spec §8.3): chunks of one `FeatureSpritesMaterial` per growth, `frustumCulled = true` and a `geometry.boundingSphere` each; near palms hidden through `Visible` and drawn as `InstancedMesh`, switched only when the camera has moved 1 m; `GroundShade` with `MaxEquation`, redrawn only when the sun moves; sway of the crowns as a mesh stage; the flight at the start, ended by any input; `prefers-reduced-motion` without flight and sway. Loading, errors and release after `apps/lookbook/README.md`, "Adding a demo".
- [ ] **Step 6: Hold the budget of meshes.** At cell 128 the hand-over lies some 80 m out, so a dense grove could end up as meshes for the most part, which defeats the demo. Count them over the whole flight: at most 150 at a time. Above that, bake at 256 where the device has the memory (three sheets, 300 MB), else thin out the foreground; do not raise the zoom above 2. Write the numbers into spec §8.3.
- [ ] **Step 7: Look at it** at 1440 × 900 and 390 × 844, under WebGPU and with `navigator.gpu` removed: start, between the trunks, from above, at the swap distance. No palm pops, no light step between mesh and impostor, shadows meet their trunks, no console error. Fix before going on.
- [ ] **Step 8: Commit** — `feat(lookbook): grow the palm grove`

### Task 13: The panel, the diagnostics, the card

Spec §8.4.

**Files:** Modify `palm-grove.astro`, `Grove.ts`; create `src/demos/palm-grove/diagnostics.ts`, `_palm-grove.json`, `public/images/demo-preview/palm-grove.webp`; add `demos: [palm-grove]` to the catalog entry.

- [ ] **Step 1: Build the controls** of §8.4 with lil-gui. "draw as" switches `impostorHull` between the cut, a texture with the tight rectangles and the full square. Overdraw is a material of its own, additive, with a ramp from ink over violet to pale yellow. The sheet view marks the three cells of the palm under the pointer, found with `viewTriangle()`'s maths.
- [ ] **Step 2: Write the line of numbers**: palms, triangles, shaded area in screens, GPU time or "not reported". Every number is read from the renderer or counted, none typed in.
- [ ] **Step 3: Metadata and preview**: `pnpm lookbook:generate-previews --only=palm-grove`.
- [ ] **Step 4: Look at every control** once, under both renderers; baking again twenty times in a row does not grow the textures of `renderer.info.memory`.
- [ ] **Step 5: Run** `pnpm test:scripts && pnpm build`. **Step 6: Commit** — `feat(lookbook): show the cut, the overdraw and the sheet of the palm grove`

---

## Phase D: ordinary sprites

### Task 14: `FrameHull`

Spec §3.5.

**Files:** Create `src/sprites/features/FrameHull.ts` with spec, `packages/twopoint5d-testing/test/sprites-frame-hull.test.js`; modify `features/TableFrame.ts`, `SpriteFeature.ts` (`SpriteFrameNodes.entry?: Node<'float'>`, the entry of the table the frame came from), `public-api.ts`, guide, a catalog entry `sprite-features/frame-hull.md`, skill, `CHANGELOG.md`.

**Interfaces:**
- Consumes: `cutHull()`, `HULL_TEXELS`.
- Produces: `bakeFrameHulls(table: FrameTable, image: CanvasImageSource | {data: Uint8ClampedArray; width: number; height: number}): DataTexture`, the caller's; `FrameHull`, texture `frameHulls` with `needsImage`, `local` at `LocalOrder.Slice`, `uv` at `UvOrder.Slice`, `checkKind` for the base and for `TableFrame`.

- [ ] **Step 1: Write the failing specs**: the entry of `tableFrame()` with and without views; a frame whose alpha is a triangle gets a strip around it; a turned frame and a trimmed one (the cut on the untrimmed sprite, the uv back within the frame); refusals; `bakeFrameHulls()` refuses an image smaller than its frames.
- [ ] **Step 2: Run, expect FAIL. Step 3: Implement. Step 4: Run, expect PASS.**
- [ ] **Step 5: Browser test**: the same picture with and without `FrameHull`, plain, turned, trimmed, blended at `fade` 0.5, with less area. Then the plants of `swaying-grass` through `TableFrame` and `FrameHull` on a scratch page: the same picture. Change the demo only if its graph stays as readable as it is.
- [ ] **Step 6: Commit** — `feat(sprites): cut ordinary sprites to the content of their frames`

### Task 15: Catch up

- [ ] **Step 1: The proposal**: status `implemented`, linking guide, tests and demo; the list of deviations under the status line; phases and tests as built. The row of `sprite-and-texture-roadmap.md` §5 and its §3.1 say "built".
- [ ] **Step 2: Check the measures of §1** one by one and write the numbers behind them.
- [ ] **Step 3: Remove this plan**, once nothing in it is missing from the proposal.
- [ ] **Step 4: Commit** — `docs(proposals): catch octahedral-impostors up with the build`
