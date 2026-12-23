# twopoint5d.dev launch — design

Status: approved in brainstorming, 2026-11-29

This is the umbrella design for the public launch of `@spearwolf/twopoint5d`: a feature
catalog, the website `twopoint5d.dev` built on top of it, a package for coding agents, and the
launch itself. Each of its parts gets a plan of its own; this document holds what they share
and what was decided.

## Intent

twopoint5d can do far more than anyone sees today, and nobody outside this repository can see
any of it:

- The lookbook (49 demos) is not hosted anywhere. `deploy.yml` publishes the npm package only
  and keeps the lookbook out; the README points to `pnpm lookbook` in a clone.
- The guides (`packages/twopoint5d/docs/*.md`, about 11k lines) explain *how* to call an API,
  thoroughly, but not *which problem a feature solves*, *when not to use it*, or *what it
  combines with*. The lookbook shows a selection of features, not all of them, and not their
  variants side by side.
- The npm package ships `lib/`, `LICENSE`, `CHANGELOG.md` and `README.md` only
  (`scripts/publishNpmPkg/releaseFiles.mjs`). A coding agent in a consumer project sees the
  `.d.ts` files and their TSDoc, nothing else. The agent context of
  `~/spaceland/the-mysterious-forest-hut` (its `CLAUDE.md`) had to point the agent at a local
  clone of this repository to read the guides and demos — a consumer elsewhere has no clone.

**The thesis of the launch: bring your assets, get a game.** Marketplaces such as itch.io sell
2D, 2.5D and 3D game assets to a large crowd of hobby game developers who dream of building
something with them. twopoint5d exists so that such assets work instantly, without a pipeline
of their own. Everything below serves that sentence:

- a human lands on the site, sees what the library does and thinks "we have to use this";
- a human drops their own asset onto the site and sees it running seconds later;
- a coding agent handed the library recognises quickly what it already does for them, which
  features combine with which, and what exists that the user has not thought of yet.

## Goals

1. A **feature catalog** that covers every public feature of the library — what it is for, what
   it is not for, its variants, what it combines with, what it saves a developer from writing
   by hand — readable along two axes besides the module structure:
   - **"I have …"** — the asset at hand: a grid sprite sheet, an Aseprite export, a
     TexturePacker atlas, layered art, renders from eight directions, a GLB, a bitmap font;
   - **"I build …"** — the kind of game or visual: old-school demo effects, endless 2D maps,
     parallax scrollers, 2.5D strategy, boomer shooter, 2.5D racer, adventure/escape room,
     a visual inside a website.
2. **twopoint5d.dev**, one static site with a landing page, the catalog (`/atlas`), the
   lookbook (`/lookbook`), the guides (`/docs`) and the **Probierstube** (`/try`), where a
   visitor drops their own asset files and sees them running.
3. An **agent package**: a skill `using-twopoint5d`, a capability map generated from the
   catalog, and the catalog and guides themselves, shipped inside the npm package, plus
   `/llms.txt` on the site.
4. A **launch plan**: what has to be done before the site is announced, and where it is
   announced.

Success means:

- `pnpm run ci` fails when a public export of the library belongs to no catalog entry, and when
  a catalog entry names an export, a demo or a guide section that does not exist;
- the site deploys from `main` to `twopoint5d.dev`, independently of the npm publish;
- every lookbook demo URL that works today (`/lookbook/demos/<name>`) keeps working;
- in the **briefing eval** (below), a fresh agent that has only the npm package reaches more
  often for the fitting feature, and hand-rolls less, than it does with today's package — a
  measurement that is recorded, not a gate of the launch.

## Non-goals

- **No 1.0 before the launch.** The site launches on a 0.x version; 1.0 is a milestone of its
  own.
- **No `/games` section at launch.** Neon Circuit '84 (`~/spaceland/neon-circuit-84`) and *Die
  geheimnisvolle Waldhütte* (`~/spaceland/the-mysterious-forest-hut`) are released on their own
  schedule. `/games` appears when the first game is out, one entry per released game; neither
  the launch nor the library waits for them.
- **No map importers at launch.** Tiled, LDtk and SpriteFusion support (Trello list
  "demos: 2D maps") is the first milestone after the launch, not a precondition.
