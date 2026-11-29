# Launch polish round Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Work off every leftover that parts 1–3 of the twopoint5d.dev launch deferred, before part 4 (`/try`) starts: the catalog's content and its check, the demo metadata, the Nx inputs and checks of the site, one focus bug on the atlas pages, and four stale lines of docs.

**Architecture:** No library code changes. The checks under `scripts/` get stricter first (Tasks 1–2), so the content sweeps after them (Tasks 3–5) land under the new rules. The site tasks (6–7) and the docs task (8) are independent of each other and of the sweeps.

**Tech Stack:** `node:test` (scripts), Vitest (lookbook specs), Astro 7 (lookbook), Nx inputs, YAML/Markdown catalog.

**Spec:** `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md` — the umbrella spec. This round is not one of its seven parts; it closes the review leftovers of parts 1–3 (plans `2026-11-29-feature-catalog.md`, `2026-11-29-lookbook-base-root.md`, `2026-11-29-site-docs-and-atlas.md`). One leftover is deliberately not in it: the link from the explorer to the atlas and the docs on phones, which waits for the landing page (part 6).

Every leftover below was checked against `main` (2c68229f) on 2026-11-29; none was stale.

## Global Constraints

- Code, comments and docs in English; Conventional Commits; `pnpm run ci` passes before every commit (AGENTS.md).
- No library source changes, so no `CHANGELOG.md` entry.
- The catalog README is the binding rule for entries (`packages/twopoint5d/catalog/README.md`); a rule this round adds goes there in the same commit as its check.
- Decided by the user on 2026-11-29: the build kind `racer-2-5d` is removed. It stays out until a racer-specific feature or demo exists. This departs from the build list in spec §1; the spec is not edited.
- After editing `.astro` files run `pnpm exec biome check --write <file>` and then `pnpm exec biome format --write <file>`: `check` alone leaves `.astro` formatting unstable.
- Ids, topics and kinds of the catalog are kebab-case: `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`.

## Review Focus

- A body link that does resolve to an entry must keep passing in every spelling the README allows: `tint.md`, `./tint.md`, `../textures/texture-store.md`, `tint.md#anchor`, `README.md` → Task 1 test.
- Kebab-case must accept the ids that exist, digits included (`strategy-2-5d`, `display`), and refuse `fooBar`, `foo_bar`, `-foo`, `foo-`, `foo--bar` → Task 1 test.
- A reference definition inside a fenced block or indented four columns is code, not a link, and must not be refused → Task 2 test.
- The stricter `BASE_URL` check must not flag a local `const BASE_URL = assetsUrl(…)`, as `stage-art-layer-files.astro:163` has one → Task 6 test.
- Starting a second variant while the first runs: the first gets its image back, and focus goes to the new iframe, not to `<body>` → Task 7 browser check.

---

### Task 1: The catalog check holds body links and ids

Today `checkCatalog.mjs:261-268` skips every body link that is a URL, absolute, a bare `#anchor`, not `.md`, or leaves the catalog with `../`, although the README says "a body links to other entries alone". And nothing holds ids to the kebab-case the atlas routes need (Astro slugs the entry id; an id `fooBar` would be served at `foobar`).

**Files:**
- Modify: `scripts/catalog/checkCatalog.mjs` (the link loop at 261-268; the id, topic and kinds checks)
- Modify: `scripts/catalog/checkCatalog.test.mjs`
- Modify: `packages/twopoint5d/catalog/README.md` (field table, `id` row; "The body", last paragraph)

**Interfaces:**
- Produces: offences `${file}: link ${target} is no catalog file` (existing text, now for every non-entry target), `${file}: id ${id} is not kebab-case`, and for `topics.yaml` and `kinds.yaml` an offence in the format those files already report, naming the id and "is not kebab-case".

