# Docs and atlas on the site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The site in `apps/lookbook` gets two new sections: `/docs/<guide>/` renders the eight guides of `packages/twopoint5d/docs/`, and `/atlas/` plus `/atlas/<topic>/<feature>/` render the feature catalog of `packages/twopoint5d/catalog/`. Both are read at build time from the library package, with every relative link rewritten to a site or GitHub URL.

**Architecture:** Two Astro content collections (`glob()` loaders on the two directories outside the app) feed the pages. The guide list lives once, as `packages/twopoint5d/docs/guides.json`, and is read by the catalog check, the new guide-link check and the site. One Sätteri mdast plugin (`src/site/siteLinks.ts`, wired through `markdown.processor` in `astro.config.mjs`) maps relative links per source file:

- a guide → `/docs/<guide>/`
- a catalog entry → `/atlas/<topic>/<id>/`
- any other file of the repository → GitHub `blob/main`

Variant cards on a feature page show the preview image of their demo, and a click swaps in that demo live (`?ui=0` iframe), one at a time. A spec asks Nx whether the build sees the files it reads.

**Tech Stack:** Astro 7.4 content collections (`glob` from `astro/loaders`, schemas from `astro/zod`), `@astrojs/markdown-satteri` 0.4 (`satteri({mdastPlugins})`), `yaml` 2 for `topics.yaml`/`kinds.yaml`, Tailwind 4, Vitest (lookbook specs), `node:test` (scripts).

**Spec:** `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md`, "Order of work" item 3. Also read: section "2. twopoint5d.dev" (route table, "Variants on atlas pages"), section "1. The catalog", section "4. The agent package" (which files count as guides, links to `main` on the site, `since` marking), and "Constraints" (GPU contexts, guides and proposals keep their division).

## Global Constraints

- Routes: `/docs/` (index), `/docs/<guide>/` for exactly the eight guides `display`, `stages`, `sprites`, `textures`, `text`, `map2d`, `stage-art`, `resource-lifecycle` (spec §4: the seven plus `resource-lifecycle.md`; not `architecture.md`, not the proposals); `/atlas/`; `/atlas/<topic>/<id>/` for every catalog entry, `<topic>/<id>` being the entry's path below `catalog/`. These URLs are a contract from the launch on (spec §4): no route invents a segment beyond this list.
- Links out of the guides and the catalog into the repository point to `https://github.com/spearwolf/twopoint5d/blob/main/<path>` on the site (spec §4: "on the site, which shows `main`, they point to `main`").
- An entry with `since: unreleased` is marked on its atlas page and in the atlas index as not on npm yet (spec §4, "Version drift").
- No atlas page needs more than one live renderer at a time; the atlas index needs none (spec "Constraints", §2 "Variants on atlas pages").
- The catalog stays text for deciders and links only to entries (catalog README); the site adds the guide, demo and export links from the frontmatter, never from the body.
- Every URL the lookbook source builds goes through `src/demos/utils/makeUrl.ts` (`makeUrl()`, `lookbookUrl`), which `scripts/lookbook/siteBase.test.mjs` enforces. The one exception is the Sätteri plugin, which runs at config time without `import.meta.env`: it writes `/docs/…` and `/atlas/…` from the root, which holds as long as `base` is `/`.
- Dependencies: `@astrojs/markdown-satteri` `^0.4.10` (the version Astro 7.4.13 already installs) in `apps/lookbook/package.json`. `yaml` moves into the `catalog:` block of `pnpm-workspace.yaml` at `^2.9.1`, and both the root and the lookbook name it as `catalog:` (AGENTS.md: a tool more than one manifest names lives in the catalog).
- Code, comments and docs in English; Conventional Commits; `pnpm run ci` passes before every commit (AGENTS.md).

## Review Focus