- **No genre starter templates at launch.** They follow the importers.
- The catalog replaces neither the guides nor the TSDoc and does not repeat their API
  reference. It links to them.
- No server side: no accounts, no upload, no analytics that need consent.

## Anti-goals

These would make the work a failure even if every page renders:

- a catalog that is stale three releases later because nothing forces it to grow with the
  library;
- a Probierstube that uploads, stores or sends a visitor's files anywhere;
- URLs that skills, articles and agents link to and that later break;
- a landing page that looks like the tool UI of the lookbook, or like a generic SaaS template;
- the launch slipping because it waits for a game, an importer or 1.0.

## Constraints

- **Guides and proposals keep their division** (`packages/twopoint5d/docs/proposals/README.md`):
  guides describe the code as it is, for users; proposals describe ideas and internals, for
  maintainers. The catalog is a third kind of text, for *deciders*, human and agent: what a
  feature is for and when to reach for it. It names no internals, no history, no proposal —
  the same rules as a guide — and it states no API detail a guide owns; it links to the guide
  section instead. The proposals README gets a short paragraph that names the catalog and its
  reader.
- **A new or changed feature changes its catalog entry in the same commit**, as it already does
  its guide section (AGENTS.md, "Deeper docs").
- **The publish pipeline is sensitive.** `scripts/publishNpmPkg.mjs` and `scripts/publishNpmPkg/`
  import only Node built-ins (`builtinImportsOnly.test.mjs`); a release that misses a file cannot
  be repaired on npm. Adding files to the package goes through `releaseFiles.mjs` and its tests.
- **The lookbook's existing checks stay green**: demo metadata tags against the library exports
  (`scripts/lookbook/demoMetadata.test.mjs`), preview images against demos
  (`demoPreviews.test.mjs`), the navbar view transitions (`navViewTransitions.test.mjs`), the
  vendored `rainbow-line` script.
- **Demo art quality** follows the lookbook's standard: high-quality art, `maxPixelZoom` at most
  2, no classic fantasy look.
- **GPU contexts are limited per page** in every browser; a page with many live canvases loses
  some of them. Atlas pages and the landing page must not depend on more live renderers than a
  browser grants.

## Approaches

### Launch scope

| | what a visitor gets on launch day | trade-off |
| --- | --- | --- |
| A — look and browse | landing, atlas, lookbook, docs | smallest; whether *their* assets work, they have to guess |
| **B — my asset runs now** (chosen) | A plus the Probierstube and a recipe per asset format | makes the thesis tangible on day one with the formats the library already reads; no wait for importers or games |
| C — my game starts now | B plus genre starter templates | strongest promise, but the launch waits for several mini-games |

B was chosen: the Probierstube is the moment a hobby developer decides, and it needs nothing the
library lacks today.

### Website and lookbook

| | how | trade-off |
| --- | --- | --- |
| **1 — the lookbook grows into the website** (chosen) | `apps/lookbook` stays the one Astro app; `base` moves from `/lookbook` to `/`; today's pages move under `src/pages/lookbook/`, so the demo URLs stay the same; landing, atlas, docs and Probierstube are new sections | atlas and Probierstube reuse the demo infrastructure (`VanillaDemo.astro`, `demoInit.ts`, `TexturePreview`, the preview generator) and the existing checks; one design, one navigation, one deployment. The app grows, and the landing needs layouts of its own inside it |
| 2 — a new `apps/website` beside the lookbook | the lookbook is built under `/lookbook` and merged into the site at deploy time; the atlas embeds demos by iframe (`?ui=0`) | clean separation and a free start for the design, but two designs to keep in line, the demo infrastructure built twice or imported across apps, and many iframes per atlas page run into the GPU context limit |
| 3 — a separate repository | — | ruled out: the catalog's coverage check against `public-api.ts` belongs in this repository's gate |

1 was chosen.

## Design

### 1. The catalog

**Where it lives:** `packages/twopoint5d/catalog/`, one Markdown file per feature, grouped in
directories by topic. Living in the library package means it ships with the npm package and is
checked against the library's exports in the same gate. The website reads it from there (an
Astro content collection over that directory).

**A feature** is the unit a decider thinks in — "axis billboards", "palette swap", "stage
transitions", "the texture store" —, not a single export. One feature usually owns several
exports (a class, its options type, its events).