- [ ] **Step 1: Write the failing tests** in `checkCatalog.test.mjs`, using its existing fixture helpers:
  - `refuses a body link that leaves the catalog`: bodies with `[a](../../docs/sprites.md)`, `[a](https://example.com)`, `[a](/atlas/)`, `[a](#good-for)`, `[a](image.png)` each yield `…: link <target> is no catalog file`.
  - `keeps a body link to an entry in every spelling`: `tint.md`, `./tint.md`, `../textures/texture-store.md`, `tint.md#good-for`, `README.md` yield no offence.
  - `holds ids, topics and kinds to kebab-case`: `fooBar`, `foo_bar`, `-foo`, `foo-`, `foo--bar` each refused; `strategy-2-5d` and `display` accepted.
- [ ] **Step 2: Run** `node --test scripts/catalog/checkCatalog.test.mjs` — the three new tests FAIL.
- [ ] **Step 3: Implement.** In the link loop, every target is resolved against `dir` (an absolute, URL or `#` target counts as unresolved) and must be in `catalogFiles` after its anchor is dropped. The kebab-case test runs on `data.id`, on every topic id and on every id of `assets` and `builds`.
- [ ] **Step 4: Run** `node --test scripts/catalog/` — PASS; `node --test scripts/catalog/catalog.test.mjs` also passes against the real catalog.
- [ ] **Step 5: README.** In the `id` row: "the file name without `.md`, kebab-case; unique in the catalog". The kebab-case rule goes into the `topics.yaml` and `kinds.yaml` bullets of "Layout". In "The body", "the links to the guides go only there: a body links to other entries alone" gets a clause saying the check refuses any other target.
- [ ] **Step 6:** `pnpm run ci`, then commit `test(catalog): refuse body links outside the catalog, and hold ids to kebab-case`.

### Task 2: Reference-style links are refused in the guides and the catalog

`markdownLinkTargets()` (`scripts/catalog/markdown.mjs:99`) sees only inline links, so a `[text][label]` link with a definition `[label]: target` is neither checked by the catalog check nor by `scripts/docs/guideLinks.mjs`. The site's mdast plugin (`apps/lookbook/src/site/siteLinks.ts`) only rewrites `link` nodes, so such a link would also reach the site unmapped. Neither the guides nor the catalog use one today (grep, 2026-11-29). Refusing them is simpler than supporting them in three places.

**Files:**
- Modify: `scripts/catalog/markdown.mjs`, `scripts/catalog/markdown.test.mjs`
- Modify: `scripts/catalog/checkCatalog.mjs`, `scripts/catalog/checkCatalog.test.mjs`
- Modify: `scripts/docs/guideLinks.mjs`, `scripts/docs/guideLinks.test.mjs`
- Modify: `packages/twopoint5d/catalog/README.md` ("The body")

**Interfaces:**
- Produces: `markdownReferenceDefinitions(markdown: string): string[]` in `markdown.mjs`. It returns the label of every link reference or footnote definition (`[label]: …`, `[^1]: …`) on a line outside fences, indented at most three columns, by way of `forEachLineOutsideFences`. Offence text in both checks: `${file}: reference-style link [${label}], write it inline`.

- [ ] **Step 1: Failing tests.** In `markdown.test.mjs`, `markdownReferenceDefinitions`:
  - `[a]: x.md` → `['a']`; `   [b]: https://x` → `['b']`; `[^1]: note` → `['^1']`.
  - The same line inside a backtick fence, a tilde fence, or indented four spaces → `[]`.
  - `see [a](x.md)` → `[]`.

  In `checkCatalog.test.mjs` and `guideLinks.test.mjs`, one test each: a body or guide with `[a][r]` plus `[r]: tint.md` yields the offence.
- [ ] **Step 2: Run** `node --test scripts/catalog/ scripts/docs/` — FAIL.
- [ ] **Step 3: Implement** the function and call it from the body check in `checkCatalog.mjs` and from `checkGuideLinks()`.
- [ ] **Step 4: Run** `node --test scripts/catalog/ scripts/docs/` — PASS, the real guides and catalog included.
- [ ] **Step 5: README** sentence in "The body": links are written inline; a reference-style definition is refused, because the site maps inline links only.
- [ ] **Step 6:** `pnpm run ci`, commit `test(docs): refuse reference-style links in the guides and the catalog`.

### Task 3: Catalog content — one claim, two pairs of whys, the racer kind

