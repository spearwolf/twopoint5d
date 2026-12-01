# Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the redirect `/` → `/lookbook/` of twopoint5d.dev with the approved
"Beton-Zine" landing page, its four moving parts drawn live by twopoint5d.

**Architecture:** One Astro page (`apps/lookbook/src/pages/index.astro`) with a layout of its
own; the content is plain HTML/CSS that stands without JavaScript. Three `Display`s — layer
stack, scroller band, horde overlay — each in its own module under `apps/lookbook/src/landing/`,
loaded after the first paint, paused off screen by `pauseOutsideViewport`, replaced by a still
image when they cannot run. The art is generated in `apps/lookbook/assets-src/landing/`.

**Tech Stack:** Astro 7, three.js (`three/webgpu`), `@spearwolf/twopoint5d` (workspace),
Aseprite (headless, `ASEPRITE`), Vitest for the pure helpers, `node --test` for the repo checks,
`@fontsource/*` for self-hosted fonts.

**Spec:** `docs/superpowers/specs/2026-12-01-landing-page-design.md` (part 6 of
`docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md`).

**Reference for the look:** `docs/superpowers/plans/2026-12-01-landing-page/board-d.dc.html.txt`
is the source of the approved mobile board D (claude.ai design canvas markup: `{{holes}}` are
filled by the `DCLogic` class at its end, `/_blob/…` images are the two logos named in spec
§2.2). `board-d-horde.py` beside it generated the horde overlay of the board; its `tracks` list
is spec §3.3 in numbers. Both are reference, not code to port; they are deleted with this plan's
folder when part 6 is done.

## Global Constraints

- Dogfooding: every moving part is drawn by a twopoint5d `Display`; CSS may place, rotate and clip
  a canvas, never fake what a scene shows (spec, Constraints).
- At most three `Display`s on the page (spec §3).
- Pixel art at pixel zoom 1 or 2 only, never between, never above 2; critter about 32 × 32 art
  pixels; horde at zoom 1, layer stack, scroller band and comic panel at zoom 2 (spec §6).
- No request to a third-party host: fonts self-hosted through `@fontsource/*`, no
  `fonts.googleapis.com`, no CDN (spec, Constraints).
- Text and links never depend on WebGL/WebGPU, JavaScript or an asset load (spec, Anti-goals).
- Copy is English and exactly as spec §2 gives it; Unity is never named.
- Palette tokens: `#1c1c21` ground, `#f5f5f0` off-white, `#b6ff3b` green, `#ff3d8b` pink,
  `#ffd400` yellow, `#000` outlines (spec §1).
- Faces: the ones board D loads — Anton (headlines), Allerta Stencil (call to action), IBM Plex
  Mono 500/700 (code, captions, labels), Permanent Marker (marker notes), Rubik Wet Paint (drip
  headline), Special Elite (xerox scrap, body), Bangers (speech bubble). Ruling: spec §1 names
  Space Grotesk for body text, but says "as in the mockup", and board D sets no Space Grotesk;
  the board wins.
- The demo count on the page is computed from the demo list at build time, never typed.
- Art goes through the asset pipeline: `pnpm lookbook:assets --only=landing` regenerates
  `apps/lookbook/public/assets/landing/` byte for byte; the outputs are committed with their
  generator, and `apps/lookbook/assets-src/README.md` documents every output.
- Repo rules from `AGENTS.md` hold: `pnpm run ci` is the gate before every commit, Biome lint,
  no audit codes in source, error messages start with their subject.
- Two maintainer sign-offs gate the plan: the desktop board (Task 1) and the critter (Task 2).
  Nothing after a gate starts before the maintainer has signed it off.

## Review Focus

1. **A phone flings the page.** The horde canvas must scroll with the content: no critter trails
   its track, no jump visible at the margin switch (Task 8's `canvasWindow` tests, Task 9's
   browser check).
