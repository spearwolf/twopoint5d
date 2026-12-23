# twopoint5d.dev landing page — design

Status: approved by the maintainer, 2026-12-01. The look, the order of the page and the way into the
Probierstube are superseded by `2026-12-23-site-redesign-design.md`; what this document says of the scenes, their host
and their stills still holds.

Part 6 of the launch (`2026-11-29-twopoint5d-dev-launch-design.md`, "Order of work inside the
launch"). The umbrella design holds what this page shares with the rest of the site; this
document holds what is the landing page's own.

## Intent

`/` is the one page of the site that is a showcase rather than documentation. A visitor who
lands there should get, within the first screen, *what twopoint5d is* — flat art set into a real
three.js scene — and feel that it is made by people who care about pixels, comics and a bit of
anarchy rather than by a SaaS template. Only after that does the page offer the way in: drop
your own files into the Probierstube, browse the lookbook, read the atlas and the docs.

The page is rendered with twopoint5d itself. Every moving part of it is the library at work, so
the page is its own first demo ("eat your own dogfood").

## Goals

1. Replace the redirect `/` → `/lookbook/` with the landing page.
2. Build the approved mobile direction **"D · Beton-Zine"** (below) and a desktop version of it.
3. Render its four moving parts live with twopoint5d:
   - the **layer stack**, a scene of flat layers in real depth that the visitor turns by hover
     or touch, with a frame-animated critter in it;
   - the **sine scroller** "2D ART → 3D SPACE → THREE.JS → NO PIPELINE →";
   - the **horde**, 50 critters (5 colours × 10) that hop with shadows in big arcs across parts
     of the page;
   - the **comic critter** in the "got assets?" panel.
4. Lead the visitor to `/try`, `/lookbook`, `/atlas` and `/docs`, and to the GitHub repository.

## Non-goals

- No new library feature. The page uses the library as it is; if something is missing, the
  page does without it (see Approaches).
- No changes to the look of the lookbook, the atlas, the docs or the Probierstube. Their shared
  header stays as it is; the landing page has its own.
- No server side, no analytics, no cookie banner (umbrella design, Non-goals).
- No `/games` teaser.

## Anti-goals

- A page that looks like the lookbook's tool UI, or like a generic SaaS template (umbrella
  design, Anti-goals). Rounded cards, gradient blobs, a centred hero with two buttons — all
  out.
- "Bring your own assets" as the first message. The thesis of the first screen is 2.5D on 3D;
  the assets come second.
- A page whose text or links depend on WebGL/WebGPU, JavaScript or a successful asset load. The
  scenes decorate and demonstrate; the content is HTML.
- A page that drains a phone: scenes that keep drawing while off screen, or a horde that
  stutters the scroll.
- Unity named by name. The jab is friendly and anonymous.

## Constraints

- **Dogfooding.** The four moving parts are drawn by twopoint5d `Display`s. CSS may place,
  rotate and clip a canvas; it does not fake what the scene shows.
- **GPU contexts are limited per page** (umbrella design, Constraints). The page uses at most
  three `Display`s; see Design §3.
- **The library has one canvas per `Display`** and no scissor or multi-viewport API (no
  `scissor`/`setViewport` in `packages/twopoint5d/src`). A `Display` builds its renderer with
  `alpha: true` (`Display.ts`), so a canvas over HTML is transparent where the scene draws
  nothing.
- **Demo art quality** (umbrella design, Constraints): high-quality art, `maxPixelZoom` at most
  2, no classic fantasy. The 16×16 critter of the mockups is a placeholder and does not ship.
- **No third-party requests.** Fonts are self-hosted, not loaded from Google Fonts — a German
  site that embeds Google Fonts from Google's servers sends the visitor's IP address to a third
  party without consent.
- **The site's checks stay green**: `siteBase.test.mjs` asserts the redirect today and changes
  with it; the URL contract (`urlContract.ts`) keeps `/` a page.
- **Copy is English**, like the rest of the site.

## Approaches

How the moving parts get onto the page with twopoint5d:

| | how | trade-off |
| --- | --- | --- |
| **1 — one canvas per moving part** (chosen) | the layer stack and the scroller get a `Display` each; the horde and the comic critter share a third, a fixed, viewport-sized, click-through canvas that draws in page coordinates; an `IntersectionObserver` stops a scene that is off screen | needs nothing the library lacks today; three contexts are far below what browsers grant; the library is shown live three times |
| 2 — one canvas for the whole page | one fixed canvas, every scene follows its DOM anchor by scroll sync | the purest dogfood, but it needs multiple viewports per `Display`, a library feature that does not exist; the launch would wait for it |
| 3 — only the hero live | scroller and horde as CSS animation | cheapest, and misses the point of dogfooding |

1 was chosen by the maintainer (2026-12-01). 2 can come later as a library feature; the page
can move to it without a change of look.

## Design

### 1. The approved look

