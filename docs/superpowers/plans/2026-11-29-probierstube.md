# The Probierstube (`/try`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new page `/try` on the site in `apps/lookbook`. A visitor drops asset files onto it, or picks them with a file input, and sees them running in one live renderer, set up through a lil-gui panel. Beside the scene, a code panel shows the TypeScript that builds the same scene with the visitor's settings and links to the catalog entries it uses. Nothing leaves the browser.

**Architecture:** The page has two layers.

- **Pure modules under `apps/lookbook/src/try/`**, held by Vitest specs:
  - `classifyDrop.ts` decides what was dropped.
  - `guessGrid.ts` guesses the frame size of a sheet.
  - `palette.ts` finds a palette and makes rows to swap to.
  - `settings.ts` holds the views and settings that fit an input.
  - `tryCode.ts` writes the code panel. Its output is pinned to golden files under `src/try/code-samples/`, which `astro check` type-checks against the built library and Biome lints.
- **Browser modules**, verified in a browser like the demos:
  - `readDrop.ts` turns `File`s into what the pure modules read.
  - `scenes/*.ts` builds one scene per view behind one interface.
  - `tryPage.ts` wires drop, GUI, scene, and code panel to one `Display` that lives as long as the page.

One library change comes first: a `StageArt` `files` source also takes `File`s. A layer's name, depth, frames and pivot come from its file name (`window@600.png`, `motes-1.png`, `coral.pivot.png`). A `blob:` URL carries no file name.

**Tech Stack:** Astro 7.4 (`SiteLayout.astro`, content collection `catalog`), three.js WebGPU through `@spearwolf/twopoint5d`, lil-gui 0.21, Tailwind 4, Vitest (lookbook specs, `node` environment), Playwright through the MCP browser for the checks in a browser.

**Spec:** `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md`, section "3. The Probierstube (`/try`)". Also read: the route table in section 2, "Anti-goals" (no upload), "Constraints" (GPU contexts, demo art quality), "Left to the builder" (UI layout, grid heuristics, shape of the generated code).

## Global Constraints

- Route `/try/` exactly: `apps/lookbook/src/pages/try.astro`. It is not under `pages/lookbook/demos/`, because that folder demands a `_<id>.json` and a preview `.webp`. The route is a contract from the launch on (spec §2).
- **No file leaves the browser.** No `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` or form post carries a dropped file or anything read from it. Nothing is stored: no `localStorage`, no IndexedDB, no Cache API (spec §3, "Anti-goals"). Files are read through `File.text()`, `createImageBitmap(file)` and `URL.createObjectURL(file)`. Every object URL is revoked when its drop is replaced.
- One live renderer on the page: one `Display` on one `<canvas>`, created once. A new drop or a settings change rebuilds the scene, never the `Display` (spec "Constraints", GPU contexts).
- The formats read at launch are the spec's five. The views are the spec's four (`sprite`, `billboard`, `parallax`, `tile-grid`), offered where they fit. The GUI holds pixel zoom, placement, animation speed, and a palette swap where one applies.
- Copy for refusals is fixed in `classifyDrop.ts` (Task 2). Tiled and LDtk get "coming", with no date.
- Every URL the page builds goes through `makeUrl()`/`assetsUrl()` of `src/demos/utils/`. No quoted `/lookbook` and no `import.meta.env.BASE_URL` appear in any `.astro` or `.ts` under `src/`, generated code and code samples included (`scripts/lookbook/siteBase.test.mjs`).
- No `view-transition-name: lb-…` of its own (`scripts/lookbook/navViewTransitions.test.mjs`).
- Library rules hold for Task 1 (AGENTS.md): error messages through `describeValue()`; a new or changed feature changes its guide section, its catalog entry and `CHANGELOG.md` `## [Unreleased]` in the same commit; ECMAScript `#private` members.
- Code, comments and docs in English; Conventional Commits. `pnpm run ci` passes before every commit.

## Review Focus

1. **An atlas JSON without its image, or with two PNGs beside it.**
   - When `meta.image` names a PNG the drop does not hold, the drop gets the refusal that names that file.
   - When the JSON sits beside several PNGs, the PNG whose name matches `meta.image` is taken.
   - When the JSON sits beside several PNGs and none matches, the drop is refused.
   - Pinned in Task 2.