1. **Heading slugs on the site must match the catalog's anchors.** A heading with inline code, punctuation or a repeat must get the id the catalog's `guide` refs name (e.g. `sprites.md#palette-swap-and-colour-cycling`, a second `## Performance` → `performance-1`). A mismatch yields a dead anchor and no error. Pinned in Task 3, Step 7: every `guide` ref of every entry is looked up in the built HTML.
2. **Relative links of every shape.** These must all map:
   - `tint.md` in the same topic and `../textures/texture-store.md` across topics
   - `sprites.md#a` between guides
   - `../src/vertex-objects/README.md#growing-a-pool` out of a guide
   - a bare `#anchor`, an absolute `https:` link, an image

   A target outside the repository must stop the build instead of shipping a dead link. Pinned in Task 2 by `siteLinks.spec.ts`.
3. **A sparse entry.** `display/fixed-timestep-loop.md` has no `variants` and no `demos`. Its page renders without empty sections or empty headings. Pinned in Task 3, Step 7.
4. **The live-demo budget.** Clicking a second variant card stops the first live demo, so at most one iframe exists. A variant without a demo shows no image and no click target. Pinned in Task 3, Step 8 (Playwright).
5. **Phone width.** A 3,000-line guide with wide tables and code blocks scrolls inside its blocks, not the page: at 375 px, `document.scrollingElement.scrollWidth` equals `innerWidth` on `/docs/sprites/` and on an atlas page. Pinned in Task 4, Step 6.

---

### Task 1: The guide list as data, and a check of the guides' links

**Files:**
- Create: `packages/twopoint5d/docs/guides.json`
- Create: `scripts/shared/guideFiles.mjs`
- Create: `scripts/docs/guideLinks.mjs`, `scripts/docs/guideLinks.test.mjs`
- Modify: `scripts/catalog/checkCatalog.mjs:8-18` (`GUIDE_FILES` re-exported from `../shared/guideFiles.mjs`)

**Interfaces:**
- Produces: `packages/twopoint5d/docs/guides.json`, a JSON array of file names in reading order: `["display.md", "stages.md", "sprites.md", "textures.md", "text.md", "map2d.md", "stage-art.md", "resource-lifecycle.md"]`. Task 2 imports it into the site, and part 5 of the launch reuses it for the package.
- Produces: `GUIDE_FILES: readonly string[]` from `scripts/shared/guideFiles.mjs`, read with `fs.readFileSync` plus `JSON.parse` (no JSON import attributes in `scripts/`). `checkCatalog.mjs` keeps exporting `GUIDE_FILES`, so `catalog.test.mjs` stays as it is.
- Produces: `checkGuideLinks(input: {guides: Map<string, string>, exists: (repoRelativePath: string) => boolean}): string[]` in `scripts/docs/guideLinks.mjs`. `guides` maps each guide's file name to its Markdown. It returns one offence per bad link, as `<file>: <target> <what is wrong>`.

- [ ] **Step 1: Write the failing specs**

`scripts/docs/guideLinks.test.mjs`, with a `describe('checkGuideLinks()')` over in-memory guides (`new Map([['a.md', '…'], ['b.md', '…']])`) and an `exists` stub:

- `it('accepts an in-page anchor, a link to another guide's heading, a file under ../src/, an image and an absolute URL')` → `[]`.
- `it('reports an in-page anchor the guide has no heading for')` → `['a.md: #nowhere has no such heading']`.
- `it('reports a link to a heading another guide does not have')` → `['a.md: b.md#nowhere has no such heading']`.
- `it('reports a relative target that does not exist')` → `['a.md: ../src/gone.ts does not exist']`.
- `it('reports a Markdown file that is no guide and lies outside ../src/')` — e.g. `architecture.md` → `['a.md: architecture.md is no guide; the site renders the guides only']`.
- `it('skips links inside code spans and fenced blocks')` → `[]`.

Plus one `it('holds the guides of packages/twopoint5d/docs to their links')`: it reads the real guides from `GUIDE_FILES` and resolves `exists` against the repo root with `fs.existsSync`, then asserts `[]`. A guide's relative target resolves against `packages/twopoint5d/docs/`.

