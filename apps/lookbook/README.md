# twopoint5d lookbook

The living documentation of `@spearwolf/twopoint5d`: 65 runnable demos, each linked to its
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
| `/agents/` | for coding agents and whoever sends one: install, the skill, prompts with the games agents made of them ([how](made-by-agents/README.md)), what to read in which order |
| `/changelog/` | the changelog of the library, every release; the footer leads there, no tab of the register |
| `/credits/` | who made the art, the fonts and the software of the site, and under which license; the footer leads there |
| `/llms.txt` | the library on one page of plain text |
| `/docs/<guide>.md`, `/atlas/<topic>/<id>.md`, `/changelog.md` | the Markdown twin of every guide, every atlas page and the changelog (`src/site/markdownTwin.ts`), its links absolute and leading from twin to twin; the page names it in a `<link rel="alternate">` and on the stamp of its poster |

These URLs are a contract: skills, articles and agents link to them. The docs, the atlas and
the changelog are read at build time from outside the app, through the content collections of
`src/content.config.ts`: the guides `packages/twopoint5d/docs/guides.json` lists, the entries of
`packages/twopoint5d/catalog/`, and `packages/twopoint5d/CHANGELOG.md`, which `src/site/changelog.ts`
cuts into its releases. `/llms.txt` makes its capability map from the same entries. The atlas marks a feature
*new* that came with the latest release of the changelog or after it (`isNew()` in `src/site/atlas.ts`). No page keeps a copy
of these texts or reads one from the library's `dist/`, so the dev server shows a saved change at once,
without a build. Guides and entries link to each other as files; `src/site/siteLinks.ts` rewrites
every such link while the Markdown is rendered — to a page of the site, or to the file on GitHub at
`main`. The Nx inputs of `build` and `typecheck` in `project.json` name every file the site reads
from there, which `scripts/nxInputs/lookbookSiteInputs.test.mjs` (`pnpm test:scripts`) checks;
without them Nx would replay an old site after one of them changed. The same spec
fails on a text imported from `dist/`. The docs, the atlas,
the agents page, the changelog and the credits share `layouts/SiteLayout.astro`; a variant of an atlas page shows the preview image of its
demo and runs the demo live on a click, one at a time.

## What's in `src/`

- `pages/lookbook/index.astro` — the overview page, the only page using `Layout.astro`
- `pages/lookbook/demos/<name>.astro` — 65 demo pages, all built on `VanillaDemo.astro`
- `pages/lookbook/demos/_<name>.json` — 65 metadata files, one per demo page
- `pages/docs/` — the guides of the library under `/docs/`
- `pages/atlas/` — the feature catalog under `/atlas/`
- `pages/agents.astro` — the agents page; its commands are those of `site/agentCommands.ts`, which the landing page shows too
- `pages/changelog.astro` — the changelog of the library under `/changelog/`
- `pages/credits.astro` — the credits under `/credits/`, out of `data/credits.json`
- `demos/` — the demo code itself, TypeScript, grouped by demo; the three map2d demos
  share `map2d/`
- `components/` — the lookbook UI: the card grid, the tag cloud, search, and
  `TexturePreview`, the texture preview of the demo pages
- `components/site/` — the pieces of the skin (`EdgeNav`, `PixelEdge`, `CopyBlock`, and `SiteFooter`, which the three
  layouts put below every page but the demos), the cards and badges of the atlas