2. **A drop or setting replaces the scene and frees the old one.** Twenty drops in a row leave `renderer.info.memory.textures` where one drop leaves it, revoke every object URL of the earlier drops, and keep one `<canvas>`. A setting changed while the previous build is still loading never shows the stale build. Pinned in Task 5, Step 6.
3. **A broken file keeps the page usable.** A `.png` that does not decode, a `.json` that is no JSON, or an image larger than the renderer's maximum texture size gives a plain message, and the previous scene keeps running. Pinned in Task 2 (JSON) and Task 5, Step 6 (decode, size).
4. **An atlas without animations.**
   - An Aseprite export without tags plays all of its frames.
   - A TexturePacker atlas without numbered frame names shows a frame picker instead of an animation list.
   - Pinned in Task 4 (`defaultSettings`) and Task 5, Step 6.
5. **Phone width.** At 375 px the page has no horizontal scroll: `document.scrollingElement.scrollWidth === innerWidth`. The code panel scrolls inside itself. The drop zone has a visible file button, since a phone cannot drag. Pinned in Task 5, Step 6.

---

### Task 1: `StageArt` reads `File`s as layer files

**Files:**
- Modify: `packages/twopoint5d/src/stage-art/artOptions.ts:20-29,165-181` (the `files` type, its shape check and the hint)
- Modify: `packages/twopoint5d/src/stage-art/loadLayerFiles.ts:80-130,170-180` (read a `File` without `fetch`, name it by `file.name`)
- Test: `packages/twopoint5d/src/stage-art/StageArt.spec.ts`, `packages/twopoint5d/src/stage-art/artSources.spec.ts`
- Docs: `packages/twopoint5d/docs/stage-art.md` (scenario "A scene out of layer PNGs" and the reference "Sources"), `packages/twopoint5d/catalog/stage-art/stage-art.md` (a variant or a line in the lead), `packages/twopoint5d/CHANGELOG.md` (`## [Unreleased]`, `### Added`)

**Interfaces:**
- Produces: `StageArtSource` member `{readonly files: readonly (string | File)[]; readonly baseUrl?: string}`.
  - A `File` is read directly, through `createImageBitmap(file)`, never fetched.
  - Its frame name is `frameNameOfFile(file.name)`, so `wall@240.png`, `motes-1.png` and `coral.pivot.png` keep their meaning.
  - `baseUrl` applies to the strings only.
  - Messages name a `File` by its `name`, through `describeValue()`.
  - Task 7 relies on this.

- [ ] **Step 1: Write the failing specs**
  - In `StageArt.spec.ts`, beside the shape tests at `:230`: `{files: [new File([''], 'a.png')]}` is accepted as shape `'files'`, and a list that mixes a string and a `File` is accepted too. `{files: [new Blob([''])]}` is refused, with the existing source hint extended by "or File".
  - A load spec in `StageArt.spec.ts`, with `fetch` and `createImageBitmap` stubbed as its existing load tests stub them: a `File` entry makes no `fetch` call. Its layer is named `wall` at depth 240 for `new File([…], 'wall@240.png')`. `readLayerFiles()` (`artSources.spec.ts:468`) keeps taking names, so the loader hands it `layerFileName()` of each entry.
- [ ] **Step 2: Run them to see them fail**: `pnpm nx test twopoint5d -- src/stage-art/StageArt.spec.ts`. Expected: FAIL on the new cases.
- [ ] **Step 3: Implement** the type, the shape check (`isStringList` becomes a check for strings or `File`s, guarded by `typeof File !== 'undefined'`), and the loader branch. One helper `layerFileName(entry: string | File): string` feeds both `frameNameOfFile` call sites (`loadLayerFiles.ts:125,176`).
- [ ] **Step 4: Run them to see them pass**, then `pnpm nx test twopoint5d -- src/stage-art/` whole.
- [ ] **Step 5: Docs.** The guide's layer-PNG scenario gets a short paragraph and a `ts check` block: a drop handler that hands `event.dataTransfer.files` to `new StageArt({files: [...files]}, …)`. The reference "Sources" names the `File` entry. The catalog entry says that a drop zone needs no server. The changelog line goes under `### Added`.
- [ ] **Step 6: Gate and commit**: `pnpm run ci`, then `git commit -m "feat(stage-art): read dropped File objects as layer files, named by their file names"`.

### Task 2: What a drop holds — `classifyDrop()`