Anchors come from `markdownAnchors()` and targets from `markdownLinkTargets()`, both in `scripts/catalog/markdown.mjs`. Do not write a second Markdown scanner.

- [ ] **Step 2: Run it to see it fail**

Run: `node --test scripts/docs/guideLinks.test.mjs`
Expected: FAIL, `Cannot find module …/scripts/docs/guideLinks.mjs`.

- [ ] **Step 3: Implement**

`guides.json`; `scripts/shared/guideFiles.mjs`; `checkCatalog.mjs` re-exporting `GUIDE_FILES` from it (the old literal list goes); `checkGuideLinks()`. A target counts as fine when it is absolute (`/^[a-z]+:/`), a bare `#anchor` that the guide has, `<guide>.md` or `<guide>.md#anchor` of a listed guide that has the anchor, or a relative path below `../src/` or `images/` that exists. Anything else is an offence. Anchors after a path below `../src/` are not checked.

- [ ] **Step 4: Run the specs**

Run: `node --test scripts/docs/guideLinks.test.mjs scripts/catalog/*.test.mjs`
Expected: PASS. All guide links resolve today (checked while writing this plan).

- [ ] **Step 5: Run the gate and commit**

Run: `pnpm run ci` — Expected: PASS.

```bash
git add packages/twopoint5d/docs/guides.json scripts/shared/guideFiles.mjs scripts/docs scripts/catalog/checkCatalog.mjs
git commit -m "test(docs): hold the links of the guides, and list the guides once"
```

---

### Task 2: `/docs/` — the guides on the site

**Files:**
- Modify: `pnpm-workspace.yaml` (catalog `yaml: ^2.9.1`), `package.json` (`"yaml": "catalog:"`), `apps/lookbook/package.json` (`"@astrojs/markdown-satteri": "^0.4.10"`, `"yaml": "catalog:"`), `pnpm-lock.yaml` (by `pnpm install`)
- Modify: `apps/lookbook/astro.config.mjs` (`markdown.processor`)
- Modify: `apps/lookbook/project.json` (inputs of `build` and `typecheck`)
- Modify: `apps/lookbook/vitest.config.ts` (coverage `include` gets `src/site/siteLinks.ts`)
- Create: `apps/lookbook/src/site/siteLinks.ts`, `apps/lookbook/src/site/siteLinks.spec.ts`
- Create: `apps/lookbook/src/site/guides.ts`
- Create: `apps/lookbook/src/content.config.ts`
- Create: `apps/lookbook/src/layouts/SiteLayout.astro`, `apps/lookbook/src/styles/prose.css`
- Create: `apps/lookbook/src/pages/docs/index.astro`, `apps/lookbook/src/pages/docs/[guide].astro`
- Create: `scripts/nxInputs/lookbookSiteInputs.test.mjs`

**Interfaces:**
- Consumes: `packages/twopoint5d/docs/guides.json` (Task 1).
- Produces: `siteUrlFor(url: string, fromFile: string, roots: SiteRoots): string` and `siteLinks(roots: SiteRoots)`, a Sätteri mdast plugin, in `src/site/siteLinks.ts`. `SiteRoots = {repoRoot: string, docsDir: string, catalogDir: string}`, all absolute paths. `astro.config.mjs` builds the one `siteRoots` value from its own `import.meta.url` (`fileURLToPath(new URL('../../', import.meta.url))` and so on).
- Produces: content collections `guides` (id = file name without `.md`) and `catalog` (id = `<topic>/<id>`, `data` typed by the schema below) in `src/content.config.ts`.
- Produces: `GUIDES: readonly {id: string, file: string}[]` in `src/site/guides.ts`, in the order of `guides.json`.
- Produces: `SiteLayout.astro` with props `{title: string, description?: string, section: 'docs' | 'atlas'}`, and its slots `default` and `aside`.

- [ ] **Step 1: Dependencies**