**Files:**
- Modify: `packages/twopoint5d/catalog/textures/texture-classes.md`
- Modify: `packages/twopoint5d/catalog/textures/atlas-frames-on-meshes.md`, `textures/texture-store.md`, `sprites/sprite-presets.md`
- Modify: `packages/twopoint5d/catalog/kinds.yaml`, `display/adaptive-resolution.md`, `display/fixed-timestep-loop.md`, `display/fullscreen.md` (and `texture-classes.md`, `atlas-frames-on-meshes.md` again)

- [ ] **Step 1: The `nearest` claim.** In the `why` toward `texture-factory` of `texture-classes.md` (line 26), "a factory without defaults of its own reads every texture `nearest`" is wrong: a class of the call overrules the default of the same breadth (`TextureFactory.ts:153`, constructor TSDoc at 240-244). Rewrite it to say that the default is `nearest` and that a class of the call, `linear` for example, overrules it.
- [ ] **Step 2: Two pairs whose whys say the same from both sides.** README rule: "each with a `why` of its own — what the pair gives, seen from that entry".
  - `texture-classes` → `atlas-frames-on-meshes` (line 20) and back (`atlas-frames-on-meshes.md:24`): the first stays about which classes a padded atlas wants. The way back is rewritten from the mesh's side: a frame repeated on a surface reads seamless with those classes because `sampleAtlasFrame()` takes explicit gradients.
  - `texture-store` → `sprite-presets` (`texture-store.md:48`) and back (`sprite-presets.md:16`): the store's side keeps what `getAsync(id, ['atlas', 'texture'])` hands out. The presets' side is rewritten around what a preset takes from an item: frames, `colorMap` and its `frameBasedAnimations` for the animated preset.
  - Every rewritten why is checked against the guide section the entry links. It must not name a call the code lacks.
- [ ] **Step 3: Remove `racer-2-5d`.** Delete it from `kinds.yaml` and from the `builds` of the five entries that name it. A `builds` that ends up empty is removed entirely (README: "leave out every other field that would be empty"). `scripts/catalog/checkCatalog.test.mjs:311` uses the name only as a fixture and stays.
- [ ] **Step 4: Run** `node --test scripts/catalog/catalog.test.mjs` — PASS (it fails if a kind is listed but unused, or used but unlisted).
- [ ] **Step 5:** `pnpm run ci`, commit `docs(catalog): correct the nearest default, give each side of a pair its own why, drop the racer build`.

### Task 4: Catalog content — call shapes

172 code spans in entries write a call with arguments, 306 with empty parentheses (grep, 2026-11-29). Many argument lists only recite a signature (`upload(renderer)`, `indexOf(name)`, `update(deltaTime)`, `frameAt(tag, seconds)`, `tileKey(x, y)`), which the README forbids ("No option tables and no signatures"). Others are the switch the entry is about (`wave({weight: 'uniform'})`, `setAnchor(0.5, 1)`, `tableFrame({views: 8})`), which "Defaults and values" allows.

**Files:**
- Modify: `packages/twopoint5d/catalog/README.md` ("Defaults and values")
- Modify: the entries under `packages/twopoint5d/catalog/*/` whose spans change

- [ ] **Step 1: The rule**, added to "Defaults and values" in the README: *A call is written with empty parentheses, `setFrame()`. It carries arguments only where their values are the point: the switch of a variant (`wave({weight: 'uniform'})`), the value a sentence is about (`setAnchor(0.5, 1)`), or a literal the reader copies (`getAsync(id, ['atlas', 'texture'])`). Arguments that only name the parameters of a signature are dropped.*
- [ ] **Step 2: The sweep.** List the spans with `grep -rnoE '\`[A-Za-z_.#]+\([^\`)]+\)\`' packages/twopoint5d/catalog --include=*.md | grep -v README.md`. Apply the rule to each one. A sentence that reads worse without its arguments is reworded, not left as a signature. Frontmatter (`why`, `description`) and body alike.
- [ ] **Step 3: Run** `node --test scripts/catalog/catalog.test.mjs` — PASS. Re-run the grep; every remaining span with arguments falls under one of the three cases of the rule.
- [ ] **Step 4:** `pnpm run ci`, commit `docs(catalog): write calls bare unless their arguments are the point`.