**Files:**
- Create: `apps/lookbook/src/try/classifyDrop.ts`, `apps/lookbook/src/try/classifyDrop.spec.ts`
- Modify: `apps/lookbook/vitest.config.ts:22-37` (add each new `src/try/*.ts` that has a spec to `coverage.include`, here and in Tasks 3–4)

**Interfaces:**
- Produces, from `classifyDrop.ts`:

```ts
export interface DroppedImage {name: string; width: number; height: number}
export interface DroppedFile {name: string; image?: DroppedImage; json?: unknown; jsonError?: string}
export type TryInput =
  | {kind: 'image'; image: DroppedImage}
  | {kind: 'aseprite'; image: DroppedImage; json: AsepriteJsonData; tags: string[]}
  | {kind: 'aseprite-layers'; image: DroppedImage; json: AsepriteJsonData; layers: string[]}
  | {kind: 'texturepacker'; image: DroppedImage; json: TexturePackerJsonData; sequences: string[]; frames: string[]}
  | {kind: 'layer-files'; images: DroppedImage[]};
export interface TryRefusal {kind: 'refused'; message: string}
export const READS: string;
export function classifyDrop(files: readonly DroppedFile[]): TryInput | TryRefusal;
```

  - `AsepriteJsonData` and `TexturePackerJsonData` are the library's exported types. Check their names in `packages/twopoint5d/src/texture/public-api.ts` and use what is there.
  - `sequences` are the frame-name stems with two or more numbered frames (`run-1`, `run-2` → `run`), in first-seen order.
  - `frames` are all frame names.

**Rules, in this order:**