Edit the four manifests as listed under Files, then run `pnpm install`. Expected: the lockfile changes only by the new entries. `pnpm outdated -r` is not needed.

- [ ] **Step 2: Write the failing specs**

`src/site/siteLinks.spec.ts`, with `roots = {repoRoot: '/r', docsDir: '/r/packages/twopoint5d/docs', catalogDir: '/r/packages/twopoint5d/catalog'}` and `GH = 'https://github.com/spearwolf/twopoint5d/blob/main/'`:

| from | url | expected |
| --- | --- | --- |
| `/r/packages/twopoint5d/docs/sprites.md` | `text.md` | `/docs/text/` |
| same | `display.md#pixel-zoom` | `/docs/display/#pixel-zoom` |
| same | `../src/vertex-objects/README.md#growing-a-pool` | `` `${GH}packages/twopoint5d/src/vertex-objects/README.md#growing-a-pool` `` |
| same | `#a-grid-base`, `https://three.js.org/`, `mailto:x@y` | unchanged |
| `/r/packages/twopoint5d/catalog/sprite-features/palette-swap.md` | `tint.md` | `/atlas/sprite-features/tint/` |
| same | `../textures/texture-store.md` | `/atlas/textures/texture-store/` |
| `/r/apps/lookbook/src/pages/x.md` | `y.md` | unchanged (only the guides and the catalog are mapped) |
| `/r/packages/twopoint5d/docs/sprites.md` | `../../../../outside.md` | throws `/siteUrlFor: .*outside the repository/` |
| `/r/packages/twopoint5d/docs/sprites.md` | `architecture.md` | `` `${GH}packages/twopoint5d/docs/architecture.md` `` (a Markdown file of the docs that is no guide goes to GitHub) |

Plus `it('rewrites the url of a link node through the context of its file')`: call `siteLinks(roots)` to get the plugin object, then call its `link(node, ctx)` with a stub `ctx` holding `fileURL` and a `setProperty` spy. Assert `setProperty(node, 'url', '/docs/text/')`.

`scripts/nxInputs/lookbookSiteInputs.test.mjs` follows `libraryVitestInputs.test.mjs` line by line. For the targets `lookbook:build` and `lookbook:typecheck`, every file `git ls-files` lists under `packages/twopoint5d/docs` (without `docs/proposals/`) and under `packages/twopoint5d/catalog` must be one of the target's inputs. The message names `apps/lookbook/project.json`.

- [ ] **Step 3: Run them to see them fail**

Run: `pnpm nx test lookbook -- src/site/siteLinks.spec.ts` — Expected: FAIL, the module cannot be resolved.
Run: `node --test scripts/nxInputs/lookbookSiteInputs.test.mjs` — Expected: FAIL, listing the guides and the catalog files.

- [ ] **Step 4: Implement the mapping and the inputs**

`siteUrlFor()`:

- An absolute URL, a bare `#…`, a root path `/…`, or a `fromFile` under neither `docsDir` nor `catalogDir` comes back unchanged.
- Otherwise the path part is resolved with `path.posix.resolve(path.posix.dirname(fromFile), …)`, and the `#…` part is kept:
  - a listed guide → `/docs/<id>/`
  - `<catalogDir>/<topic>/<id>.md` → `/atlas/<topic>/<id>/`
  - anything else under `repoRoot` → GitHub `blob/main/<repo-relative>`
  - outside `repoRoot` → `throw new Error('siteUrlFor: <url> in <fromFile> points outside the repository')`.

The list of guides comes from `guides.json`. `siteLinks(roots)` returns `{name: 'site-links', link(node, ctx) {…}}` and reads the file from `fileURLToPath(ctx.fileURL)`. When `ctx.fileURL` is missing, it does nothing.

`project.json`: add `"{workspaceRoot}/packages/twopoint5d/docs/*.md"`, `"{workspaceRoot}/packages/twopoint5d/docs/guides.json"`, `"{workspaceRoot}/packages/twopoint5d/docs/images/**/*"` and `"{workspaceRoot}/packages/twopoint5d/catalog/**/*"` to the inputs of `build` and `typecheck`.

