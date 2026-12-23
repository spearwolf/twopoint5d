# twopoint5d lookbook

The living documentation of `@spearwolf/twopoint5d`: 54 runnable demos, each linked to its
own source, searchable by tags.

## Running it

From the repo root, `pnpm lookbook` (an alias for `pnpm nx dev lookbook`, which depends on
`^build` and therefore builds the library first). From `apps/lookbook/` itself,
`pnpm dev`. Both serve the site at `http://localhost:4321/`, whose root is the landing page;
the lookbook lives at `/lookbook/`, the demos lie at `/lookbook/demos/<name>/`. `base` in
`astro.config.mjs` is `/`, so `public/` is served from the root (`/assets/…`,
`/images/demo-preview/…`). Every URL the lookbook builds goes through
`src/demos/utils/makeUrl.ts` — `makeUrl()`, `lookbookUrl`, and `assetsUrl()`, which is built on
`makeUrl()`; `scripts/lookbook/siteBase.test.mjs` (`pnpm test:scripts`) fails on a path written
out by hand. For installing dependencies, see the repo-root `README.md`.

## The site

The app is the whole site, not only the lookbook:

| route | what |
| --- | --- |
| `/` | the landing page (`src/pages/index.astro`, its own layout `LandingLayout.astro`) |
| `/lookbook/`, `/lookbook/demos/<name>/` | the explorer and the demos |
| `/docs/`, `/docs/<guide>/` | the guides of the library |
| `/atlas/`, `/atlas/<topic>/<id>/` | the feature catalog: the index by topic, "I have …" and "I build …", and a page per feature |
| `/try/` | the Probierstube: a drop of the visitor's own art, drawn live beside the code that builds the same scene |

These URLs are a contract: skills, articles and agents link to them. The docs and the atlas are
read at build time from outside the app, through the content collections of
`src/content.config.ts`: the guides `packages/twopoint5d/docs/guides.json` lists, and the entries of
`packages/twopoint5d/catalog/`. Both link to each other as files; `src/site/siteLinks.ts` rewrites
every such link while the Markdown is rendered — to a page of the site, or to the file on GitHub at
`main`. The Nx inputs of `build` and `typecheck` in `project.json` name every file the site reads
from there, which `scripts/nxInputs/lookbookSiteInputs.test.mjs` (`pnpm test:scripts`) checks;
without them Nx would replay an old site after a guide or an entry changed. The docs, the atlas
and the Probierstube share `layouts/SiteLayout.astro`; a variant of an atlas page shows the preview image of its
demo and runs the demo live on a click, one at a time.

## What's in `src/`

- `pages/lookbook/index.astro` — the overview page, the only page using `Layout.astro`
- `pages/lookbook/demos/<name>.astro` — 54 demo pages, all built on `VanillaDemo.astro`
- `pages/lookbook/demos/_<name>.json` — 54 metadata files, one per demo page
- `pages/docs/` — the guides of the library under `/docs/`
- `pages/atlas/` — the feature catalog under `/atlas/`
- `pages/try.astro` — the Probierstube under `/try/`; it maps the catalog refs of the code panel to
  their atlas pages at build time and fails the build on a ref the catalog lacks
- `try/` — the Probierstube itself: `classifyDrop`, `guessGrid`, `palette`, `settings` and
  `tryCode` — the logic, each with its Vitest spec, and `code-samples/`, the code `tryCode` writes for
  the fixtures, compared byte for byte —, and the browser modules without specs: `readDrop` (every
  file read in the page, nothing uploaded), `tryPage` (the one display, the lil-gui panel, the code
  panel) and `scenes/`, one builder per view behind the `TrySceneBuilder` of `scenes/types.ts`
- `demos/` — the demo code itself, TypeScript, grouped by demo; the three map2d demos
  share `map2d/`
- `components/` — the lookbook UI: the card grid, the tag cloud, search, and
  `TexturePreview`, the texture preview of the demo pages