1. A file named `*.tmx`, `*.tsx`, `*.tmj`, `*.tsj`, `*.ldtk` or `*.ldtkl`, or a JSON with a `tiledversion` key or a `__header__.app` of `"LDtk"`, gives the message `"Tiled and LDtk maps are coming. " + READS`.
2. A file that is neither an image (`.png`, `.webp`, `.jpg`, `.jpeg`) nor `.json` gives `` `${name} is no image or JSON. ` + READS ``.
3. A JSON whose `jsonError` is set gives `` `${name} is no valid JSON: ${jsonError}` ``.
4. More than one atlas JSON gives `"Drop one atlas at a time: its JSON and its image."`.
5. One JSON with `frames` and `meta`:
   - it is **Aseprite** when `meta.app` matches `/aseprite/i`, and **Aseprite split by layers** when, in addition, `meta.layers` is non-empty and every frame name ends in `#<digits>` after a layer name of `meta.layers`;
   - otherwise it is **TexturePacker**, whatever `meta.app` says (the lookbook's own generators write none, free-tex-packer writes its own).

   Its image is the dropped image whose name equals the base name of `meta.image`, or the only dropped image when `meta.image` is absent. Otherwise the drop gets `` `${json} names the image ${meta.image}; drop it together with the JSON.` ``.
6. A JSON without `frames` gives `` `${name} is no Aseprite or TexturePacker JSON. ` + READS ``.
7. One image and no JSON is `image`.
8. Two or more images, no JSON, all of one size, is `layer-files`. Images of different sizes give `` `Layered art wants full-canvas images of one size: ${a} is ${w}×${h}, ${b} is ${w2}×${h2}.` ``.
9. An empty drop gives `READS`.

`READS` is exactly: `"This page reads a sprite sheet or a single image (one PNG), an Aseprite export (JSON and PNG, also split by layers), a TexturePacker atlas (JSON and PNG) and layered art (several full-canvas PNGs)."`

- [ ] **Step 1: Write the failing spec.** One `it` per rule above, each asserting the exact `kind` and, for a refusal, the exact `message`.
  - Fixtures are inline objects shaped like the real files: `meta.app` `"https://www.aseprite.org/"` with `frameTags` (as in `public/assets/platformer/fighter.json`), `meta.layers` with names `ground#0` (as in `stage-art-depth/drowned-platform.json`), and a hash `frames` without `meta.app` (as in `platformer/tiles.json`).
  - Also: `it('takes the image meta.image names out of several')`, and `it('lists the sequences of numbered frame names')`. For the second, `['ship-1', 'ship-2', 'boom']` gives `sequences: ['ship']`.
- [ ] **Step 2: Run it to see it fail**: `pnpm nx test lookbook -- src/try/classifyDrop.spec.ts`.
- [ ] **Step 3: Implement.** Pure: no DOM, no library runtime import (`import type` only).
- [ ] **Step 4: Run it to see it pass.**
- [ ] **Step 5: Commit**: `feat(lookbook): tell what a drop on the Probierstube holds`.

### Task 3: Guessing a grid, finding a palette

**Files:**
- Create: `apps/lookbook/src/try/guessGrid.ts`, `apps/lookbook/src/try/guessGrid.spec.ts`, `apps/lookbook/src/try/palette.ts`, `apps/lookbook/src/try/palette.spec.ts`

**Interfaces:**
- Produces:

```ts
export interface GridGuess {tileWidth: number; tileHeight: number; margin: number; spacing: number; source: 'file-name' | 'gutters' | 'strip' | 'common-size' | 'whole'}
export function guessGrid(image: {name: string; width: number; height: number; emptyColumns?: readonly boolean[]; emptyRows?: readonly boolean[]}): GridGuess;
export function extractPalette(rgba: Uint8ClampedArray, maxColors?: number): number[] | undefined; // 0xRRGGBB in first-seen order, alpha 0 skipped; undefined above maxColors (default 64)
export function paletteRows(colors: readonly number[], rows: number): {width: number; height: number; data: Uint8ClampedArray}; // RGBA, row 0 the colours, row k their hue turned by k·360/(rows+1) degrees
```

**`guessGrid` rules, first match wins:**

1. **Margin.** A margin is the run of empty columns at the left when it equals the run at the right, and likewise for rows. The smaller of the two runs is the margin. The rules below work on the image without it.
2. **`file-name`.** The last `<w>x<h>` in the name, when the name has no `@<n>x`, the size fits the image at least once, and `(inner − w) % (w + spacing) === 0` with spacing 0.
3. **`gutters`.** The non-empty runs between empty runs all have one width, and the empty runs between them all have one width. The tile is the non-empty run, the spacing is the empty run, on each axis that has such runs. An axis without runs takes the full inner size.
4. **`strip`.** The inner width is a multiple of the inner height, at least 2: square frames of the height. The same transposed.
5. **`common-size`.** The largest of `128, 96, 64, 48, 32, 24, 16` that divides both inner sides and gives at least two frames.
6. **`whole`.** The image itself.

- [ ] **Step 1: Write the failing specs** with these exact cases:
  - `{name: 'map2d-debug-tiles_4x256x256.png', width: 512, height: 512}` → `{tileWidth: 256, tileHeight: 256, margin: 0, spacing: 0, source: 'file-name'}`. The last match wins, not `4x256`.
  - `{name: 'sheet.png', width: 322, height: 66}` whose columns 0 and 321 and rows 0 and 65 are empty → `{64, 64, margin: 1, spacing: 0, 'strip'}`. This is the layout of `public/assets/nobinger-anim-sheet.png` (`textures.json:91-92`).
  - Four 16-wide runs with 2-wide gaps in 70 × 16 → `{16, 16, 0, 2, 'gutters'}`.
  - `{name: 'logo-1504x359@2x.png', width: 3008, height: 718}` → `'whole'`.
  - `{name: 'tiles.png', width: 96, height: 64}` → `{32, 32, 0, 0, 'common-size'}`.
  - `extractPalette` of a 2 × 2 image (red, red, transparent, blue) → `[0xff0000, 0x0000ff]`. Of 65 distinct colours with the default maximum → `undefined`.
  - `paletteRows([0xff0000], 3)` → width 1, height 4, row 2 (180°) = `[0, 255, 255, 255]`.
- [ ] **Step 2: Run to fail**, **Step 3: implement**, **Step 4: run to pass**: `pnpm nx test lookbook -- src/try/`.
- [ ] **Step 5: Commit**: `feat(lookbook): guess the grid of a sheet and the palette of its art`.

### Task 4: Settings and the code panel — `settings.ts`, `tryCode.ts`

**Files:**
- Create: `apps/lookbook/src/try/settings.ts`, `apps/lookbook/src/try/settings.spec.ts`, `apps/lookbook/src/try/tryCode.ts`, `apps/lookbook/src/try/tryCode.spec.ts`
- Create: `apps/lookbook/src/try/code-samples/{image-sprite,grid-sprite,grid-tile-grid,aseprite-sprite,aseprite-billboard,texturepacker-sprite,palette-sprite,aseprite-layers-parallax,layer-files-parallax}.ts`

**Interfaces:**
- Consumes: `TryInput` (Task 2), `GridGuess` (Task 3).
- Produces:

```ts
export type TryView = 'sprite' | 'billboard' | 'parallax' | 'tile-grid';
export interface TrySettings {
  view: TryView;
  pixelZoom: 0 | 1 | 2 | 3 | 4;           // display.pixelZoom; 0 = off
  speed: number;                           // animation speed factor, 0.25 … 4, default 1
  animation?: string;                      // tag or sequence; undefined = every frame
  frame?: string;                          // texturepacker without sequences: the frame shown
  placement: 'one' | 'row' | 'crowd';      // 1, 5 or 24 sprites; ignored by parallax and tile-grid
  grid?: {tileWidth: number; tileHeight: number; margin: number; spacing: number}; // image only; undefined = the whole image
  paletteRow: number;                      // 0 = the art as painted
  sway: number;                            // parallax: camera sway in artwork pixels, default 48
  scroll: number;                          // tile-grid: scroll speed in pixels per second, default 32
}
export function viewsFor(input: TryInput): TryView[];
export function defaultSettings(input: TryInput, guess?: GridGuess): TrySettings;

export const CATALOG_REFS: readonly string[];   // every '<topic>/<id>' tryCode can name
export function tryCode(input: TryInput, settings: TrySettings, palette?: readonly number[]): {code: string; refs: string[]};
```

`viewsFor`:
- `image` → `['sprite', 'billboard', 'tile-grid']`
- `aseprite` → `['sprite', 'billboard']`
- `texturepacker` → `['sprite', 'billboard']`
- `aseprite-layers` and `layer-files` → `['parallax']`

`defaultSettings` takes the first view, `pixelZoom` 2, `speed` 1 and `placement` `'one'`. Per input it also sets:
- `image`: `grid` from a guess other than `'whole'`, otherwise `undefined`.
- `aseprite`: `animation` is the first tag; with no tags it is `undefined`.
- `texturepacker`: `animation` is the first sequence. Without sequences it is `undefined` and `frame` is the first frame.

**The generated code** is one self-contained module, the shape the code samples fix:
- the imports from `@spearwolf/twopoint5d` and `three/webgpu`;
- the URLs of the visitor's files as constants, `const IMAGE_URL = '/assets/<name>';`, with a comment that says to serve the files there;
- `new Display(document.querySelector('canvas')!)` and `display.pixelZoom` as set;
- the textures through `TextureFactory` with `['nearest', 'srgb']`, the atlases through `AsepriteJson.parse()` or `TexturePackerJson.parse()`, the layered art through `new StageArt({files: [...]})` or `new StageArt({atlas, texture})`;
- the scene of the view, with the values of the settings written in.

It is the same sequence the scene builders of Tasks 5–8 run, with `fetch(url)` in place of `file.text()`.

`refs` maps, always including `display/display` and `textures/texture-factory`:
- `sprite` and `billboard` → `sprites/feature-sprites`; `billboard` adds `sprites/axis-billboards`;
- a `grid` → `textures/tile-sets` and `animation/frame-based-animations`;
- `aseprite` → `textures/aseprite-sheets`, `animation/frame-based-animations` and `sprite-features/animated-frames`;
- `texturepacker` → `textures/texturepacker-atlas` and `sprite-features/atlas-frame`;
- `paletteRow > 0` → `sprite-features/palette-swap` and `sprites/sprite-kinds`;
- `parallax` → `stage-art/stage-art`, `stages/projections` and `stages/stage-2d`;
- `tile-grid` → `tile-maps/tile-map` and `textures/tile-sets`.

`CATALOG_REFS` is their union. Every one of them exists today under `packages/twopoint5d/catalog/`.

- [ ] **Step 1: Write the sample files first.** One per file name listed above, written by hand as the code a reader should copy. Their fixtures are fixed:
  - `fighter.json`/`fighter.png`, tag `idle`, for `aseprite-*`
  - `spaceships.json`/`spaceships.png`, frame or sequence as `classifyDrop` finds it, for `texturepacker-sprite`
  - `nobinger-anim-sheet.png` with the guess of Task 3, for `grid-*`
  - `splotchs-256x.png` for `image-sprite`
  - `fighter.json`/`fighter.png` again for `palette-sprite`, with the palette `extractPalette()` finds in `fighter.png` and row 1
  - `drowned-platform.json`/`.png` for `aseprite-layers-parallax`
  - `wall@240.png`, `coral.png`, `coral.pivot.png` for `layer-files-parallax`

  Run `pnpm exec biome check --write` and `pnpm exec biome format --write` on the folder (`check` alone can leave a file that a second run still changes). Then run `pnpm nx typecheck lookbook`. Expected: PASS.
  - Confirm once that `astro check` reaches the folder: break a type in one sample, see the typecheck fail, and restore the sample.
- [ ] **Step 2: Write the failing specs.**
  - `settings.spec.ts`: `viewsFor` and `defaultSettings` for each kind, the two atlas cases of Review Focus 4 included.
  - `tryCode.spec.ts`:
    - one `it` per sample: `tryCode(fixtureInput, fixtureSettings).code` equals `readFileSync(new URL('./code-samples/<name>.ts', import.meta.url), 'utf8')`;
    - its `refs` equal the list above;
    - `it('names only refs of CATALOG_REFS')` over every sample;
    - `it('writes no /lookbook path and no BASE_URL')`.
- [ ] **Step 3: Run them to see them fail**, **Step 4: implement**, **Step 5: run them to see them pass**: `pnpm nx test lookbook -- src/try/`.
- [ ] **Step 6: Gate and commit**: `pnpm run ci`, then `feat(lookbook): the settings of the Probierstube and the code that builds its scene`.

### Task 5: The page, its drop, and the sprite view

**Files:**
- Create: `apps/lookbook/src/pages/try.astro`
- Create: `apps/lookbook/src/try/readDrop.ts` (browser), `apps/lookbook/src/try/tryPage.ts` (browser), `apps/lookbook/src/try/scenes/types.ts`, `apps/lookbook/src/try/scenes/spriteScene.ts`
- Modify: `apps/lookbook/src/layouts/SiteLayout.astro:19,24-28` (section `'try'`, link `{section: 'try', label: 'Try', href: makeUrl('try/')}` first in the list), `apps/lookbook/src/components/LookbookHeader.astro:18-21` (the same link), `apps/lookbook/README.md:22-27,40-62` (route table, "What's in `src/`")

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:

```ts
// readDrop.ts
export interface DropAssets {files: ReadonlyMap<string, File>; urlOf(name: string): string; revoke(): void}
export function readDrop(files: readonly File[]): Promise<{dropped: DroppedFile[]; assets: DropAssets; pixels: ReadonlyMap<string, {emptyColumns: boolean[]; emptyRows: boolean[]; palette?: number[]}>}>;

// scenes/types.ts
export interface TryScene {resize(width: number, height: number): void; renderFrame(renderer: WebGPURenderer, seconds: number, deltaTime: number): void; dispose(): void}
export type TrySceneBuilder = (ctx: {renderer: WebGPURenderer; input: TryInput; assets: DropAssets; settings: TrySettings; palette?: readonly number[]; width: number; height: number}) => Promise<TryScene>;
```

`spriteScene` covers `image` (whole image, or grid frames under `AnimatedSpriteKind` through `TileSet` and `FrameBasedAnimations`), `aseprite` (`AsepriteJson.parse()`, tags) and `texturepacker` (`TexturePackerJson.parse()`, a sequence through `FrameBasedAnimations#add(name, timing, atlas, frameNameQuery)`, or one frame). It draws through a `Stage2D` with `OrthographicProjection('xy|bottom-left', {pixelZoom: 1, pixelSnap: true})`.
- `placement` lays out 1, 5 or 24 sprites with `animOffset`s spread over the cycle.
- `speed` scales the `time` uniform.
- `paletteRow > 0` builds `defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, QuadSize, AnimatedFrames or AtlasFrame, TextureColor, paletteSwap({colors})]})` with the `palette` texture of `paletteRows(palette, 3)`.
- Library pitfalls the builder must respect:
  - `setTexCoords(0, 0, 1, 1)` for a whole image;
  - quads sized by a frame's `sourceSize`;
  - `touchVO(sprite, 'anim')` after an `animId` change;
  - the palette texture `nearest` plus `no-mipmaps`.

**The page:** `SiteLayout` with `section="try"`, title `"Probierstube"`, and a lead of one sentence that says the files stay in the browser.
- From `lg` on, two columns. On the left is the stage: a 16:10 box holding the `<canvas>`, the drop overlay and the lil-gui container. On the right is the code panel: a `<pre><code>`, a "Copy" button (`navigator.clipboard.writeText`) and the list of catalog links. Below `lg` it is one column.
- Without a drop, the stage shows the drop zone: "Drop your sprite sheet, atlas or layers here", a `<input type="file" multiple accept=".png,.webp,.jpg,.jpeg,.json,.tmx,.tmj,.ldtk">` styled as a button, `READS` below, and "or try one of ours". The samples are the six fixture sets of Task 4, fetched from `assetsUrl()` into `File`s. They are the page's own files, so the no-upload rule is untouched.
- A refusal or a load failure shows its message over the stage (`role="alert"`). The previous scene keeps running.
- `try.astro` maps `CATALOG_REFS` to `/atlas/<topic>/<id>/` URLs at build time through `getCollection('catalog')` and `makeUrl()`. It throws on a ref the collection lacks, so `pnpm build` fails instead of shipping a dead link. The map goes into the page script as a `data-` attribute.

**`tryPage.ts`:**
- one `Display` on the canvas (`resize-to="self"`, sized by its box, see `src/pages/lookbook/demos/display-multi.astro`);
- one lil-gui `GUI({container})` rebuilt per drop: `view`, `pixelZoom`, `speed`, `animation` or `frame`, `placement`, and `paletteRow` when a palette applies, plus the grid fields for an `image`, `sway` for parallax, `scroll` for the tile grid;
- changes debounced by 150 ms;
- a build counter so that only the latest build is swapped in. The new scene is built first, then swapped, then the old one is disposed, as `stage-masks-spotlight.astro:100-122` does;
- `assets.revoke()` of the previous drop once its scene is gone;
- the code panel and links rewritten after every swap.

- [ ] **Step 1: Write `try.astro`, `readDrop.ts`, `tryPage.ts`, `scenes/types.ts`, `scenes/spriteScene.ts`**, with only `sprite` among the views wired (`viewsFor` filtered to built views until Tasks 6–8).
- [ ] **Step 2: Nav links and README.**
- [ ] **Step 3: `pnpm nx typecheck lookbook` and `pnpm test:scripts`.** Expected: PASS. `siteBase.test.mjs` and `navViewTransitions.test.mjs` stay green.
- [ ] **Step 4: Run in a browser.** Start `pnpm lookbook` once and pass on its URLs. In Playwright, open `/try/` and load each sample through the file input (`setInputFiles` with the files of `apps/lookbook/public/assets/…`). Check each against what `tryCode` writes for it:
  - the fighter plays `idle` and switches tags through the GUI;
  - the nobinger sheet animates on the guessed grid;
  - `spaceships` shows its frames;
  - a palette row recolours the fighter.
- [ ] **Step 5: Screenshot** the page at 1440 × 900 and at 375 × 812 and look at both. The art follows the lookbook's standard; the page does not look like a debug panel.
- [ ] **Step 6: Review Focus 2, 3, 4 and 5 in the browser.**
  - Drop the fighter 20 times through `setInputFiles` and compare `renderer.info.memory.textures` after the 1st and the 20th drop (read through a `window.__try` hook that `tryPage.ts` sets only under `?debug=1`). Count `document.querySelectorAll('canvas').length === 1`.
  - Change `animation` twice within 50 ms and check that the code panel names the last value.
  - Drop a renamed text file as `.png` and an 8193 × 8 PNG made with `sharp` (scratchpad, not the repo), and see the message while the previous scene keeps drawing.
  - Drop `ball-patterns.json` + `.png` (no numbered frames) and see the frame picker.
  - At 375 px evaluate `document.scrollingElement.scrollWidth === innerWidth`.
  - Throughout, `list_network_requests` shows no request after a drop other than `assetsUrl()` samples.

  Stop the server through `pnpm exec astro dev stop` in `apps/lookbook`.
- [ ] **Step 7: Gate and commit**: `pnpm run ci`, then `feat(lookbook): the Probierstube at /try, with the sprite view`.

### Task 6: The billboard view

**Files:**
- Create: `apps/lookbook/src/try/scenes/billboardScene.ts`
- Modify: `apps/lookbook/src/try/tryPage.ts` (register the builder)

**Interfaces:**
- Consumes: `TrySceneBuilder` (Task 5); the sprite and frame setup of `spriteScene.ts`, factored into a shared helper there rather than copied.
- What it builds: the same sprites under `defineSprite({base: QuadBase, features: [InstancePosition, AxisBillboardPlacement, QuadSize, AnimatedFrames | AtlasFrame, TextureColor]})`, with `baseArgs: [0.5, 0.5, 0, 0.5]` so that they stand on their feet.
  - `placement` stands them on a ground grid: one, a row of 5, or a crowd of 24 in a seeded spread (`src/demos/utils/seededRandom.ts`).
  - A `PerspectiveCamera` orbits by drag. Follow `src/demos/utils/PerspectiveOrbitDemo.ts` and the demo `animated-billboards.astro`.

- [ ] **Step 1: Implement**, then match it against `code-samples/aseprite-billboard.ts`.
- [ ] **Step 2: Run in a browser** as in Task 5, Step 4, with the fighter and `nobinger-anim-sheet.png`: they stay upright while the camera orbits.
- [ ] **Step 3: Gate and commit**: `feat(lookbook): the billboard view of the Probierstube`.

### Task 7: The parallax view

**Files:**
- Create: `apps/lookbook/src/try/scenes/parallaxScene.ts`
- Modify: `apps/lookbook/src/try/tryPage.ts`

**Interfaces:**
- Consumes: Task 1 (`{files: File[]}`), `TrySceneBuilder`.
- What it builds: `new Stage2D(new ParallaxProjection('xy|bottom-left', {fit: 'contain', width, height}))`, with `width` and `height` the art's canvas: `meta.size` of the JSON, or the size of the layer files.
  - The art is `new StageArt({atlas, texture}, {projection: stage.projection})` for `aseprite-layers`, and `new StageArt({files: [...assets.files.values()]}, {projection: stage.projection, renderer})` for `layer-files`.
  - `art.update()` runs on `OnStageUpdateFrame`.
  - The camera sways by `sway` pixels on a slow sine, so that the planes part. Follow `src/pages/lookbook/demos/stage-art-depth.astro`.
  - `art.problems` that are not empty appear in the message line, not the console only.

- [ ] **Step 1: Implement**, then match it against both parallax samples.
- [ ] **Step 2: Run in a browser.**
  - Load `drowned-platform.json` + `.png`, and every file of `public/assets/stage-art-layer-files/` together.
  - Check that `wall@240` lies behind the rest.
  - Check that the `motes-<n>` files animate as one layer.
  - Check that the pivots apply.
- [ ] **Step 3: Gate and commit**: `feat(lookbook): the parallax view of the Probierstube`.

### Task 8: The tile-grid view

**Files:**
- Create: `apps/lookbook/src/try/scenes/tileGridScene.ts`
- Modify: `apps/lookbook/src/try/tryPage.ts`

**Interfaces:**
- Consumes: `TrySceneBuilder`; `settings.grid`.
- What it builds: a `Map2D` with `tileWidth`/`tileHeight` of the grid and a `RepeatingTilesProvider` whose pattern is the sheet's own layout (ids `firstId …` row by row, `cols × rows` of the `TileSet`).
  - `TileSpritesFactory` over the `TileSet`.
  - `RectangularVisibilityArea` with `atLimit = 'cap'` sized to the view.
  - The map scrolls diagonally at `scroll` pixels per second.
  - The map lies on its XZ plane: follow `src/pages/lookbook/demos/map2d-tile-sprites.astro` for the camera.
  - Only for an `image` with a `grid`. Without a grid, the view is not offered (`viewsFor` already lists it; the GUI hides it while `grid` is `undefined`).

- [ ] **Step 1: Implement**, then match it against `code-samples/grid-tile-grid.ts`.
- [ ] **Step 2: Run in a browser** with `platformer/tiles.png` on a grid of 16 × 16 entered by hand: the tiles repeat without seams at pixel zoom 2.
- [ ] **Step 3: Gate and commit**: `feat(lookbook): the tile-grid view of the Probierstube`.

### Task 9: Close the part

**Files:**
- Modify: `AGENTS.md` (the lookbook row of "Projects": the site holds the lookbook, the atlas, the docs and the Probierstube), `apps/lookbook/README.md` (a section "The Probierstube": the modules of `src/try/`, the code samples as golden files, how to add a format)
- Modify: `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md` only if the build departed from section 3; say where in the commit body.

- [ ] **Step 1: Docs as above.**
- [ ] **Step 2: Review Focus once more**, all five, on `pnpm lookbook` in Playwright, Chromium and WebKit (`browser_navigate` under each). Record the results in the final report, not in the repo.
- [ ] **Step 3: Gate and commit**: `pnpm run ci`, then `docs(lookbook): the Probierstube in the agent context and the README`.