**Each entry** carries frontmatter and a short body:

- `id`, `title`, `topic`
- `exports` — the public symbols that belong to this feature
- `assets` — the "I have …" kinds it serves (a closed list in one file of the catalog)
- `builds` — the "I build …" kinds it serves (likewise a closed list)
- `demos` — lookbook demos that show it
- `guide` — the guide section(s) that document it, as `file.md#anchor`
- `combinesWith` — other feature ids, each with a line on what the combination gives
- `variants` — the ways it can look or behave, each with a line, and where one exists, the
  demo or specimen that shows it
- body: *what it is* (two or three sentences), *good for*, *not for* (with the feature to use
  instead), *what it saves you from writing*

**Topics** follow the library's modules, split where a module is too broad for a decider:
display, stages and projections, camera rig, director and transitions, masks and post-process,
sprites (kinds, placements, features), textures and atlases, animation, text, tile maps, stage
art, vertex objects, controls, events. The exact list is the builder's.

**The checks**, as a script under `scripts/` run by `pnpm test:scripts` (and so by
`ci:checks`):

- every symbol `packages/twopoint5d/src/index.ts` publishes belongs to exactly one entry's
  `exports`, or to a short, explicit list of plumbing symbols that need no entry (each with a
  reason);
- every `exports`, `demos`, `guide` anchor, `combinesWith` id, `assets` and `builds` value
  exists;
- the list of "I have …" and "I build …" kinds has no kind without an entry.

### 2. twopoint5d.dev

One Astro app, `apps/lookbook`. The folder and the Nx project keep their name for now, which
spares the scripts, the tags and AGENTS.md a rename; a rename can follow later as a pure
refactor.

| route | content |
| --- | --- |
| `/` | the landing page: the thesis, a hero demo, the way into the Probierstube, the atlas and the docs |
| `/atlas` | the catalog: by topic, by "I have …", by "I build …" |
| `/atlas/<topic>/<feature>` | one feature: what, why, not for, variants side by side, combinations, links to its demos and guide section |
| `/try` | the Probierstube |
| `/lookbook`, `/lookbook/demos/<name>` | today's lookbook, URLs unchanged |
| `/docs/<guide>` | the seven guides, rendered from `packages/twopoint5d/docs/*.md` (guides only, no proposals) |
| `/llms.txt` | the agent entry: what the library is, the capability map, links to the atlas and the docs |

Moving `base` to `/` touches every place that builds a URL from it: the demo metadata's `url`
fields, `makeUrl.ts`, the paths under `public/`, the preview generator and its server, the
navbar and its view-transition test. Old URLs under `/lookbook/assets/…` that external pages may
already link to are the builder's to judge; the demo page URLs must stay.

**Variants on atlas pages** are shown as preview images or short loops, generated the way the
preview generator makes the lookbook's card images, with a click turning one of them into a
live demo. No atlas page needs more live renderers at once than one or two.

**The landing page's look** is decided in a round of its own with mockups, before it is built,
and the maintainer signs the mockups off. It is the one page that is a showcase rather than
documentation, so its plan has two deliverables: the mockups, then — after sign-off — the
page.

*As built (part 6):* the landing page took `/` (`src/pages/index.astro`, with the layout
`LandingLayout.astro`, and the redirect to `/lookbook/` is gone). Three `Display`s draw it with the
library itself — the layer stack, the sine scroller and the horde together with the comic critter;
a box that cannot run its scene shows a still instead (`public/images/landing/`, made by
`pnpm lookbook:generate-landing-stills`). Its own design is
`docs/superpowers/specs/2026-12-01-landing-page-design.md`; where its code lives is in
`apps/lookbook/README.md`, "The landing page".

### 3. The Probierstube (`/try`)

> Taken out again on 2026-12-23 by the maintainer: the wrong direction for the site. See
> `2026-12-23-site-redesign-design.md`.

A visitor drops asset files onto the page and sees them running. Everything happens in the
browser: no file leaves it, nothing is stored.

At launch it reads the formats the library already reads:

- a **grid sprite sheet** (one PNG, frame size entered or guessed) — through
  `TileSetTextureResource`;
- an **Aseprite export** (JSON + PNG, frame tags as animations; split layers) — through
  `AsepriteJson` and `asepriteAtlasAdapter`;