`astro.config.mjs`: `markdown: {processor: satteri({mdastPlugins: [siteLinks(siteRoots)]})}`, with `satteri` from `@astrojs/markdown-satteri`. Astro loads the `.ts` import from the config itself; this was checked in a spike while writing the plan.

- [ ] **Step 5: Run them to see them pass**

Run: `pnpm nx test lookbook -- src/site/siteLinks.spec.ts && node --test scripts/nxInputs/lookbookSiteInputs.test.mjs`
Expected: PASS.

- [ ] **Step 6: Collections, layout and the two docs pages**

- `content.config.ts`, exactly as in the spike that checked it:
  - `guides`: `glob({base: <docs dir>, pattern: <the files of guides.json>})`.
  - `catalog`: `glob({base: <catalog dir>, pattern: '*/*.md'})`, which leaves out `README.md` and the `.yaml` files.
  - The catalog schema (`z` from `astro/zod`): `id`, `title`, `topic`, `since` as strings; `exports` as a non-empty string array; `sinceIgnore`, `assets`, `builds`, `demos` and `guide` as optional string arrays; `combinesWith` as an optional array of `{id, why}`; `variants` as an optional array of `{name, description, demo?}`.

  The catalog check stays the authority; the schema only gives the pages types.
- `SiteLayout.astro`. Header: the twopoint5d logo as on the explorer; a nav with *Atlas*, *Docs* and *Lookbook* (`makeUrl('atlas/')`, `makeUrl('docs/')`, `lookbookUrl`), with `aria-current="page"` on `section`; the `RainbowLine` under the header as in `LookbookHeader`. It imports `../styles/global.css` and `../styles/prose.css`, not the view-transition sheets, and it declares no `view-transition-name`.
- `prose.css` styles the rendered Markdown under `.site-prose`:
  - headings with a scroll margin for the sticky header
  - paragraphs, lists, `table` in a horizontally scrolling wrapper (`display: block; overflow-x: auto`), and `pre` scrolling on its own
  - inline `code`, `blockquote`, and `img` with `max-width: 100%`
  - colours from the lookbook's dark palette (slate on near-black, the yellow `#e5e500` of the dialogs for links)
- `docs/[guide].astro`: `getStaticPaths()` over `GUIDES` and the `guides` collection; `render(entry)` gives `Content` and `headings`. The `aside` slot holds a contents list of the depth-2 headings, sticky from `lg` on and a `<details>` above the text below it.
- `docs/index.astro`: one card per guide in `GUIDES` order, with the guide's first depth-1 heading as its title and its depth-2 headings as a short list.

- [ ] **Step 7: Check the build**

```bash
pnpm nx run lookbook:build
ls apps/lookbook/dist/docs
grep -o 'id="palette-swap-and-colour-cycling"' apps/lookbook/dist/docs/sprites/index.html
grep -c 'href="https://github.com/spearwolf/twopoint5d/blob/main/packages/twopoint5d/src/' apps/lookbook/dist/docs/sprites/index.html
grep -rlE 'href="[a-z0-9-]+\.md' apps/lookbook/dist/docs || echo "no raw .md links"
grep -o 'src="/_astro/display-choose-a-setup[^"]*\.svg"' apps/lookbook/dist/docs/display/index.html
```

Expected:

- `index.html` and the eight guide directories exist.
- The id is found.
- The GitHub count is above 0.
- "no raw .md links" is printed.
- The SVG figure is served from `/_astro/`.

Then run `pnpm nx typecheck lookbook && pnpm nx test lookbook` — Expected: PASS.

- [ ] **Step 8: Run the gate and commit**

Run: `pnpm run ci` — Expected: PASS.

```bash
git add pnpm-workspace.yaml package.json pnpm-lock.yaml apps/lookbook scripts/nxInputs/lookbookSiteInputs.test.mjs
git commit -m "feat(lookbook): render the guides of the library under /docs"
```