- `content.config.ts` — the three collections read from `packages/twopoint5d/`
- `site/` — the link mapping and the helpers of the docs, the atlas and the changelog
- `layouts/`
- `data/tag-categories.json` — the ordering of the tag cloud
- `data/credits.json` — origin, maker and license of every asset, see [Credits](#credits)
- `images/`
- `styles/`

Three path aliases resolve into `src/`: `~components/*`, `~layouts/*` and `~demos/*`,
declared in `tsconfig.json`. All 65 demo pages import through them.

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

## Credits

`src/data/credits.json` says of every file the site ships where it comes from and what one may do with it.
An entry covers a group of files of one origin, one maker and one license:

| field | what |
| --- | --- |
| `id`, `title` | the anchor on `/credits/` and the name |
| `origin` | `own` (the maintainer), `ai` (an image model painted it, whatever code did after), `code` (scripts drew it), `other` (somebody else) |
| `license` | a key of `licenses` in the same file: `all-rights-reserved` for `own`, `CC0-1.0` for `ai` and `code` as a rule |
| `by` | who made it; required for `other` |
| `tools`, `note`, `links` | with what, a line about it, and where its maker is found (`{"label": …, "url": "https://…"}`) |
| `files` | globs relative to `apps/lookbook/`; a file belongs to exactly one entry |
| `demos` | the demos that load it: their dialog shows the entry on its tab "Credits" |
| `image` | its picture on `/credits/`, below `public/`; without it the card of its first demo |
| `packages` | the npm packages it comes from, for a font |

`software` lists the libraries. `src/site/credits.ts` reads the file for the dialog and the page.
`scripts/lookbook/assetCredits.test.mjs` (`pnpm test:scripts`) fails on a shipped file without a credit, on
a demo that loads art its dialog does not credit, and on a dependency of the app that no entry names.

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
   among the cards, ascending, 0 when missing; `first-sprite` leads, the open worlds follow it and fill
   the first bands of the wall) and `tags` are optional, per the `IDemo`
   interface in the same file. The text over a poster never scrolls, since that would hold up the
   wheel of the page: `Card.astro` shows the lines and the rows of tags that have room, those of the
   tag filter first, and counts the rest (`+7`). The JSON names no image: the card shows
   `public/images/demo-preview/<name>.webp`. The dialog of a demo page links to the page's own source
   on GitHub; `DemoNavBar.astro` builds that link from the route, so the JSON carries
   none. A tag that starts with a capital letter names an export of
   `@spearwolf/twopoint5d`. `scripts/lookbook/demoMetadata.test.mjs` (`pnpm test:scripts`)
   checks the tags, the tags of `data/tag-categories.json`, that `url` is the page's
   route and that a page which constructs a Display, a fullscreen Display or an
   AdaptiveResolution carries the tag `Display`, `DisplayFullscreen` or `AdaptiveResolution`; a class from three.js needs an entry with its reason there.
   `_textured-sprites.json` shows the full pattern.