- `components/site/` — the cards and badges of the atlas
- `content.config.ts` — the two collections read from `packages/twopoint5d/`
- `site/` — the link mapping and the helpers of the two sections
- `layouts/`
- `data/tag-categories.json` — the ordering of the tag cloud
- `images/`
- `styles/`

Three path aliases resolve into `src/`: `~components/*`, `~layouts/*` and `~demos/*`,
declared in `tsconfig.json`. All 54 demo pages import through them.

## Generated assets

Most images under `public/assets/` are plain files. Two pipelines generate the rest, and no build
or check runs either; a change to a generated asset is a commit of its generator and its output
together.

- `pnpm lookbook:assets` (from the repo root) runs `assets-src/build.mjs`: Node generators, one
  per demo under `assets-src/<demo>/`, write `public/assets/<demo>/` — pixel-art sprites,
  Aseprite sheets, palettes, bitmap fonts, nine-slice panels, a free-tex-packer atlas, textures,
  an enemy Blender renders headless from eight directions, a `.glb` of two rooms whose light
  Blender bakes, with its cameras and a camera animation, and a survey map Blender renders with
  the diorama of the place it marks, a brass machine Blender renders part by part into a
  trimmed atlas, a vending machine painted as pixel art into one Aseprite file, which Aseprite
  builds from a Lua script and exports split by layers, a flooded station Blender renders plane
  by plane into the groups of another such file, each with its depth, and a shelf of specimen jars
  Blender renders layer by layer into full-canvas PNGs, as a paint tool exports its layers. `assets-src/README.md` documents every
  output — formats, frame names, palette rows, insets, font metrics, cameras and clips — and is
  the reference a demo is built from.
- The cut-outs of the demo `cardboard-parade`: `assets-src/cardboard/` builds them in Blender and
  Python and writes `public/assets/cardboard/`. Its README says how to rerun it.

## Adding a demo

1. Put the reusable classes under `src/demos/<name>/`. The wiring lives in the page's
   `<script>` block instead — every demo page has one, and all of them import from
   `~demos/…` there.