---

### Task 3: `/atlas/<topic>/<feature>/` — one page per catalog entry

**Files:**
- Create: `apps/lookbook/src/site/atlas.ts`, `apps/lookbook/src/site/atlas.spec.ts`
- Create: `apps/lookbook/src/site/catalogVocabulary.ts`
- Create: `apps/lookbook/src/components/site/VariantCard.astro`, `apps/lookbook/src/components/site/SinceBadge.astro`
- Create: `apps/lookbook/src/pages/atlas/[topic]/[feature].astro`
- Modify: `apps/lookbook/vitest.config.ts` (coverage `include` gets `src/site/atlas.ts`)

**Interfaces:**
- Consumes: the collections `catalog` and `guides`, `SiteLayout.astro` and `GUIDES` (Task 2); `loadMetadataForDemos()` (`src/demos/utils/loadMetadataForDemos.ts`, whose demo ids carry the leading underscore of the JSON file: `_first-sprite`).
- Produces, in `src/site/atlas.ts`:
  - `featureUrl(entryId: string): string` → `makeUrl('atlas/<topic>/<id>/')`
  - `guideRefUrl(ref: string): string` → `'sprites.md#x'` → `makeUrl('docs/sprites/#x')`
  - `liveDemoUrl(demoHref: string): string` → `` `${demoHref}?ui=0` ``
  - `isUnreleased(since: string): boolean`
  - `groupByTopic<E extends {data: {topic: string}}>(entries: E[], topics: {id: string, title: string}[]): {topic, entries: E[]}[]`, in the order of `topics` with entries by `title`, empty topics dropped
  - `groupByKind<E>(entries: E[], kinds: {id, title, description}[], field: 'assets' | 'builds'): {kind, entries: E[]}[]`, likewise
- Produces: `topics`, `assetKinds` and `buildKinds` in `src/site/catalogVocabulary.ts`, parsed with `parse` from `yaml` out of `?raw` imports of `topics.yaml` and `kinds.yaml`, in file order. Astro's `file()` loader sorts by id, so it does not fit here; the spike showed it.

- [ ] **Step 1: Write the failing spec**

`src/site/atlas.spec.ts`:

- `featureUrl('sprite-features/palette-swap')` → `'/atlas/sprite-features/palette-swap/'`
- `guideRefUrl('sprites.md#a-grid-base')` → `'/docs/sprites/#a-grid-base'`
- `guideRefUrl('resource-lifecycle.md#ownership')` → `'/docs/resource-lifecycle/#ownership'`
- `liveDemoUrl('/lookbook/demos/platformer')` → `'/lookbook/demos/platformer?ui=0'`
- `isUnreleased('unreleased')` is true; `isUnreleased('0.24.0')` is false
- `groupByTopic()` keeps the order of `topics`, not of the entries, sorts entries by title, and drops a topic without entries
- `groupByKind()` puts an entry under each of its kinds, and drops an entry without the field

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm nx test lookbook -- src/site/atlas.spec.ts`
Expected: FAIL, the module cannot be resolved.

- [ ] **Step 3: Implement `atlas.ts` and `catalogVocabulary.ts`**

The signatures above are complete; the bodies are a few lines each.

- [ ] **Step 4: Run it to see it pass**

Run: `pnpm nx test lookbook -- src/site/atlas.spec.ts`
Expected: PASS.

- [ ] **Step 5: The feature page**

`atlas/[topic]/[feature].astro`, with `getStaticPaths()` over the `catalog` collection (`entry.id.split('/')`). Top to bottom, each section rendered only when it has content (no heading over an empty list):

1. The topic's title linking back to its group on the index (`makeUrl('atlas/#topic-<topic>')`), `<h1>` with the entry's `title`, and `SinceBadge`. The badge reads "since 0.24.0", or "unreleased — in `main`, not on npm yet" for `isUnreleased`.
2. `Content` of `render(entry)` inside `.site-prose`: the lead and the three body sections.
3. **Variants**, in a grid of `VariantCard`s side by side (`grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]`). A card shows the name, the description, and, where the variant has a `demo`, that demo's preview image (`demoPreviewImageUrl(demo.previewImage)`) as a `<button>` with an accessible name. Clicking it replaces the image with `<iframe src={liveDemoUrl(demo.href)} loading="lazy">` of the card's size, and first puts back the image of any other live card on the page. A small inline script on the page owns this: one live card at most. A link under the card opens the full demo page.
4. **Combines with**: each `combinesWith` as a link to `featureUrl()` of the other entry, with its title and the `why`.
5. **Demos**: each `demos` id as a link to its lookbook page with its title.
6. **In the guides**: each `guide` ref as a link to `guideRefUrl(ref)`, labelled with the heading text. Take it from `render()` of that guide entry's `headings`, memoised per guide at module level so the 80 pages render each guide once.
7. **Exports**: the `exports` as inline code.

- [ ] **Step 6: Typecheck and unit specs**

Run: `pnpm nx typecheck lookbook && pnpm nx test lookbook`
Expected: PASS.

- [ ] **Step 7: Check the built pages**

```bash
pnpm nx run lookbook:build
find apps/lookbook/dist/atlas -mindepth 3 -name index.html | wc -l
node -e '
const fs=require("fs"),path=require("path"),cat="packages/twopoint5d/catalog",bad=[];
for (const t of fs.readdirSync(cat,{withFileTypes:true}).filter(d=>d.isDirectory()))
  for (const f of fs.readdirSync(path.join(cat,t.name)).filter(f=>f.endsWith(".md"))) {
    const fm=fs.readFileSync(path.join(cat,t.name,f),"utf8").split("\n---")[0];
    const refs=[...fm.matchAll(/([a-z0-9-]+)\.md#([a-z0-9-]+)/g)];
    for (const [,g,a] of refs) { const html=fs.readFileSync(`apps/lookbook/dist/docs/${g}/index.html`,"utf8"); if (!html.includes(`id="${a}"`)) bad.push(`${t.name}/${f}: ${g}#${a}`); }
  }
console.log(bad.length ? bad.join("\n") : "every guide ref has its heading on the site");'
grep -c '<h2' apps/lookbook/dist/atlas/display/fixed-timestep-loop/index.html
grep -o 'Variants\|>Demos<' apps/lookbook/dist/atlas/display/fixed-timestep-loop/index.html || echo "no variants, no demos section"
grep -o 'not on npm yet' apps/lookbook/dist/atlas/camera/camera-rig/index.html
```

Expected:

- 80 pages.
- "every guide ref has its heading on the site".
- For `fixed-timestep-loop`, `h2`s only for the body sections and for the sections that have content, and "no variants, no demos section".
- The unreleased badge on `camera-rig`.

- [ ] **Step 8: Check the live-demo budget in a browser**

Start `pnpm lookbook` once and pass on its URLs. In Playwright, open `/atlas/sprite-features/palette-swap/`, click the first variant image, then the second, and evaluate `document.querySelectorAll('iframe').length`. Expected: `1`, inside the second card. The palette-swap variants use the demos `platformer` and `sine-scroller`. A variant without a demo on another page (find one with `grep -B1 -A2 'name:' …` where no `demo:` follows) shows no button. Stop the server through `pnpm exec astro dev stop` in `apps/lookbook`.

- [ ] **Step 9: Run the gate and commit**

Run: `pnpm run ci` — Expected: PASS.

```bash
git add apps/lookbook
git commit -m "feat(lookbook): a page per feature of the catalog under /atlas"
```

---

### Task 4: `/atlas/` — the three ways in, the navigation and the docs

**Files:**
- Create: `apps/lookbook/src/pages/atlas/index.astro`
- Modify: `apps/lookbook/src/components/LookbookHeader.astro` (links to *Atlas* and *Docs*)
- Modify: `apps/lookbook/README.md`, `packages/twopoint5d/catalog/README.md`, `docs/architecture.md` §7, `AGENTS.md` (the projects table row of `apps/lookbook`, the `pnpm test:scripts` item)

**Interfaces:**
- Consumes: `groupByTopic()`, `groupByKind()`, `featureUrl()`, `isUnreleased()`, `topics`, `assetKinds`, `buildKinds` (Task 3); `SiteLayout.astro` (Task 2).

- [ ] **Step 1: The index page**

`atlas/index.astro`, with `SiteLayout` and `section: 'atlas'`. It has three views, each an `<h2>` with an id and a jump nav at the top:

- **By topic** (`#by-topic`): one block per topic, `id="topic-<topic>"`.
- **I have …** (`#i-have`): one block per asset kind, `id="i-have-<kind>"`, with its description.
- **I build …** (`#i-build`): one block per build kind, `id="i-build-<kind>"`.

Each block lists its features as links to `featureUrl()`, each with the first sentence of its lead and an "unreleased" mark for `isUnreleased`. Get the first sentence from the entry body up to the first `## `, cut at the first `. ` or at the end. The page has no canvas and no iframe.

- [ ] **Step 2: Navigation from the lookbook**

In `LookbookHeader.astro`, put two plain text links, *atlas* and *docs* (`makeUrl('atlas/')`, `makeUrl('docs/')`), before the search button. They get no `view-transition-name`, so they stay part of the root's crossfade (`apps/lookbook/README.md`, "Navbar view transitions").

- [ ] **Step 3: Docs**

- `apps/lookbook/README.md` gets a section "The site", stating:
  - the routes of the Global Constraints;
  - that the guides and the catalog are read at build time from `packages/twopoint5d/` and that their links are rewritten by `src/site/siteLinks.ts`;
  - that `docs/guides.json` lists the guides;
  - that the Nx inputs of `build` and `typecheck` must name every file the site reads, as `scripts/nxInputs/lookbookSiteInputs.test.mjs` checks.
- The catalog README's Layout section gets one sentence: each entry is rendered at `/atlas/<topic>/<id>/`, and a body link to an entry becomes a link to that page.
- `docs/architecture.md` §7 names the three sections.
- AGENTS.md: the row of `apps/lookbook` reads "Astro site — lookbook, atlas and docs; de-facto live documentation". The `pnpm test:scripts` item names the guide-link check and the Nx inputs of the site.

- [ ] **Step 4: Run the checks**

Run: `node --test "scripts/**/*.test.mjs" && pnpm nx typecheck lookbook && pnpm nx test lookbook`
Expected: PASS; `navViewTransitions.test.mjs` stays green with the two new links.

- [ ] **Step 5: Build and look at the index**

```bash
pnpm nx run lookbook:build
grep -o 'id="\(by-topic\|i-have\|i-build\|topic-display\|i-have-aseprite-export\|i-build-boomer-shooter\)"' apps/lookbook/dist/atlas/index.html | sort -u
grep -c '<iframe\|<canvas' apps/lookbook/dist/atlas/index.html
```

Expected: the six ids; `0`.

- [ ] **Step 6: Look at it once, at desktop and phone width**

Start `pnpm lookbook` once and pass on its URLs. In Playwright:

- Go from `/lookbook/` through the new *atlas* link, then into a feature, then a guide link of that feature to its heading on `/docs/…`, then back.
- At 375 × 812, on `/docs/sprites/` and `/atlas/sprite-features/palette-swap/`, evaluate `document.scrollingElement.scrollWidth === innerWidth`. Expected: `true` on both.

Stop the server.

- [ ] **Step 7: Run the gate and commit**

Run: `pnpm run ci` — Expected: PASS.

```bash
git add apps/lookbook AGENTS.md docs/architecture.md packages/twopoint5d/catalog/README.md
git commit -m "feat(lookbook): the atlas index by topic, by asset and by build"
```