- a **TexturePacker atlas** (JSON + PNG) — through `TexturePackerJson` and
  `texturePackerAtlasAdapter`;
- **layered art** (several full-canvas PNGs, or an Aseprite file exported by layers) — through
  stage art (`ArtLayer`);
- a **single image** as a textured sprite.

What it shows, chosen by the visitor where more than one fits: an animated sprite, the same
sprite as a billboard in a 2.5D scene with a camera to move, layers as parallax, a tile grid.
lil-gui (already a lookbook dependency) holds the settings — pixel zoom, placement, animation
speed, palette swap where it applies.

Next to the running scene a **code panel** shows the TypeScript that builds the same scene with
the visitor's settings, so that what they just saw is one copy away from their own project, and
links to the catalog entries of the features it uses.

A file it cannot read gets a plain message that says which formats it reads; for Tiled and LDtk
maps it says that they are coming, without a date.

### 4. The agent package

Shipped inside the npm package, so that an agent in a consumer project finds it under
`node_modules/@spearwolf/twopoint5d/`:

- `skills/using-twopoint5d/SKILL.md` and its references — modelled on the `using-signalize` and
  `using-eventize` skills: the mental model of the library (a feature set for an existing
  three.js project, not a wrapper), a table *"before you write this yourself, check …"*, the
  combinations that come up in every game, the pitfalls, and links to the guides and atlas
  pages for depth;
- `CAPABILITIES.md` — generated from the catalog: one line per feature, grouped by "I have …"
  and "I build …", each with its exports and the URL of its atlas page;
- `catalog/` and the guides, so that an agent offline has the full reference.

**Which files count as guides**, on the site (`/docs`) and in the package alike: the seven guides
(`sprites.md`, `text.md`, `map2d.md`, `display.md`, `textures.md`, `stages.md`, `stage-art.md`)
plus `resource-lifecycle.md`, whose ownership rules bind users as well. Not `architecture.md`
(internals, for maintainers) and not the proposals. Links from these files into `../src/*.ts` or
elsewhere outside the shipped set are rewritten, at build and at release time, to GitHub URLs at
the release tag of the version (the deploy already tags each published version); on the site,
which shows `main`, they point to `main`.

The skill and the capability map link to `twopoint5d.dev` URLs. Those URLs are a contract from
the launch on, and for every release, not only the latest: a package published a year ago still
links into the site. So the repository keeps a committed record of every site URL any published
package has linked to (appended by the release, never pruned). A check in the gate verifies
that every URL in that record and every URL the current package and site link to resolves to a
page the site builds. A feature that is renamed, merged or removed leaves a stub page at its old
URL that points to where it went (static stubs work on any host; real redirects are not
required).

*As built (part 5):* the record is `apps/lookbook/published-urls.txt`, and the release does not
append to it. The site build protects it instead: `astro build` fails when a URL that a package
file links is missing from the record, and when a recorded URL is no page or no anchor. A
contributor adds the URL in the same commit that adds the link. The build never removes a line.

**Version drift.** The site shows `main`; the latest npm version may lag behind it. Each catalog
entry carries `since` — the first published version that has the feature, or `unreleased` — and
the atlas, the code panel of the Probierstube and the capability map mark a feature that is not
on npm yet, so that copied code does not fail against the installed version. (The catalog
check verifies `since` against the `CHANGELOG.md` of the library.)

Adding these files to the package goes through `releaseFiles.mjs` and its tests (constraints
above). How the skill reaches agents beyond the npm package — a plugin marketplace, a skills
registry — is left for after the launch.

### 5. Hosting and deployment

A workflow of its own (not a job of `deploy.yml`) builds the site after a green CI run on `main`
and deploys it to `twopoint5d.dev`; it does not depend on whether a new npm version was
published. The host is **GitHub Pages** (the repository lives on GitHub; custom domain and
HTTPS are built in; the workflow needs the Pages permission and no secret). `.dev` is on the
HSTS preload list, so HTTPS is mandatory from the first request. The lookbook's `public/` is
about 34 MB today. GitHub Pages serves no HTTP redirects; the stub pages of section 4 cover
moved URLs.