4. Credit its art in `src/data/credits.json`: an entry for new files, the name of the demo in `demos` of
   every entry whose files it loads; see [Credits](#credits).
5. Generate its card image: `pnpm lookbook:generate-previews --only=<name>` writes
   `public/images/demo-preview/<name>.webp`; see [Preview images](#preview-images).

## Preview images

Every card on the overview shows `public/images/demo-preview/<name>.webp`, `<name>` being
the demo page. `pnpm lookbook:generate-previews` (from the repo root) writes them: it
builds the lookbook, starts `astro preview` on a free port, opens each demo in
Playwright's Chromium at 1000×700 — the 10:7 of the `<img>` of the card — and saves a WebP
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

## The skin

The site is a wall of posters, not a template: every section floods the window with a colour of its own, type runs behind
and before the art and bleeds over the edge, and nothing is a card in a grid. The design is
`docs/superpowers/specs/2026-12-23-site-redesign-design.md`. What the pages share:

| Piece | What it is |
| --- | --- |
| `styles/skin.css` | the colours, the faces and the small parts: `.wide` and `.tight` (Archivo at its widest and its narrowest), `.frak` (Jacquard 24, a pixel blackletter), `.hand`, `.mono`, `.bar`, `.slab`. `--edge-right` and `--edge-bottom` are the room the register takes |
| `components/site/EdgeNav.astro` | the navigation: a register on the right edge of the window, along the bottom on a phone, a tab per section; the logo; the rainbow line |
| `components/site/PixelEdge.astro` | the tear between two floods, worked out by `site/tornPixels.ts` as the page is built |
| `styles/pages.css` | the docs, the atlas and the agents page: the poster on top, the text on paper |

Every section has its colour, on its tab as on its pages: magenta the lookbook, cyan the atlas, paper the docs, acid the
agents. Class names of the pages must keep clear of Tailwind's utilities (`inline`, `contents`, …), which the pages with
`global.css` load as well.

`components/site/PageMeta.astro`, which all layouts write into their head, says what a page is to a search engine and
what a link to it shows: a demo its preview image and the text of its card, a feature of the atlas its first sentence and
the picture of its first demo, every other page the poster `public/assets/poster/social.jpg`.

## The landing page

`/` is a showcase, not documentation: `src/pages/index.astro` with its own layout
`layouts/LandingLayout.astro` and the stylesheet `styles/landing.css`. The text and links are
plain HTML; six `Display`s of the library draw the moving parts over it, and a page needs none of
them to read.

| Scene | Module | What it draws |
| --- | --- | --- |
| hero | `src/landing/hero.ts`, with `heroCamera.ts` | the poster on top: four painted layers in depth as one `StageArt`. The pointer leans the camera, the scroll drives it in. The words of the headline are HTML, one half behind the canvas and one before it |
| hero splinters | `src/landing/heroShards.ts`, with `heroCamera.ts` and `shardGeometry.ts` | crystals with a black outline that tumble in front of the words and the boxes of the hero, on a click-through canvas over them; they see the scene through the camera of the poster |
| layer stack | `src/landing/layerStack.ts`, with `stackPose.ts` and `stackFraming.ts` | four planes in depth as stage art, turned by hover or swipe, swaying on its own |
| sine scroller | `src/landing/scrollerBand.ts`, with `scrollerText.ts` | the band's text through `writeText()` and `wave()`, with a critter on it |
| horde | `src/landing/horde.ts`, with `critterCrowd.ts` and `hordeTracks.ts` | critters hopping along the top edge of every element with `data-ledge="<crowd> <height>"` (critters per 1000 px of the page, the px of the highest hops, and `left` for a horde from the right), spread in packs and gaps by a noise, on a click-through canvas that scrolls with the page; a click breaks one up with the `Glitch` of the library, and it hops in anew |
| comic panel | `src/landing/comicPanel.ts`, with `critterCrowd.ts`, `hordeTracks.ts` and `critterTimeline.ts` | a horde on the ground of the panel and the critter that speaks in front of it, both clickable; two layers of the parallax of its section |
| beast, gulper | `src/landing/beast.ts` and `gulper.ts`, what each is in numbers, with `creature.ts`, `creatureArt.ts`, `creatureMood.ts`, `beastMood.ts` and `gulperMood.ts`, in `components/site/Creature.astro`, which holds the box and starts the scene: a page writes `<Creature who="beast" class="…" />` and no more. The class gives the box its width; the box caps it so that the creature fits the height of the screen, and the canvas follows the box | the two monsters of the posters in 2.5D: a flat body and a face of sprites on the skeleton of a glTF model. The eye follows the pointer, the camera leans after it — after a finger too —, a click makes it jump, in a link as well, which opens from the rest of its area. The beast is on the 404 as well, the gulper on the atlas |

Below the layer stack, "World without end" is HTML and CSS alone: a slice for each block of an open world, cut
from the preview image of the demo that plays it (`WORLDS` in `landingData.ts`), which opens under the mouse and
the focus and leads to the demo. On a phone the slices lie one below the other. A demo shown there does not hang on the
wall of posters as well.

The two shelves, atlas and docs, and the section below them have a parallax in HTML: `lean.ts` writes where the mouse
is on an element with `data-lean` into `--lean-x` and `--lean-y`, and `landing.css` slips its layers by them; the comic
panel reads the same two for its canvas.

`sceneHost.ts` is the lifecycle: it loads the scene code after the first paint, mounts each scene
into its `[data-scene]` box (the horde alone mounts on `document.body`, as a click-through layer
over the page), and puts the still back when a scene fails. `sceneShell.ts` is what
all scenes share: canvas, listeners, motion preference, lost-context wiring
and `dispose()`. `landingData.ts` computes the asset chips and the cut of the demo list for the
wall of posters, so the demo count is never typed in. Under `prefers-reduced-motion: reduce` nothing
sways, scrolls or hops; the critters stand and blink, and turning the stack by hand stays.

The art is generated by `assets-src/landing/generate.mjs` and `assets-src/poster/generate.mjs`
(`pnpm lookbook:assets --only=landing,poster`) into `public/assets/landing/` and `public/assets/poster/`, documented in
`assets-src/README.md`, "landing" and "poster". The fonts of the page
come from `@fontsource` packages and are self-hosted. The stills are covered in the next section.

## Landing page stills

Each live scene of the landing page (`src/pages/index.astro`) has a still in its box, but for the horde and the
splinters of the hero, which the page does without. That of the hero,
`public/assets/poster/hero-still.webp`, is its layers laid flat by their generator. The others are taken from the
running scenes: `public/images/landing/layer-stack.webp`, `scroller.webp` and `comic.webp`. A visitor sees it while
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
| `comic` | under reduced motion, in a panel of the desktop's size, unturned: the whole canvas with the standing horde and the critter in front, on a clear ground; `landing.css` turns the still as it turns the canvas |

A critter blinks now and then: the stack and the comic panel are taken nine times, 0.3 s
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

Going from one page of the site to another crossfades through cross-document view transitions; the logo and
the rainbow line, which every page has, pass from one to the other. Into a demo and back, the captions and the title
of its navbar move too. All layouts opt in through `src/styles/view-transitions.css`, which also holds the timing, the
keyframes and the rules both directions share.

The pseudo-elements of a transition take the styles of the page it ends on. The demo layout
therefore imports the choreography into a demo (`view-transitions-into-demo.css`), the
explorer layout the one back (`view-transitions-to-explorer.css`), and neither has to know
where it came from.

The browser pairs elements by `view-transition-name`. Each name is set in the component
that owns the element:

| Name | Explorer | Demo |
| --- | --- | --- |
| `lb-rainbow` | the rainbow line at the top (`EdgeNav`) | the rainbow line at the top |
| `lb-logo` | the twopoint5d logo (`EdgeNav`) | the twopoint5d logo |
| `lb-search` | the search button | — |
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
demo's JSON beside the links, or above them on a narrow screen, and on a second tab the credits of the
art the demo loads ([Credits](#credits)). The panel of the tab is the part that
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

## Checks

`pnpm nx typecheck lookbook` runs `astro check` over the `.astro` and `.ts` files of the
lookbook and is part of the repo-wide `pnpm typecheck`. `pnpm nx build lookbook` builds
the static site. The library is pulled in as `workspace:*`, so a change to the code in
`packages/twopoint5d/src` shows up here as soon as it's built (`pnpm build:twopoint5d`, also beside a
running dev server); its docs, catalog and changelog need no build.

`pnpm nx test lookbook` runs the specs of the logic helpers under `src/demos/` — the
seeded random, the json checks, the loading of the files, the rigs and the clocks of the
stage mask demos, the world, the car and the autopilot of the dead mile, the scatter, the hand-over, the near shadow map and the panel's counts and cells of the palm grove — with Vitest, under Node without a DOM; the demo pages themselves are
left to the preview generator. `pnpm nx run lookbook:coverage` runs them once with
coverage, held to the thresholds in `vitest.config.ts`, and is part of the gate through
`pnpm test:coverage`. The thresholds count only the modules that `coverage.include` names
one by one: a new module with a spec goes into that list.