2. Add `src/pages/lookbook/demos/<name>.astro`, using the `VanillaDemo.astro` layout. Existing
   pages import it under the local name `Layout`, e.g. `first-sprite.astro`. With
   `fullscreenCanvas` the layout writes a canvas that fills the window, and
   `getFullscreenCanvas()` from `src/demos/utils/fullscreenCanvas.ts` hands it to the
   script of the page. `<TexturePreview>` from `src/components/` shows a texture in a
   corner of the page, filled by `showTexturePreview()`. The layout lays the navbar of
   `DemoNavBar.astro` over the top of the page; a page that keeps its content clear of
   it pads by `var(--demo-nav-bar-height)`, as `display-multi.astro` does. `?ui=0` in the
   URL of any demo page hides the navbar, e.g. for a demo embedded in an iframe, and sets
   the variable to `0px`; `?preview=1` hides the `<demo-ui>` as well, see
   [Preview images](#preview-images).

   An init that awaits goes through `src/demos/utils/demoInit.ts`: an `onInit` through
   `onDemoInit(display, '<name>', …)` — a `Display` does not wait for the promise of its
   listener —, the callback of `display.start()` through
   `startDemo(display, '<name>', …)`, which starts the display with it, since the
   rejection of `start()` names no demo. Both show a failure under the name of the demo,
   in the console and over the canvas, and the display runs all the same. A
   `director.precompile()` goes through `catchPrecompile('<name>', …)` from the same file,
   which logs a failure and lets the page go on. A keyboard shortcut asks
   `ignoredKey(event)` from `src/demos/utils/demoKeys.ts` first, so a key in a field of
   lil-gui, or one that presses its buttons, stays there.

   The images and atlases of a demo load through a `TextureStore` — the catalog
   `public/assets/textures.json` through `loadTextureCatalog()`, or a catalog of its own like
   the scenes under `src/demos/stage-masks/` —, and a JSON or text file beside them through
   `fetchJson()`/`fetchText()` from `src/demos/utils/fetchAsset.ts`, which name the file and
   the status when it fails. `fetchJson()` also holds the value to a check from
   `src/demos/utils/checkJson.ts`, which says what the demo reads, and names the field that
   does not fit; a loader that fails disposes the store it built.

   Whatever the page builds, it frees in `display.onDispose()`: the store, the geometries,
   materials and textures it made — `bakeDataTexture()` and `TextureFactory#load()` hand theirs
   over —, stages, a `StageRenderer` or `StageDirector` with their pipelines and output node
   builders, sprites, a picker, a lil-gui panel. `StageRenderer#dispose()` lets go of its stages
   without disposing them, so the page disposes them too; a texture a store lent goes with the
   store. What the page builds before `display.start()` is freed by an `onDispose()` right after
   it is built. What the init builds after an `await` goes into a `DemoParts` from
   `src/demos/utils/demoParts.ts`, made as soon as the init has asked `display.isDisposed`:
   `parts.keep(part)` takes each part with a `dispose()` the moment it exists,
   `parts.onDispose(release)` anything else, so a part that throws as it is built leaves
   nothing behind that was built before it, and the display lets go of the parts in the
   reverse order they were kept in. Every listener the page puts on the canvas, the window,
   the document or an element of its markup comes off there as well — through the `signal`
   of an `AbortController` whose `abort()` the `onDispose()` calls; the display drops the
   listeners of its own events itself. After every `await` of its start the page asks
   `display.isDisposed` before it builds on, and frees what the `await` handed it; a `then`
   that touches the page asks first as well. `stage-masks-frozen.astro` shows the pattern,
   and `PerspectiveOrbitDemo` frees its orbit controls itself.
3. Add `src/pages/lookbook/demos/_<name>.json` next to it. The leading underscore keeps Astro
   from turning it into a route, while `import.meta.glob('../../pages/lookbook/demos/*.json')` in
   `src/demos/utils/loadMetadataForDemos.ts` still picks it up. `title` and `url` are
   required — `url` must match the page's route, `/lookbook/demos/<name>`, since the card links
   to it.
   `shortDescription` (the text of the card), `description` (Markdown, the dialog of the
   demo page, and the card when there is no `shortDescription`), `order` (the position
   among the cards, ascending, 0 when missing) and `tags` are optional, per the `IDemo`
   interface in the same file. The JSON names no image: the card shows
   `public/images/demo-preview/<name>.webp`. The dialog of a demo page links to the page's own source
   on GitHub; `DemoNavBar.astro` builds that link from the route, so the JSON carries
   none. A tag that starts with a capital letter names an export of
   `@spearwolf/twopoint5d`. `scripts/lookbook/demoMetadata.test.mjs` (`pnpm test:scripts`)
   checks the tags, the tags of `data/tag-categories.json`, that `url` is the page's
   route and that a page which constructs a Display, a fullscreen Display or an
   AdaptiveResolution carries the tag `Display`, `DisplayFullscreen` or `AdaptiveResolution`; a class from three.js needs an entry with its reason there.
   `_textured-sprites.json` shows the full pattern.
4. Generate its card image: `pnpm lookbook:generate-previews --only=<name>` writes
   `public/images/demo-preview/<name>.webp`; see [Preview images](#preview-images).

## Preview images

Every card on the overview shows `public/images/demo-preview/<name>.webp`, `<name>` being
the demo page. `pnpm lookbook:generate-previews` (from the repo root) writes them: it
builds the lookbook, starts `astro preview` on a free port, opens each demo in
Playwright's Chromium at 1000×700 — the `aspect-10/7` of the card — and saves a WebP
screenshot. `scripts/lookbook/demoPreviews.test.mjs` (`pnpm test:scripts`) fails when a demo
has no image, an image has no demo, or an image has another size. Starting `astro preview`
itself needs Linux or macOS: the run ends it through its process group, which Windows lacks.
On Windows start the lookbook yourself and pass its URL with `--url`.

| Flag | Effect |
| --- | --- |
| `--only=<name>,<name>` | only these demos |
| `--url=<lookbook-url>` | use a running lookbook — the URL of its `/lookbook` page, e.g. `http://localhost:4321/lookbook` from `pnpm lookbook` — instead of starting one |
| `--headed` | show the browser window |
| `--timeout=<ms>` | how long a demo may take to signal, 30000 by default |
| `--strict` | a demo that logs a console error fails as well |
| `--allow-webgl2` | write the previews even without a WebGPU adapter, rendered with WebGL 2 |

A demo fails when it does not signal in time, when its page throws an unhandled exception,
or when the screenshot has another size. A failed demo keeps its old image, and the run
exits with 1. Console errors are listed under the demo and counted in the closing line;
the image is written anyway, and `--strict` fails such a demo as well. The run prints whether
Chromium found a WebGPU adapter. Without one three.js would render with WebGL 2, which looks
different from the committed images, so the run writes nothing and exits with 2;
`--allow-webgl2` writes them anyway. On Linux the run asks Chromium for its Vulkan backend,
which is how the headless shell finds an adapter there; on macOS and Windows Chromium
picks its backend itself.

The screenshot is taken when the page dispatches `lookbook.generatePreview` on the
`document`; the event needs no `detail`, and when it has one the generator prints its
`trigger`. `VanillaDemo.astro` does that `DEFAULT_PREVIEW_DELAY_MS` (5 s) after the page
started. A demo that knows better takes over:

```ts
import {deferPreview} from '~demos/utils/demoPreview';

const preview = deferPreview(); // synchronously, before the first await of the script
// … build the scene, load the textures …
preview.ready(display); // the event follows the next frame the display renders
```

`ready()` takes every display of the page, or none (then it waits two animation frames).
A `deferPreview()` after the event fired only logs a warning. `first-sprite.astro` is the
example.

`?preview=1` is the URL the generator opens: it hides the navbar like `?ui=0` and the
`<demo-ui>` layer as well, so the image shows what the demo draws.

## The landing page

`/` is a showcase, not documentation: `src/pages/index.astro` with its own layout
`layouts/LandingLayout.astro` and the stylesheet `styles/landing.css`. The text and links are
plain HTML; three `Display`s of the library draw the moving parts over it, and a page needs none of
them to read. The design is `docs/superpowers/specs/2026-12-01-landing-page-design.md`.

| Scene | Module | What it draws |
| --- | --- | --- |
| layer stack (hero) | `src/landing/layerStack.ts`, with `stackPose.ts` and `stackFraming.ts` | four planes in depth as stage art, turned by hover or swipe, swaying on its own |
| sine scroller | `src/landing/scrollerBand.ts`, with `scrollerText.ts` | the band's text through `writeText()` and `wave()`, with a critter on it |
| horde and comic critter | `src/landing/horde.ts`, with `hordeTracks.ts` and `critterTimeline.ts` | 50 critters hopping on four tracks across the page, and the one in the comic panel, on a click-through canvas that scrolls with the page |

`sceneHost.ts` is the lifecycle: it loads the scene code after the first paint, mounts each scene
into its `[data-scene]` box (the horde alone mounts on `document.body`, as a click-through layer
over the page), and puts the still back when a scene fails. `sceneShell.ts` is what
all three scenes share: canvas, listeners, motion preference, lost-context wiring
and `dispose()`. `landingData.ts` computes the asset chips and the cut of the demo list for the
lookbook strip, so the demo count is never typed in. Under `prefers-reduced-motion: reduce` nothing
sways, scrolls or hops; the critters stand and blink, and turning the stack by hand stays.

The art is generated by `assets-src/landing/generate.mjs` (`pnpm lookbook:assets --only=landing`)
into `public/assets/landing/`, documented in `assets-src/README.md`, "landing". The fonts of the page
come from `@fontsource` packages and are self-hosted. The stills are covered in the next section.

## Landing page stills

Each live scene of the landing page (`src/pages/index.astro`) has a still in its box:
`public/images/landing/layer-stack.webp`, `scroller.webp` and `comic.webp`. A visitor sees it while
the scene loads, and in its place for good without JavaScript, without WebGL 2, or after a lost
context. `pnpm lookbook:generate-landing-stills` (from the repo root) takes them from the running
scenes: it builds the lookbook, starts `astro preview`, opens the landing page in Playwright's
Chromium at a device pixel ratio of 2, hides everything but the canvas of the scene, and saves what
it draws as a lossless WebP on a clear ground — the page around the box shows through it, as around
the canvas.

| Still | How it is taken |
| --- | --- |
| `layer-stack` | under reduced motion, which holds the stack in the middle pose of its sway; in a box made large enough for the scene to frame the whole stack unpanned. The still is centred on the point the camera turns about; `landing.css` places and pans it as the scene frames that pose (`stackFraming.ts`, whose spec holds the two numbers of the stylesheet to it) |
| `scroller` | in motion, at 1920 px, the band unturned: the text mid-wave, from the visible left edge of the band; a wider band shows black past it. The critter on the band sits outside the band's box and is left out |
| `comic` | under reduced motion, at 1440 px, where no critter of the horde stands near the panel; the box unturned around the middle of the turned one, and `landing.css` turns the still back upright |

A critter blinks now and then: the stack and the comic critter are taken nine times, 0.3 s
apart, and the capture that came out most often — the open eye — is kept. A still is written only
when its scene drew; one that fails keeps its old file, and the run exits with 1.
`scripts/lookbook/landingStills.test.mjs` (`pnpm test:scripts`) fails when a still has no
`<img>` on the page, or its size is not twice the `width` and `height` of its `<img>`: after a new
still, set the tag to half the size the run prints.

| Flag | Effect |
| --- | --- |
| `--only=<name>,<name>` | only these stills |
| `--url=<site-url>` | use a running site — the root, e.g. `http://localhost:4321` from `pnpm lookbook` — instead of starting one |
| `--headed` | show the browser window |
| `--timeout=<ms>` | how long a scene may take to draw, 30000 by default |

## Navbar view transitions

Going from the explorer to a demo and back morphs the navbar through cross-document view
transitions: the rainbow line rolls the explorer's header up into the top edge of the demo,
and pulls it down over the demo title on the way back. Everything else crossfades. Both
layouts opt in through `src/styles/view-transitions.css`, which also holds the timing, the
keyframes and the rules both directions share.

The pseudo-elements of a transition take the styles of the page it ends on. The demo layout
therefore imports the choreography into a demo (`view-transitions-into-demo.css`), the
explorer layout the one back (`view-transitions-to-explorer.css`), and neither has to know
where it came from.

The browser pairs elements by `view-transition-name`. Each name is set in the component
that owns the element:

| Name | Explorer | Demo |
| --- | --- | --- |
| `lb-curtain` | the header (`LookbookHeader`) | `.demo-nav-curtain`, 0px high (`DemoNavBar`) |
| `lb-rainbow` | the rainbow line under the header | the rainbow line at the top |
| `lb-logo` | the twopoint5d logo | the twopoint5d logo |
| `lb-wordmark`, `lb-search` | the lookbook wordmark, the search button | — |
| `lb-caption-pre`, `lb-caption-post`, `lb-demo-title` | — | "a", "demo::", the title |
| `lb-dialog` | the open search dialog | the open demo dialog |

A name that occurs twice in one page makes the browser skip the whole transition, without an
error. `scripts/lookbook/navViewTransitions.test.mjs` (`pnpm test:scripts`) holds each page
to this table and the stylesheets to the names. A new navbar element either gets a name, a
row here and a place in both choreographies, or stays part of the root's crossfade.

Under `prefers-reduced-motion: reduce`, and in a browser without cross-document view
transitions, navigation is a plain page switch.

## The dialog of a demo

The logo in the navbar of a demo opens its dialog (`DemoNavBar.astro`): the `description` of the
demo's JSON beside the links, or above them on a narrow screen. The description is the part that
scrolls. `Markdown.astro` renders it as the page is built, in the prose of the guides
(`src/styles/prose.css`).

The frame is the web component `<rainbow-frame>` (`src/components/rainbow-frame/`), a WebGL 2
canvas without three.js that draws only while the dialog is open. What it does depends on the
browser:

| Browser | Frame | Content |
| --- | --- | --- |
| draws HTML into a canvas (HTML-in-Canvas, Chrome and Edge from 157) | flames | goes through the shader and glitches in a few patches, still real HTML |
| WebGL 2 alone | flames | lies under the canvas, untouched |
| `prefers-reduced-motion: reduce` | flames, as a still | lies under the canvas, untouched |
| no WebGL 2, or the context is lost | a yellow line | untouched |

HTML-in-Canvas is young: the component asks for each method it calls before it relies on it, and
any error of it ends in the plain frame, with a warning in the console.

## The Probierstube

`/try/` (`pages/try.astro`) takes the art a visitor drops — or picks through the file button of the drop zone —
and draws it live beside the TypeScript that builds the same scene. No file leaves the browser, and nothing is
stored: files are read through `File.text()`, `createImageBitmap()` and `URL.createObjectURL()`, and every object
URL is revoked when its drop is replaced. The page owns one `Display` on one `<canvas>`, created once; a drop or a
setting rebuilds the scene, never the display. `?debug=1` exposes `window.__try` with the renderer's info.

The modules of `src/try/`:

- `classifyDrop.ts` — which of the five formats a drop is (single image or sprite sheet, Aseprite, Aseprite split by
  layers, TexturePacker, layer files), or the refusal, whose copy is fixed there; Tiled and LDtk are named as coming
- `guessGrid.ts` — the tile grid of an image from its empty columns and rows
- `palette.ts` — the colours of an image and the palette rows of a palette swap
- `settings.ts` — the settings of the GUI per format, and the views that fit it (`viewsFor()`)
- `tryCode.ts` — the code panel's TypeScript, from the input and the settings, with the catalog refs it links
- `readDrop.ts` — reads the dropped files in the page into the `DroppedFile`s `classifyDrop()` takes, plus their pixels
- `tryPage.ts` — the display, the lil-gui panel and the code panel
- `scenes/` — one builder per view behind `TrySceneBuilder` of `scenes/types.ts`; `notice.ts` words the problems of a
  `StageArt` as the one line the visitor reads

The logic modules and `scenes/notice.ts` have Vitest specs (`pnpm nx test lookbook`); the browser modules do not.

### Code samples as golden files

`src/try/code-samples/*.ts` hold the code `tryCode()` writes for a fixture, one file per case. `tryCode.spec.ts`
compares each byte for byte, and `astro check` type-checks them against the built library, so the code panel never
shows a program that does not compile. A change to the generated code changes its sample in the same commit.

### Adding a format

1. A branch of `TryInput` and its recognition, with the refusal copy, in `classifyDrop.ts`, with specs.
2. Its views in `viewsFor()` and its defaults in `settings.ts`.
3. Its code in `tryCode.ts`, with a golden file in `code-samples/` and a case in `tryCode.spec.ts`; a feature the code
   uses joins `CATALOG_REFS`.
4. Its scene in the builders of `scenes/`, its label in `KIND_LABELS` and its GUI controls in `tryPage.ts`.
5. A line in the refusal copy `READS`, so the page tells what it reads.

## Checks

`pnpm nx typecheck lookbook` runs `astro check` over the `.astro` and `.ts` files of the
lookbook and is part of the repo-wide `pnpm typecheck`. `pnpm nx build lookbook` builds
the static site. The library is pulled in as `workspace:*`, so a change in
`packages/twopoint5d` shows up here as soon as it's built.

`pnpm nx test lookbook` runs the specs of the logic helpers under `src/demos/` — the
seeded random, the json checks, the loading of the files, the rigs and the clocks of the
stage mask demos, the scatter, the hand-over, the near shadow map and the panel's counts and cells of the palm grove — with Vitest, under Node without a DOM; the demo pages themselves are
left to the preview generator. `pnpm nx run lookbook:coverage` runs them once with
coverage, held to the thresholds in `vitest.config.ts`, and is part of the gate through
`pnpm test:coverage`. The thresholds count only the modules that `coverage.include` names
one by one: a new module with a spec goes into that list.