### Task 5: Demo metadata names what the demos use

21 demo pages call `new Display(` without the tag `Display`. They are boomer-shooter-corridor, platformer, rope-bridge, sine-scroller, stage-masks-flashlight, stage-masks-frozen, stage-masks-heat-haze, stage-masks-matte-3d, stage-masks-matte-ink, stage-masks-matte-threshold, stage-masks-portal, stage-masks-resolution, stage-masks-rift, stage-masks-shared, stage-masks-spotlight, stage-masks-without-director, stage-post-process-etching, stage-transitions-gallery, stage-transitions-game-menu, swaying-grass and ui-panels. Two more gaps:
- `swaying-grass` constructs an `AdaptiveResolution` without the tag.
- `platformer` and `boomer-shooter-corridor` pass `fullscreen:` to `new Display()` without `DisplayFullscreen`.

`_sine-scroller.json` credits the pixel zoom to the `OrthographicProjection`. The page sets `display.pixelZoom` on every resize (`sine-scroller.astro:63`), and the projection is built with `pixelZoom: 1` (line 68).

**Files:**
- Modify: `scripts/lookbook/demoMetadata.test.mjs`
- Modify: the 21 `apps/lookbook/src/pages/lookbook/demos/_<name>.json` above, `_sine-scroller.json` (`description`)
- Modify: `apps/lookbook/src/data/tag-categories.json` if a new tag is not listed yet (`AdaptiveResolution`, `DisplayFullscreen` → category "Display, Stage and Projections")

**Interfaces:**
- Produces: a test `tags what the page constructs` in `demoMetadata.test.mjs`. Its table maps a source pattern of `<name>.astro` to the tag it requires: `/\bnew Display\(/` → `Display`, `/\bnew AdaptiveResolution\(/` → `AdaptiveResolution`, `/\bnew Display\([^;]*\bfullscreen:/s` → `DisplayFullscreen`. An offence reads `<name>: constructs <what>, tag <tag> missing`.

- [ ] **Step 1: Write the test.**
- [ ] **Step 2: Run** `node --test scripts/lookbook/demoMetadata.test.mjs` — FAIL, listing exactly the 24 gaps above.
- [ ] **Step 3:** Add the tags. For `_sine-scroller.json`, rewrite the opening sentence of `description` so the page sets `display.pixelZoom` on every resize and the `OrthographicProjection` keeps a `pixelZoom` of 1. Check "pixel art at a whole-number scale" against what `Display#pixelZoom` does with the fraction the page hands it (`packages/twopoint5d/docs/display.md`), and keep the phrase only if it holds.
- [ ] **Step 4: Run** `node --test scripts/lookbook/` — PASS.
- [ ] **Step 5:** `pnpm run ci`, commit `fix(lookbook): tag the Display, its fullscreen and its adaptive resolution where the demos use them`.

### Task 6: The site's Nx inputs and its BASE_URL check

`src/site/siteLinks.spec.ts` imports `siteLinks.ts`, which imports `packages/twopoint5d/docs/guides.json`. But the inputs of `lookbook:test` and `lookbook:coverage` (`apps/lookbook/project.json:43-61`) name only `{projectRoot}/src/**/*`, so a changed `guides.json` replays a cached spec run. `scripts/lookbook/siteBase.test.mjs:51` catches `import.meta.env.BASE_URL` but not `const {BASE_URL} = import.meta.env`.

**Files:**
- Modify: `apps/lookbook/project.json` (`test`, `coverage` inputs)
- Modify: `scripts/nxInputs/lookbookSiteInputs.test.mjs`
- Modify: `scripts/lookbook/siteBase.test.mjs`