2. **No GPU at all, or a context lost mid-page.** Every scene box shows its still, the horde is
   gone, the page reads and links work (Task 5's fallback tests, Task 9).
3. **`prefers-reduced-motion: reduce`.** No sway, no hop, scroller still and readable; turning
   the stack by hand still works (Task 5's `motionAllowed`, Tasks 6–8 wire it, Task 9 checks).
4. **A vertical swipe on the layer stack scrolls the page.** Only a horizontal swipe turns it
   (Task 6's `swipeTurns` tests, `touch-action: pan-y`).
5. **The layout reflows** (font swap, rotation, URL bar): the horde's tracks re-read their anchors
   and stay on their sections (Task 8's anchor tests).

---

### Task 1: Desktop board — sign-off gate (controller)

Done by the controller, not a subagent: it needs the Artifact tool and the maintainer.

**Files:**
- Modify: the design canvas `https://claude.ai/artifact/ReZqWaUjkHLLT5GvDTjtdU` (read it back
  first with `Artifact action: read`; local source of this session may be gone)

- [ ] **Step 1:** Add a board "E · Beton-Zine desktop" (1440 wide) beside board D, built from
  board D's markup: same order, copy and voice (spec §5). Proposal for the width: layer stack
  beside the headline, the scroller band full width, the "got assets?" panel and asset chips side
  by side, lookbook strip wider, horde tracks spanning the full width.
- [ ] **Step 2:** Publish, send the link, wait for the maintainer's sign-off. Fold every
  correction in and republish until they sign off.
- [ ] **Step 3:** Copy the signed-off board's markup to
  `docs/superpowers/plans/2026-12-01-landing-page/board-e.dc.html.txt` and commit
  (`docs: the signed-off desktop board of the landing page`).

### Task 2: The critter — sign-off gate

**Files:**
- Create: `apps/lookbook/assets-src/landing/generate.mjs`, `apps/lookbook/assets-src/landing/critter.mjs`,
  `apps/lookbook/assets-src/landing/critter.lua`
- Create (outputs): `apps/lookbook/public/assets/landing/critter.png`, `critter.json`
- Modify: `apps/lookbook/assets-src/README.md` (section `landing`)

**Interfaces:**
- Produces: `critter.json` in Aseprite hash format with frame tags `hop`, `wobble`, `blink`;
  `critter.png` the sheet; five colour variants as palette rows or tint-ready greys (implementer's
  choice, documented in the README section with the exact palette indices).

Follow the pattern of `assets-src/stage-art-aseprite/` (`paint.mjs` paints in JS, a Lua script
builds the `.aseprite` file and Aseprite `-b` exports sheet and JSON).

- [ ] **Step 1:** Paint the critter in `critter.mjs` with `lib/image.mjs`: one-eyed, tentacled,
  about 32 × 32 px, black outline, a highlight, the eye with a lid for the blink — the 16 × 16
  placeholder in `board-d-horde.py` (`g`) scaled up in detail, not in pixels. Frames: `hop`
  (crouch, take-off, air, land; 4–6), `wobble` (tentacles, 3–4), `blink` (2–3).
- [ ] **Step 2:** Wire `generate.mjs` into `build.mjs`'s demo list; run
  `pnpm lookbook:assets --only=landing` twice and confirm the outputs are identical
  (`git status` clean after the second run).
- [ ] **Step 3:** Write the README section: every output file, frame tags, frame size, palette.
- [ ] **Step 4:** Controller: publish an artifact page that plays all three animations at zoom 1
  and zoom 2 in all five colours on the `#1c1c21` ground. Wait for the maintainer's sign-off;
  every correction goes back into `critter.mjs`.
- [ ] **Step 5:** `pnpm run ci`, commit generator and outputs together
  (`feat(lookbook): the landing page critter`).

### Task 3: Layers and font

**Files:**
- Modify: `apps/lookbook/assets-src/landing/generate.mjs`, README section `landing`
- Create (outputs): `apps/lookbook/public/assets/landing/sky.png`, `city-far.png`,
  `city-near.png`, `landing-8.fnt`, `landing-8.png`

**Interfaces:**
- Produces: three layer PNGs of the same size, sized so that the layer stack box of spec §2.4 at
  390 CSS px wide shows them at zoom 2 (the size goes into the README); a BMFont text file and
  page built by `lib/bmfont.mjs` from `shared/fonts/press-start-2p/` (as `sine-scroller` does)
  holding at least `A–Z a–z 0–9 . · − → / : $ @`.

- [ ] **Step 1:** Paint sky (night, a sick green moon), far city, near city in the palette of
  spec §1 — 16-bit HD, no fantasy, the near city with a few lit windows in pink and yellow; the
  layers are mostly clear above their skyline.
- [ ] **Step 2:** Build the font; confirm `−` (U+2212), `·` and `→` are in it.
- [ ] **Step 3:** Run the generator twice, outputs identical; README section updated.
- [ ] **Step 4:** `pnpm run ci`, commit (`feat(lookbook): the layers and font of the landing page`).

### Task 4: The page without scenes

**Files:**
- Create: `apps/lookbook/src/pages/index.astro`, `apps/lookbook/src/layouts/LandingLayout.astro`,
  `apps/lookbook/src/styles/landing.css`, `apps/lookbook/src/landing/landingData.ts`,
  `apps/lookbook/src/landing/landingData.spec.ts`
- Modify: `apps/lookbook/astro.config.mjs` (drop `redirects`), `scripts/lookbook/siteBase.test.mjs`,
  `apps/lookbook/package.json` (the `@fontsource/*` packages), `apps/lookbook/vitest.config.ts`
  (coverage include), `AGENTS.md` (the `pnpm lookbook` line says the root redirects)

**Interfaces:**
- Produces:
  - `landingData.ts`: `assetChips(): {label: string; href: string}[]` — the seven chips of spec
    §2.8 in that order, each `href` `makeUrl('atlas/') + '#i-have-<kind>'` with the kind ids of
    `src/site/catalogVocabulary.ts`; `lookbookStrip(demos: IDemo[]): {count: number; shown: IDemo[]; more: number}`
    — `shown` the first five by `order`, `more` = `count − 5`.
  - `index.astro`: every element of spec §2 as HTML; each scene box is an element with
    `data-scene="layer-stack" | "scroller" | "comic"` holding an `<img>` still (a placeholder
    PNG until Task 9) — the scene modules mount into these.
  - `LandingLayout.astro`: `<html>`, head with title "twopoint5d — flat art, deep space",
    description, favicon, the font imports; no `SiteLayout` header.

- [ ] **Step 1: Write the failing tests** in `landingData.spec.ts`:

```ts
it('lists the seven asset chips in the order of the page', () => {
  expect(assetChips().map((c) => c.label)).toEqual([
    'grid sheet', 'Aseprite', 'TexturePacker', 'layered art', '8 directions', 'GLB', 'bitmap font',
  ]);
});
it('links every chip to its "I have" view of the atlas', () => {
  for (const chip of assetChips()) expect(chip.href).toMatch(/\/atlas\/#i-have-[a-z0-9-]+$/);
});
it('counts the demos and shows five', () => {
  const demos = Array.from({length: 49}, (_, i) => ({id: `d${i}`, order: 49 - i}) as IDemo);
  const strip = lookbookStrip(demos);
  expect(strip).toMatchObject({count: 49, more: 44});
  expect(strip.shown.map((d) => d.id)).toEqual(['d48', 'd47', 'd46', 'd45', 'd44']);
});
```

  and in `siteBase.test.mjs` replace the redirect test and the `pages/index.astro` assertion:

```js
it('serves the landing page at the root', () => {
  assert.doesNotMatch(config, /redirects:/);
  assert.ok(fs.existsSync(path.join(srcDir, 'pages/index.astro')), 'pages/index.astro is missing');
});
it('loads no font from a third-party host', () => {
  for (const file of sourceFiles(srcDir)) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fonts\.(googleapis|gstatic)\.com/, file);
});
```

- [ ] **Step 2:** Run `pnpm nx test lookbook -- src/landing/landingData.spec.ts` and
  `node --test scripts/lookbook/siteBase.test.mjs`; expect FAIL.
- [ ] **Step 3:** Implement `landingData.ts`, the layout, the page and `landing.css` after board
  D (mobile) and board E (desktop, from `min-width: 1024px`); the 50 critters, scroller text and
  stack are not in the HTML. No horizontal page scroll at 360–1440 px except the lookbook strip's
  own scroller; the left-edge logo and the headline bleed are clipped by the page wrapper.
- [ ] **Step 4:** Run both tests; expect PASS. Run `pnpm lookbook`, open `/` at 390 and 1440 px
  wide, compare against boards D and E.
- [ ] **Step 5:** `pnpm run ci`, commit (`feat(lookbook): the landing page takes the root`).

### Task 5: The scene host

**Files:**
- Create: `apps/lookbook/src/landing/sceneHost.ts`, `apps/lookbook/src/landing/sceneHost.spec.ts`
- Modify: `apps/lookbook/src/pages/index.astro` (one `<script>` that calls `startScenes()`),
  `apps/lookbook/vitest.config.ts`

**Interfaces:**
- Produces:
  - `type SceneModule = {mount(box: HTMLElement, env: SceneEnv): Promise<{dispose(): void}>}`
  - `type SceneEnv = {motion: boolean; onMotionChange(cb: (motion: boolean) => void): () => void; fail(reason: unknown): void}`
  - `motionAllowed(mql: Pick<MediaQueryList, 'matches'>): boolean` — `!mql.matches` for
    `(prefers-reduced-motion: reduce)`
  - `showStill(box: HTMLElement): void` — removes the box's canvas, shows its `<img>`
  - `startScenes(loaders: Record<string, () => Promise<SceneModule>>): void` — after
    `requestIdleCallback` (fallback `setTimeout(…, 200)`) following `load`, imports each
    scene whose `[data-scene]` box exists and mounts it; a rejected import, a rejected `mount`
    or `env.fail()` calls `showStill(box)` and disposes what was built. The horde is mounted
    on `document.body` (key `horde`) and on failure just goes.
  - Every scene builds its `Display` with `{pauseOutsideViewport: true}`; on
    `webglcontextlost` / a WebGPU device loss the scene calls `env.fail()`.

- [ ] **Step 1: Write the failing tests:** `motionAllowed` both ways; `startScenes` mounts only
  boxes that exist; a loader that rejects leaves the still visible and the others mounted; a
  `fail()` after mount disposes the scene and shows the still; a motion change reaches
  `onMotionChange` listeners and an unsubscribe stops it (fake DOM objects, fake timers, no jsdom
  needed — the lookbook's Vitest runs in `node`).
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement; add the module to the coverage `include`.
- [ ] **Step 4:** Run; expect PASS. `pnpm run ci`, commit (`feat(lookbook): the scene host of the landing page`).

### Task 6: The layer stack

**Files:**
- Create: `apps/lookbook/src/landing/layerStack.ts`, `apps/lookbook/src/landing/stackPose.ts`,
  `apps/lookbook/src/landing/stackPose.spec.ts`
- Modify: `index.astro` (loader `layer-stack`), `vitest.config.ts`

**Interfaces:**
- Consumes: `SceneModule`, `SceneEnv` (Task 5); `critter.json/png`, the layers, `landing-8.fnt` (Tasks 2–3)
- Produces (`stackPose.ts`, angles in degrees):
  - `poseFromPointer(px: number, py: number): {ry: number; rx: number}` with `px, py` in 0…1
    over the box — `ry = −85 + px·95`, `rx = 28 − py·40` (board D's values)
  - `swayAt(t: number): {ry: number; rx: number}` — `ry = −38 + sin(0.7t)·24`, `rx = 8 + sin(0.45t)·6`
  - `swipeTurns(dx: number, dy: number): boolean` — true once `|dx| > 8` and `|dx| > |dy|`
  - `LAYERS` — `[{file: 'sky.png', z: -210}, {file: 'city-far.png', z: -120}, {file: 'city-near.png', z: -30}, {file: 'critter.aseprite', z: 70}]`

`layerStack.ts` builds a `Display` on a canvas in the box, a stage with a perspective
projection, a `StageArt` from the three layer PNGs plus the critter as an animated sprite on the
front plane (stage-art guide, "A scene out of layer PNGs" and "Loose props"), each layer's label
`<file> · z <z>` as bitmap text on its plane, a `CameraRig` or the stage's camera turned by the
pose, and a `FramePacer` (drawing on demand: steady while swaying or animating). Pointer: hover
poses with `poseFromPointer`, easing towards it; touch: `touch-action: pan-y` on the canvas, a
swipe that `swipeTurns` drives `ry`; idle 2 s → `swayAt`. `env.motion === false`: no sway, the
critter blinks only.

- [ ] **Step 1: Write the failing tests:** `poseFromPointer(0, 0)` → `{ry: -85, rx: 28}`,
  `(1, 1)` → `{ry: 10, rx: -12}`; `swayAt(0)` → `{ry: -38, rx: 8}`; `swipeTurns(20, 5)` true,
  `(5, 20)` false, `(6, 0)` false; `LAYERS` z values as above and strictly ascending.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement `stackPose.ts`; run; PASS.
- [ ] **Step 4:** Implement `layerStack.ts`; check in `pnpm lookbook` at 390 px with mouse and
  with touch emulation: hover turns, vertical swipe scrolls, horizontal swipe turns, idle sways,
  labels turn with their planes, art at zoom 2.
- [ ] **Step 5:** `pnpm run ci`, commit (`feat(lookbook): the layer stack of the landing page`).

### Task 7: The scroller band

**Files:**
- Create: `apps/lookbook/src/landing/scrollerBand.ts`
- Modify: `index.astro` (loader `scroller`)

**Interfaces:**
- Consumes: Task 5's `SceneModule`; `landing-8.fnt`, critter (Tasks 2–3)
- Produces: `SCROLLER_TEXT = '2D ART → 3D SPACE → THREE.JS → NO PIPELINE → '` (exported, used once)

A `Display` on a canvas in the band (the −4° tilt is CSS on the band), orthographic stage at
pixel zoom 2, the text written once with `writeText()` into a kind with
`wave({weight: 'uniform'})`, scrolling endlessly (the `SineScroller` of
`src/demos/sine-scroller/SineScroller.ts` is the pattern, without its tunnel, bars and bloom); the
critter sits on the band playing `wobble`. `env.motion === false`: the text stands, unwaved,
centred on its first words.

- [ ] **Step 1:** Implement; check in `pnpm lookbook`: text waves letter by letter, loops without
  a seam, critter on the band, reduced motion (DevTools emulation) stands still.
- [ ] **Step 2:** `pnpm run ci`, commit (`feat(lookbook): the scroller band of the landing page`).

### Task 8: The horde and the comic critter

**Files:**
- Create: `apps/lookbook/src/landing/horde.ts`, `apps/lookbook/src/landing/hordeTracks.ts`,
  `apps/lookbook/src/landing/hordeTracks.spec.ts`
- Modify: `index.astro` (loader `horde`; `data-track-anchor` attributes on the sections that
  carry tracks), `vitest.config.ts`

**Interfaces:**
- Consumes: Task 5; the critter (Task 2)
- Produces (`hordeTracks.ts`, CSS px in page coordinates):
  - `type Track = {points: {x: number; y: number}[]; height: number; count: number}`
  - `tracksFromAnchors(rects: Record<string, DOMRectReadOnly>, scrollY: number, pageWidth: number): Track[]`
    — the four tracks of spec §3.3, their points placed relative to the named anchor rects
    (`board-d-horde.py`'s `tracks` are the mobile numbers; desktop from board E)
  - `critterAt(track: Track, phase: number): {x: number; y: number; air: number; facingLeft: boolean}`
    — `phase` in 0…1 along the track, ground point linear between landing points, lift
    `height · 4s(1−s)` per hop, `air` = that lift share 0…1
  - `shadowOf(air: number): {scale: number; opacity: number}` — `scale = 1 − 0.5·air`,
    `opacity = 0.45 − 0.3·air`
  - `canvasWindow(scrollY: number, viewportH: number, margin: number, top: number | undefined): number`
    — the canvas's `top`: unchanged while `[scrollY − margin/2, scrollY + viewportH + margin/2]`
    stays inside `[top, top + viewportH + 2·margin]`, else `scrollY − margin`

`horde.ts`: one `Display` on an absolutely positioned canvas, `pointer-events: none`, height
`viewportH + 2·margin` (margin = `viewportH / 2`), `top` from `canvasWindow` on `scroll` and
`resize`; orthographic camera, one unit one CSS px, its window following the canvas top in the
same frame; 50 critters (12 + 10 + 16 + 12) from the critter sheet at zoom 1, five colours ×
10, each with a shadow sprite on its ground line; a critter leaving a track's end re-enters at the
other. The comic critter at zoom 2 anchored to the `comic` box, `blink` + `wobble`. Anchors are
re-read on `ResizeObserver` of `document.body` and on `document.fonts.ready`.
`env.motion === false`: critters stand on their ground points and blink.
The display pauses (`display.pause = true`) while neither a track's anchors nor the comic box
intersect the viewport (an `IntersectionObserver` on them), and runs again when one does (spec
§3.3, last paragraph).

- [ ] **Step 1: Write the failing tests:** `critterAt` at phase 0 is the first landing point with
  `air` 0; at the middle of a hop `air` is 1 and `y` is `height` above the ground line;
  `facingLeft` when the hop goes to smaller x; `shadowOf(0)` → `{scale: 1, opacity: 0.45}`,
  `shadowOf(1)` → `{scale: 0.5, opacity: 0.15}`; `canvasWindow` keeps `top` for a scroll inside
  the margin and jumps to `scrollY − margin` past it, and from `undefined`; `tracksFromAnchors`
  yields four tracks with counts `[12, 10, 16, 12]` (sum 50) and points that move by Δ when an
  anchor rect moves by Δ.
- [ ] **Step 2:** Run; FAIL. **Step 3:** Implement `hordeTracks.ts`; PASS.
- [ ] **Step 4:** Implement `horde.ts`; check in `pnpm lookbook` with a phone viewport and touch
  emulation: fling scroll, critters stay on their tracks; resize: tracks follow.
- [ ] **Step 5:** `pnpm run ci`, commit (`feat(lookbook): the horde of the landing page`).

### Task 9: The page in a real browser

**Files:**
- Create (outputs): `apps/lookbook/public/images/landing/layer-stack.webp`, `scroller.webp`, `comic.webp`
- Modify: `index.astro` (the stills replace the placeholders), `apps/lookbook/README.md`
  (section "Landing page stills": how they were taken)

- [ ] **Step 1:** Take the stills from the running scenes (Playwright, Chromium, at the box size
  × device pixel ratio 2, scene paused at a pose that shows the depth); WebP like the demo previews.
- [ ] **Step 2:** Check, at 390 × 844 with touch and at 1440 × 900, each against Review Focus 1–5:
  fling (Chromium CDP `Input.synthesizeScrollGesture`), WebGL and WebGPU disabled
  (`--disable-gpu --disable-webgl` or `HTMLCanvasElement.prototype.getContext` stubbed to null),
  `prefers-reduced-motion` emulated, JavaScript off, a forced context loss
  (`WEBGL_lose_context`). Record what was seen in the task report; fix what fails.
- [ ] **Step 3:** Check the network panel: no request to a host other than the dev server.
- [ ] **Step 4:** Controller: screenshots at 390 and 1440 to the maintainer as an artifact.
- [ ] **Step 5:** `pnpm run ci`, commit (`feat(lookbook): the stills and the browser check of the landing page`).

### Task 10: Docs and wrap-up

**Files:**
- Modify: `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md` (§2: one
  *As built (part 6)* line: the landing page took `/`, three displays, the stills),
  `apps/lookbook/README.md` (the landing page: where its parts live)
- Delete: `docs/superpowers/plans/2026-12-01-landing-page/` (the board references)

- [ ] **Step 1:** Write both notes; delete the reference folder.
- [ ] **Step 2:** `pnpm run ci`, commit (`docs: the landing page as built`).
