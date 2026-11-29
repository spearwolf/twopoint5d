# Lookbook at the site root Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/lookbook` serves a site from `/` (Astro `base: '/'`), with today's lookbook under `/lookbook/` and every demo page still at `/lookbook/demos/<name>/`, so that the later sections (`/atlas`, `/docs`, `/try`, the landing page) can be added beside it.

**Architecture:** The explorer and the demo pages move with `git mv` from `src/pages/` to `src/pages/lookbook/`; with `base: '/'` their routes come out unchanged. `public/` stays where it is and is served from the site root (`/assets/…`, `/images/demo-preview/…`, `/js/…`, `/favicon.svg`), shared by every future section. Every URL the lookbook builds keeps going through `src/demos/utils/makeUrl.ts`, which gains the lookbook's own home URL; a new script spec holds the source to that. Until the landing page exists (part 6 of the launch), Astro's `redirects` sends `/` to `/lookbook/`.

**Tech Stack:** Astro 7.4 (`base`, `redirects`), Node `node:test` specs under `scripts/lookbook/`.

**Spec:** `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md`, "Order of work" item 2, section "2. twopoint5d.dev" (the route table and the paragraph on moving `base`), "Success" (demo URLs keep working) and "Left to the builder" (old `/lookbook/assets/…` URLs).

## Global Constraints

- Every lookbook demo URL that works today (`/lookbook/demos/<name>`) keeps working; so does the explorer at `/lookbook/`.
- The folder `apps/lookbook` and the Nx project `lookbook` keep their names (spec: "a rename can follow later as a pure refactor").
- **Old `/lookbook/assets/…`, `/lookbook/images/…`, `/lookbook/js/…`, `/lookbook/favicon.svg` get neither stubs nor copies.** The lookbook has never been hosted (spec, "Intent"), so no external page can link to them; the files move to the site root, where the atlas and the Probierstube will load them too. This is the builder's decision the spec leaves open — state it in the commit body.
- File-system paths under `apps/lookbook/public/` do not change: `pnpm lookbook:assets`, `assets-src/README.md`, the preview images and the browser tests (`packages/twopoint5d-testing/test/*.test.js`, `ASSETS = '/apps/lookbook/public/assets'`) stay as they are.
- `apps/lookbook/public/js/rainbow-line-v0.6.0.js` stays byte-identical and in place; `RainbowLine.astro` builds its `src` as `${BASE_URL}` + `js/rainbow-line-v0.6.0.js` with one slash between, so with `base: '/'` it is `/js/rainbow-line-v0.6.0.js`.
- The existing checks stay green: `demoMetadata.test.mjs`, `demoPreviews.test.mjs`, `navViewTransitions.test.mjs`, `rainbowLineScript.test.mjs`, `catalog.test.mjs` (it reads the demo ids through `listLookbookDemos()`).
- Code, comments and docs in English; Conventional Commits; `pnpm run ci` passes before every commit (AGENTS.md).

## Review Focus

1. **The root of the dev server and of the build** — `http://localhost:4321/` and `dist/index.html` lead to `/lookbook/`, not to a 404. Pinned in Task 1 (spec asserts the redirect; Step 9 greps the built `dist/index.html`).
2. **The way back from a demo** — the logo in the demo dialog and "Explore LookBook" go to `/lookbook/`, not to `/` (that would land on the redirect and lose the view transition into the explorer). Pinned in Task 1 by the "no bare `BASE_URL`" rule and Step 9's grep of a built demo page.
3. **A hard-coded `/lookbook/…` path that survives the move** — like today's `href="/lookbook/favicon.svg"` in both layouts, which would 404 at the new root. Pinned in Task 1 by the spec that forbids `/lookbook` literals outside `makeUrl.ts`.
4. **Assets a demo resolves at run time** — `stage-art-layer-files` resolves `assetsUrl('stage-art-layer-files/')` against `document.baseURI` and fetches by hand; a wrong base shows only in the browser. Pinned in Task 2 by the strict preview run over that demo.
5. **A route that silently disappears** — a page left behind or moved one level too deep builds without an error. Pinned in Task 1 by the route list compared before and after the move (Steps 1 and 9).

---

### Task 1: Move the lookbook under `/lookbook/` of a site at `/`