- [ ] **Step 1: Failing tests.**
  - In `lookbookSiteInputs.test.mjs`, for `test` and `coverage`: every file outside `apps/lookbook/` that a module under `apps/lookbook/src/site/` imports must be in `nx show target inputs lookbook:<target> --json`. To find them, read the relative import specifiers of `src/site/*.ts` and keep those that resolve outside the app. Today that is `guides.json`, `kinds.yaml` and `topics.yaml`. The test asserts the list is non-empty, so a broken resolver cannot pass by finding nothing.
  - In `siteBase.test.mjs`, the offender check also reports `/\{[^}]*\bBASE_URL\b[^}]*\}\s*=\s*import\.meta\.env\b/` and `import.meta.env['BASE_URL']`. A local `const BASE_URL = …` stays allowed. Test the matcher on these three strings by extracting it into a small function of the spec file.
- [ ] **Step 2: Run** `node --test scripts/nxInputs/lookbookSiteInputs.test.mjs scripts/lookbook/siteBase.test.mjs` — the inputs test FAILS for `test` and `coverage`; the BASE_URL matcher tests FAIL.
- [ ] **Step 3: Implement.** Add `"{workspaceRoot}/packages/twopoint5d/docs/guides.json"`, `"{workspaceRoot}/packages/twopoint5d/catalog/kinds.yaml"` and `"{workspaceRoot}/packages/twopoint5d/catalog/topics.yaml"` to both input lists, and widen the matcher.
- [ ] **Step 4: Run** the same command — PASS.
- [ ] **Step 5:** `pnpm run ci`, commit `fix(lookbook): make the site's specs see the files they read, and catch a destructured BASE_URL`.

### Task 7: Focus stays with the variant that runs live

The script of `apps/lookbook/src/pages/atlas/[topic]/[feature].astro:160-182` hides the clicked `.variant-start` button. The focused element vanishes and focus falls back to `<body>`, so a keyboard user who pressed Enter has to tab through the page again.

**Files:**
- Modify: `apps/lookbook/src/pages/atlas/[topic]/[feature].astro` (script)

- [ ] **Step 1:** After `media.append(frame)`, call `frame.focus()`. The demo the user asked to run receives the keys, and Tab leaves the iframe as usual.
- [ ] **Step 2: Browser check.** `pnpm lookbook` (once, pass on its URLs). Open `/atlas/textures/texture-classes/` (two variants with demos), Tab to the first "run live" button and press Enter. `document.activeElement` must be the new `iframe`. Start the second variant. The first card shows its image again, and focus is on the second iframe. Check through the Playwright MCP (`browser_press_key`, `browser_evaluate`).
- [ ] **Step 3:** biome check and format on the file (Global Constraints), `pnpm run ci`, commit `fix(lookbook): keep the focus on the variant that starts live`.

### Task 8: Four stale lines of docs

**Files:**
- Modify: `apps/lookbook/src/components/SearchLookbook.astro:155-156`
- Modify: `apps/lookbook/README.md:40-52` ("What's in `src/`") and `:165` (the `--url` row)
- Modify: `docs/architecture.md:676-682`

- [ ] **Step 1:** In `SearchLookbook.astro`, the comment "see pages/index.astro" becomes "see pages/lookbook/index.astro", which is where `LookbookMetadata` is written.
- [ ] **Step 2:** "What's in `src/`" gains, in the list's style:
  - `pages/docs/`: the guides of the library under `/docs/`.
  - `pages/atlas/`: the feature catalog under `/atlas/`.
  - `content.config.ts`: the two collections read from `packages/twopoint5d/`.
  - `site/`: the link mapping and the helpers of the two sections.
  - `components/site/`: the cards and badges of the atlas.

  Each entry is checked against the directory first.
- [ ] **Step 3:** The `--url` row becomes `` `--url=<lookbook-url>` | use a running lookbook — the URL of its `/lookbook` page, e.g. `http://localhost:4321/lookbook` from `pnpm lookbook` — instead of starting one ``. The run appends `/` and `/demos/<name>` to it (`generateDemoPreviews.mjs:40`).
- [ ] **Step 4:** Rewrap the paragraph of §7 at `docs/architecture.md:676-682` to the width of the paragraphs around it. The words stay unchanged.
- [ ] **Step 5:** biome check and format on the `.astro` file, `pnpm run ci`, commit `docs(lookbook): point the stale lines at the site as it is`.