The mockup round ran on a claude.ai design canvas
(<https://claude.ai/artifact/ReZqWaUjkHLLT5GvDTjtdU>, private to the maintainer). Its board
**"D · Beton-Zine (B+C, brutal)"** is approved for mobile (390 px wide). Directions A, B and C on
the same canvas are superseded. The canvas is private, so everything a builder needs from board D
is written down in this document: the order and copy in §2, the sizes in §3 and §6, the horde's
tracks in §3.3.

The look: 16-bit arcade HD meets unpolished graffiti — comic panels, torn xerox scraps, digital
collage, a touch of anarchism and horror art, not disturbing, just not cosy. Brutalist layout:
things bleed off the edge, overlap, sit at angles; no centred column of cards.

Palette, as in the mockup: concrete grey-black ground (`#1c1c21`), off-white (`#f5f5f0`), acid
green (`#b6ff3b`), hot pink (`#ff3d8b`), warning yellow (`#ffd400`), black outlines. Type: a
condensed poster face for headlines (Anton in the mockup), a stencil face for the call to
action (Allerta Stencil), a mono face for code and captions (IBM Plex Mono), a grotesque for
body text (Space Grotesk), a marker/spray face for hand-written notes. All self-hosted.

### 2. The page, top to bottom (mobile)

1. **Navigation**: a black block at the top right, `[atlas] [lookbook] [docs] [try]`, `[try]`
   in pink and linking to `/try/`.
2. **Logos**: the navbar logo (`apps/lookbook/src/images/twopoint5d-logo.svg`) rotated −90°
   along the left edge; the older logo (`packages/twopoint5d/twopoint5d-logo.png`) as a free
   sticker, rotated about 9°, with a hard drop shadow. No box around either.
3. **Hero**: kicker `// 2.5D ON THREE.JS`; headline `FLAT / ART. / DEEP / SPACE.` in the
   poster face at about 112 px, bleeding off the right edge, `DEEP` outlined pink, `SPACE.`
   pink.
4. **Layer stack** (live, §3.1): four planes in depth, each labelled with a file name and its z
   (`sky.png · z −210`, `city-far.png · z −120`, `city-near.png · z −30`,
   `critter.aseprite · z 70`). Caption `fig. 1 — one scene, four PNGs, one camera` and
   `↔ hover or swipe to turn`; a marker note `← flat layers, real depth. the camera moves, the
   art stays art.`
5. **Sine scroller band** (live, §3.2), tilted about −4°, with a critter sitting on it.
6. **Torn xerox scrap**: "twopoint5d sets flat art into a real three.js scene: sprites,
   billboards, parallax layers, and cameras that move through them. 2.5D, staged, not faked."
   and `$ npm i @spearwolf/twopoint5d`.
7. **"got assets?"** as a pink marker note, then `bring them to life.` as the big green drip
   headline; a comic panel with the comic critter (live, §3.3) and a speech bubble
   "drop your sprites here, human."; the call to action `DROP YOUR FILES →` to `/try/`, and
   "The Probierstube runs them on the spot. Nothing leaves your browser."
8. **Asset chips**: grid sheet, Aseprite, TexturePacker, layered art, 8 directions, GLB, bitmap
   font — each links to its "I have …" view of the atlas.
9. **Horde label** `one sprite sheet, a whole horde →`.
10. **Lookbook strip**: outlined heading, `<N> demos. live.`, horizontally scrolling preview
    images of five demos, `+<N−5> more →` to `/lookbook/`. N is counted from the demo list at
    build time, never typed in.
11. **01 / 02 / 03 rows**: ATLAS, LOOKBOOK (inverted), DOCS, each with one line on what it is.
12. **The jab**, a pink block: `NO SPLASH SCREEN.` — "No editor to install. No launcher, no seat
    license, no export button. Your game is a web page — and so is this one."
13. **Footer**: "this page is rendered with twopoint5d." and a black GitHub button with the
    GitHub mark, linking to `https://github.com/spearwolf/twopoint5d`.

### 3. The live scenes

Three `Display`s, never more on this page.

**3.1 The layer stack.** A `Display` in the hero, sized to its box. Its scene is stage art
(`StageArt`): four full-size layers at the z values the labels name, with the critter as an
animated sprite (frame-based animation from an Aseprite export) on the front layer. A
perspective camera looks at the stack. With a mouse, the pointer position turns the stack
(about −85°…+10° around y, a tilt around x); on touch, a horizontal swipe on the canvas turns
it, a vertical swipe scrolls the page. While nobody touches it, it sways slowly on its own. The
labels are drawn in the scene as bitmap text, so they turn with their planes. The scene draws on
demand (`FramePacer`): the sway and the critter's animation run at the steady rate, nothing
more.

**3.2 The sine scroller.** A `Display` in the band, the band's tilt done by CSS on the canvas.
The text is written once with `writeText()` from a bitmap font into a sprite kind with
`wave({weight: 'uniform'})` and scrolls endlessly — the lookbook's `sine-scroller` demo is the
pattern. The critter on the band is a sprite in the same scene.

**3.3 The horde and the comic critter.** A third `Display` on a click-through canvas over the
content (`pointer-events: none`). An orthographic camera maps one scene unit to one CSS pixel,
and the sprites live in page coordinates. The canvas is *not* `position: fixed`: it is
positioned absolutely in the page, one viewport tall plus a margin above and below, so the
browser scrolls it together with the content — a critter never trails its track during a fling
on a phone, whose scroll runs off the main thread. When the scroll leaves the margin, the canvas
jumps to the new scroll position and the camera follows it in the same frame. (My call; a fixed
canvas whose camera follows `scrollY` lags the compositor's scroll by a frame or more.)

- The **horde**: 50 critters, 5 colour variants × 10, from one sprite sheet (palette swap or
  tint for the colours), on four hop tracks that run across parts of the page in big arcs.
  Each critter has a shadow on its track's ground line that shrinks and fades as it rises. A
  track is anchored to DOM elements (start and end points read from the layout), so it follows
  a reflow. On mobile, board D has these four tracks (y in CSS px from the top of a 390 px
  wide page):
  1. from the right edge of the scroller band down to the left edge across the xerox scrap
     (y ≈ 1100 → 1350), 6 hops, about 60 px high, 12 critters;
  2. left to right through the "got assets?" block (y ≈ 1550–1600), 5 hops, about 110 px high,
     10 critters;
  3. a row of short hops along the horde label above the lookbook strip (y ≈ 2050), 6 hops,
     about 95 px high, 16 critters;
  4. from the right edge down to the left over the lookbook strip into the 01/02/03 rows
     (y ≈ 2130 → 2420), 5 hops, about 120 px high, 12 critters.

  The tracks may leave the page at either side; a critter that hops off one end comes back in
  at the other.
- The **comic critter**: one critter, anchored to the comic panel, blinking and wobbling.

This canvas draws only while a part of it is on screen; when neither a track nor the panel is
in view it stops.

**Lifecycle for all three.** Scene code and art load after the first paint; the headline and
text never wait for them. An `IntersectionObserver` stops a `Display` whose box is off screen
and starts it again when it returns. A tab in the background draws nothing.

### 4. When things do not work

- **No WebGPU**: the `Display` falls back to WebGL 2, as everywhere in the lookbook.
- **No WebGL 2 either, a lost context, or an art file that fails to load**: the scene's box
  shows a still image of that scene, and the page reads as before. The horde simply does not
  appear.
- **`prefers-reduced-motion: reduce`**: no auto-sway, no hopping, the scroller stands still as
  readable text; the critters stand and blink. Turning the stack by hand stays.
- **No JavaScript**: everything in §2 except the live scenes is there; the stills take their
  place.

### 5. Desktop

The desktop version is the first deliverable of the plan: a new board on the same design canvas
(the claude.ai artifact above, which the agent updates and the maintainer views on any device),
signed off by the maintainer before the page is built (umbrella design §2, "The landing page's
look"). It keeps the mobile page's order and voice; what it does with the extra width — the
layer stack beside the headline, the horde's tracks wider — is that round's to settle.

### 6. Art

The agent draws the art, scripted through Aseprite (`ASEPRITE`, see
`apps/lookbook/assets-src/README.md`), as real assets in the repository's asset pipeline. The
critter is shown to the maintainer as an artifact and signed off before anything is built on
it; the layers and stills are shown with the page. (Decided by the maintainer, 2026-12-01.)

What the page needs:

- the **critter**: one-eyed, tentacled, in the 16-bit HD style of the mockup's placeholder but
  finer: about 32 × 32 art pixels. The horde draws it at pixel zoom 1 (32 CSS px; board D's
  placeholders are 20–36 px), the layer stack, the scroller band and the comic panel at pixel
  zoom 2 (64 CSS px; board D has 48–104 px there). Never a zoom between 1 and 2, never above 2.
  Animations for hop, wobble and blink; five colour variants. (Sizes my call.)
- the **four layers** of the stack: sky, far city, near city, and the critter's layer;
- a **bitmap font** for the scroller and the labels (one of the lookbook's own, `chrome-32.fnt`
  or `pixel-8.fnt`, if it fits the look);
- **stills** of the three scenes for §4.

### 7. Where it lives

- `apps/lookbook/src/pages/index.astro`, with a layout of its own (not `SiteLayout.astro`);
  the `redirects` entry in `astro.config.mjs` goes, and `siteBase.test.mjs` changes with it.
- The scene code under `apps/lookbook/src/landing/`, one module per scene, plus a small
  lifecycle module that owns the observers and the reduced-motion switch.
- The art under `apps/lookbook/assets-src/landing/` and its outputs under
  `apps/lookbook/public/assets/landing/`.

## Order of work

1. Desktop mockup, signed off.
2. Art: the critter, signed off; then the layers, the font choice and the stills.
3. Page skeleton: route, layout, HTML/CSS of §2 with stills in place of the scenes.
4. Layer stack, then scroller, then horde and comic critter.
5. Fallbacks and reduced motion, checked in a real browser on a phone-sized viewport.

## Left to the builder

- the exact hop tracks of the horde on mobile and desktop, as long as they cross several
  sections in big arcs
- how a track reads its anchor points from the layout and when it re-reads them
- palette swap or tint for the five colour variants
- the font files and how they are self-hosted
- the still images' format and size
- whether the scroller and labels use an existing bitmap font or a new one