**Files:**
- Create: `scripts/lookbook/siteBase.test.mjs`
- Modify: `apps/lookbook/astro.config.mjs`
- Move: `apps/lookbook/src/pages/index.astro` → `apps/lookbook/src/pages/lookbook/index.astro`
- Move: `apps/lookbook/src/pages/demos/` (49 `.astro`, 49 `_*.json`) → `apps/lookbook/src/pages/lookbook/demos/`
- Modify: all 49 `apps/lookbook/src/pages/lookbook/demos/_*.json` (`url` field)
- Modify: `apps/lookbook/src/demos/utils/makeUrl.ts`, `apps/lookbook/src/demos/utils/loadMetadataForDemos.ts:52`, `apps/lookbook/src/demos/utils/demoPreview.ts:34` (comment)
- Modify: `apps/lookbook/src/components/DemoNavBar.astro:20-23,75,99`
- Modify: `apps/lookbook/src/layouts/Layout.astro:20`, `apps/lookbook/src/layouts/VanillaDemo.astro:30`
- Modify: `scripts/lookbook/lookbookDemos.mjs:1-8`, `scripts/lookbook/demoMetadata.test.mjs:39`, `scripts/lookbook/navViewTransitions.test.mjs:91`, `scripts/lookbook/previewServer.mjs:8-9` (comment only)

**Interfaces:**
- Produces: `lookbookUrl: string` exported from `apps/lookbook/src/demos/utils/makeUrl.ts`, equal to `makeUrl('lookbook/')`, i.e. `/lookbook/` under `base: '/'`. Later sections (atlas, docs) link into the lookbook through it.
- Produces: `demosDir` in `scripts/lookbook/lookbookDemos.mjs` points at `apps/lookbook/src/pages/lookbook/demos/`; `listLookbookDemos()` and `listDemoPages()` keep their signatures.
- Unchanged: `BASE_PATH = '/lookbook'` in `scripts/lookbook/previewServer.mjs` — it is now the lookbook's route below the site root rather than Astro's `base`, so `startPreviewServer()` still answers `http://127.0.0.1:<port>/lookbook` and `generateDemoPreviews.mjs` still opens `${baseUrl}/demos/<id>/?preview=1`.

- [ ] **Step 1: Record today's routes**

Before touching anything, build and list every page the lookbook builds, as URLs. Keep the file outside the repo: set `ROUTES_DIR` to the session's scratch directory, and to the same directory again in Step 9 (shell variables do not outlive a command).

```bash
pnpm nx run lookbook:build
(cd apps/lookbook && find dist -name index.html | sed 's|^dist|/lookbook|; s|/index\.html$|/|' | sort) > "$ROUTES_DIR/routes-before.txt"
wc -l "$ROUTES_DIR/routes-before.txt"
```

Expected: 50 lines — `/lookbook/` and 49 `/lookbook/demos/<name>/`.

- [ ] **Step 2: Write the failing specs**

`scripts/lookbook/siteBase.test.mjs` (`describe('the base of the lookbook site')`), reading files with `fs.readFileSync` relative to `import.meta.url` as the neighbouring specs do:

- `it('serves the site from the root')` — `apps/lookbook/astro.config.mjs` matches `/^\s*base:\s*'\/',?\s*$/m`.
- `it('sends the root to the lookbook until the landing page exists')` — the config matches `/redirects:\s*\{\s*'\/':\s*'\/lookbook\/',?\s*\}/`.
- `it('keeps the explorer and the demo pages below pages/lookbook/')` — `src/pages/lookbook/index.astro` exists; `src/pages/index.astro` and `src/pages/demos/` do not; `demosDir` from `lookbookDemos.mjs` ends with `/src/pages/lookbook/demos/`.
- `it('builds every URL of the lookbook through makeUrl.ts')` — walk `apps/lookbook/src/` recursively (`.astro`, `.ts`, skipping `*.spec.ts`); every file except `demos/utils/makeUrl.ts` contains neither `import.meta.env.BASE_URL` nor a string literal starting with `/lookbook` (regex `` /['"`]\/lookbook\b/ ``). Offenders are collected as `<relative path>: <what>` and asserted equal to `[]`, as `demoMetadata.test.mjs` does.

In `scripts/lookbook/demoMetadata.test.mjs:39` the expected url becomes `` `/lookbook/demos/${page}` `` (in the condition and the message). In `scripts/lookbook/navViewTransitions.test.mjs:91` the explorer page is `src('pages/lookbook/index.astro')`.

- [ ] **Step 3: Run the specs to see them fail**

Run: `node --test scripts/lookbook/siteBase.test.mjs scripts/lookbook/demoMetadata.test.mjs scripts/lookbook/navViewTransitions.test.mjs`
Expected: FAIL — `siteBase` on all four cases (the last one names `components/DemoNavBar.astro` for `BASE_URL` and both layouts for `/lookbook`), `demoMetadata` on 49 urls, `navViewTransitions` with ENOENT on `pages/lookbook/index.astro`.

- [ ] **Step 4: Move the pages**

```bash
cd apps/lookbook/src/pages
mkdir lookbook
git mv index.astro lookbook/index.astro
git mv demos lookbook/demos
```

In `lookbook/index.astro` the one relative import becomes `../../images/ball-pattern-dark-blueish-4x-30deck-doubled.webp?url` (every other import of the pages goes through the `~components`, `~layouts`, `~demos` aliases and stays). In each `lookbook/demos/_<name>.json`, `"url": "/demos/<name>"` becomes `"url": "/lookbook/demos/<name>"` — a `sed -i` over the 49 files; nothing else in them changes.

- [ ] **Step 5: Switch the base and add the root redirect**

In `apps/lookbook/astro.config.mjs`: `base: '/'` and `redirects: {'/': '/lookbook/'}`, with a one-line comment that the redirect holds the root until the landing page replaces it. Without an adapter Astro writes it as a static `dist/index.html` with a meta refresh, which any static host serves.

- [ ] **Step 6: Route the lookbook's own links through `makeUrl.ts`**

- `makeUrl.ts`: export `lookbookUrl = makeUrl('lookbook/')` beside `baseUrl` and `makeUrl`, with a TSDoc line (the explorer's URL; the demos lie below it).
- `loadMetadataForDemos.ts:52`: glob `'../../pages/lookbook/demos/*.json'`.
- `DemoNavBar.astro`: both `href={import.meta.env.BASE_URL}` become `href={lookbookUrl}`; the comment at 20-21 says the page lives at `pages/lookbook/demos/<id>.astro` and is served at `/lookbook/demos/<id>/`; `githubUrl` points at `apps/lookbook/src/pages/lookbook/demos/${id}.astro`.
- `Layout.astro:20`, `VanillaDemo.astro:30`: `href={makeUrl('favicon.svg')}` (imported from `~demos/utils/makeUrl.js`).
- `demoPreview.ts:34`: the comment says `/lookbook/demos/<id>/`.
- Comments write such paths bare, without quotes or backticks — the last case of `siteBase.test.mjs` reads a quoted or backticked `/lookbook…` as a literal.
- `scripts/lookbook/lookbookDemos.mjs`: the header comment and `demosDir` name `pages/lookbook/demos/`.
- `scripts/lookbook/previewServer.mjs:8`: the comment over `BASE_PATH` says it is the route of the lookbook below the site root (`apps/lookbook/src/pages/lookbook/`), no longer Astro's `base`.

- [ ] **Step 7: Run the specs to see them pass**

Run: `node --test scripts/lookbook/*.test.mjs scripts/catalog/catalog.test.mjs`
Expected: PASS, every file.

- [ ] **Step 8: Run the lookbook's own checks**

Run: `pnpm nx typecheck lookbook && pnpm nx test lookbook`
Expected: PASS — `astro check` finds no unresolved import after the move.

- [ ] **Step 9: Compare the built routes with Step 1**

```bash
pnpm nx run lookbook:build
(cd apps/lookbook && find dist -name index.html | sed 's|^dist||; s|/index\.html$|/|' | sort) > "$ROUTES_DIR/routes-after.txt"
comm -23 "$ROUTES_DIR/routes-before.txt" "$ROUTES_DIR/routes-after.txt"
comm -13 "$ROUTES_DIR/routes-before.txt" "$ROUTES_DIR/routes-after.txt"
grep -o 'http-equiv="refresh"[^>]*' apps/lookbook/dist/index.html
grep -o 'src="[^"]*rainbow-line[^"]*"' apps/lookbook/dist/lookbook/index.html
grep -c 'href="/lookbook/"' apps/lookbook/dist/lookbook/demos/first-sprite/index.html
ls apps/lookbook/dist/assets/platformer apps/lookbook/dist/images/demo-preview/first-sprite.webp apps/lookbook/dist/favicon.svg
```

Expected: the first `comm` prints nothing (no route lost); the second prints exactly `/` (the redirect is the only new page); the refresh points at `/lookbook/`; the script is `src="/js/rainbow-line-v0.6.0.js"`; the demo page links to `/lookbook/` twice (the dialog's logo and "Explore LookBook"); the `ls` finds all three.

- [ ] **Step 10: Run the gate and commit**

Run: `pnpm run ci`
Expected: PASS.

```bash
git add scripts/lookbook apps/lookbook/astro.config.mjs apps/lookbook/src
git commit -m "feat(lookbook): serve the site from the root with the lookbook under /lookbook" \
  -m "The pages move to src/pages/lookbook/, so every demo keeps its URL. public/ is served from the root now; the old /lookbook/assets/… paths get no stubs, since the lookbook has never been hosted and nothing outside the repo links to them."
```

---

### Task 2: Docs follow the new base, and the demos run under it

**Files:**
- Modify: `AGENTS.md:88-94` (`pnpm lookbook`) and the `pnpm test:scripts` item (names the new spec)
- Modify: `apps/lookbook/README.md:7-12` ("Running it"), `:14-17` ("What's in `src/`"), "Adding a demo" step 2, the `--url` row of the preview table (`:138`), and every other `pages/demos/` path in the file
- Modify: `docs/architecture.md:675-678` (§7 Lookbook)
- Check, change only if wrong: `README.md:155-158`, `packages/twopoint5d/docs/display.md:1308` — both link to `http://localhost:4321/lookbook/…`, which still resolves

**Interfaces:**
- Consumes: the routes and `siteBase.test.mjs` of Task 1.

- [ ] **Step 1: Find every stale path**

Run: `git grep -n -e 'pages/demos' -e 'pages/index.astro' -e "base\` in" -e 'without it the root' -- AGENTS.md README.md docs/architecture.md apps/lookbook/README.md packages/twopoint5d/docs`
Expected: a list of lines; after Step 2 the same command prints nothing.

- [ ] **Step 2: Rewrite them**

What the texts say afterwards, in their existing voice: `pnpm lookbook` serves the site at `http://localhost:4321/`, the root redirects to the lookbook at `/lookbook/` and the demos lie at `/lookbook/demos/<name>/`; `astro.config.mjs` sets `base` to `/`, so `public/` is served from the root (`/assets/…`); the pages live under `src/pages/lookbook/` (`index.astro`, `demos/<name>.astro`, `demos/_<name>.json`, whose `url` is `/lookbook/demos/<name>`); every URL the lookbook builds goes through `src/demos/utils/makeUrl.ts`, which `scripts/lookbook/siteBase.test.mjs` holds. The AGENTS.md sentence on starting the server without port checks or polling stays as it is.

- [ ] **Step 3: Run the demos under the new base**

Run: `pnpm lookbook:generate-previews --only=first-sprite,platformer,stage-art-layer-files,stage-transitions-game-menu --strict`
Expected: all four captured, no console error (`--strict` fails a demo on one). They cover a plain demo, a demo with many asset fetches, the hand-resolved `document.baseURI` fetch, and one with the most demo-to-demo UI. Then discard the images, which the run rewrites: `git checkout -- apps/lookbook/public/images/demo-preview`.

- [ ] **Step 4: Look at it once in the dev server**

Start `pnpm lookbook` once and pass on its URLs. Open `/` (lands on `/lookbook/`), click a card (demo opens, navbar morphs), open the logo dialog and "Explore LookBook" (back at `/lookbook/`, the morph runs backwards), and `/lookbook/demos/first-sprite` without a trailing slash (the demo loads). Stop the server through `pnpm exec astro dev stop` in `apps/lookbook`.

- [ ] **Step 5: Run the gate and commit**

Run: `pnpm run ci`
Expected: PASS.

```bash
git add AGENTS.md apps/lookbook/README.md docs/architecture.md
git commit -m "docs(lookbook): describe the site at the root and the lookbook under /lookbook"
```