**DNS** for `twopoint5d.dev` is managed by the maintainer at Squarespace. The records GitHub
Pages expects for an apex domain (and for `www`, if used) are set there by the maintainer, from
GitHub's current documentation; the plan lists them as a step for the maintainer, together with
verifying the domain for the GitHub account.

The site shows the docs of `main`. Since the library is published whenever its version changes,
`main` and the latest npm version may differ for a while; the site states which version it
documents.

### 6. The briefing eval

About a dozen briefs of the kind a person gives a coding agent ("a parallax background for a
landing page", "a top-down game with a tile map and a text HUD", "a pixel-art scene that stays
sharp on every screen", "a menu with scene transitions", "I bought this asset pack, make a
playable scene from it"). A fresh agent with only the packed npm package (no clone of this
repository) works on each; the record notes which features it used and what it wrote by hand
that the library offers. Run once on today's package and once on the package with the agent
files; the difference is the measure of goal 3. Manual, not part of CI. The briefs and the
records live in the repository.

*Run (2026-12-08):* the briefs and the procedure are in `docs/briefing-eval/` (part 5). The first
run of the 24 runs, on the package built from `main` at fc3b97c6, is recorded in
`docs/briefing-eval/records/2026-12-08-0.25.0-baseline.md` and `…-treatment.md`: 16 hand-rolled
features without the agent files, 5 with them; the treatment invoked the skill in all 12 briefs.
A second treatment run after the skill took in those findings (`…-treatment-2.md`) counted 5
against 19 for the baseline judged again: the four gaps it was changed for were gone, others took
their place, and the judges alone differ by about three.
Skill wording fixes the records suggest must land before the 0.x release that ships the skill
(section 7, step 1).

### 7. The launch plan

1. **Ready** — the open cards of the Trello list "Public Release" (board "twopoint5d", read
   2026-11-29): "create LANDINGPAGE app" (this design), "create LICENSE file for each
   package/sub-project", "revise the license information for all gfx assets", "update README"
   (to point to the site), "docs" (this design), "newsletter | bluesky | mastodon channel?" and
   "dev.to intro article/ anouncement" (step 3). The site, the catalog, the Probierstube and the
   agent package done; the briefing eval run. **A 0.x release of the library that carries the
   agent package** (skill, capability map, catalog, guides) is published before the launch, so
   that an agent finds them on launch day; it is published only on the maintainer's explicit
   instruction. The briefing eval is a measurement, not a gate: its result is recorded, and it
   does not hold the launch back.
2. **Soft launch** — the site live under `twopoint5d.dev` without an announcement; a few people
   asked to try the Probierstube with their own assets; what they stumble over fixed.
3. **Launch** — an introduction article (dev.to, Trello card), posts on Bluesky and Mastodon,
   the three.js forum's showcase, r/threejs; the article is built around the thesis and the
   Probierstube.
4. **After** — the importer milestone gets its own announcement ("your Tiled/LDtk maps now run
   instantly"), with an itch.io devlog; a game jam on itch.io once the genre starters exist.

### 8. Milestones after the launch

| milestone | content | depends on |
| --- | --- | --- |
| map importers | Tiled, LDtk, possibly SpriteFusion; catalog, Probierstube and docs grow with them | the launch structure |
| genre starters | a template per kind of game, some built with CC0 marketplace assets to prove the thesis | the importers, for the map-based kinds |
| 1.0 | the API promise | nothing above |
| `/games` | one entry per released game | each game's own release |

## Order of work inside the launch

1. the catalog format, its checks, and the entries (the foundation everything else reads)
2. `base` to `/` and the lookbook under `/lookbook`, URLs unchanged
3. `/docs` and `/atlas`
4. the Probierstube
5. the agent package and `/llms.txt`, and the briefing eval
6. the landing page, after its design round
7. hosting and deployment, then the launch plan's steps

Each of 1–6 gets a plan of its own.

## Left to the builder

- the exact topic list and the file layout inside `catalog/`
- the closed lists of "I have …" and "I build …" kinds, as long as they cover the ones in
  Goals
- the plumbing allowlist of the coverage check, each entry with its reason
- how atlas variant previews are generated and stored
- the Probierstube's UI layout, its heuristics for guessing a grid's frame size, and the shape
  of the generated code
- whether old `/lookbook/assets/…` URLs get stub pages or copies
- the brief list of the eval, the agent and model it runs with, and the format of its records
