# Feature catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A feature catalog under `packages/twopoint5d/catalog/` that covers every public export of the library, and a check in `pnpm test:scripts` that keeps it complete and consistent with the exports, the lookbook demos, the guides and the changelog.

**Architecture:** One Markdown file per feature with YAML frontmatter, grouped by topic directory, plus three vocabulary files (`topics.yaml`, `kinds.yaml`, `plumbing.yaml`). Node scripts under `scripts/catalog/` read the catalog, compute guide anchors and changelog mentions, and a pure `checkCatalog()` returns every offence as a line; `scripts/catalog/catalog.test.mjs` runs it against the real catalog. While the entries are written topic by topic, a `pendingModules` set exempts the modules not written yet from the coverage rule; the last task removes it.

**Tech Stack:** Node `node:test`, `yaml` (root devDependency, `^2.9.1`), `semver` (root devDependency), `@typescript/typescript6` for the export list — all already declared in the root `package.json`.

**Spec:** `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md`, section "1. The catalog" (and "Constraints", "4. The agent package" for `since` and the guide set).

## Global Constraints

- The catalog lives at `packages/twopoint5d/catalog/`; one feature per file at `catalog/<topic>/<id>.md`.
- Every symbol `packages/twopoint5d/src/index.ts` publishes belongs to exactly one entry's `exports`, or to `plumbing.yaml` with a non-empty reason.
- An entry names no internal module, no test, no proposal, no history, and states no API detail a guide owns; it links to the guide section instead (proposals README division).
- `guide` references point only into these files of `packages/twopoint5d/docs/`: `sprites.md`, `text.md`, `map2d.md`, `display.md`, `textures.md`, `stages.md`, `stage-art.md`, `resource-lifecycle.md`.
- `since` is a string: the first published version that has the feature, or `unreleased`.
- `assets` kinds (closed list): `single-image`, `sprite-sheet-grid`, `aseprite-export`, `texturepacker-atlas`, `layered-art`, `eight-direction-renders`, `gltf-model`, `bitmap-font`.
- `builds` kinds (closed list): `demo-effects`, `endless-2d-map`, `parallax-scroller`, `strategy-2-5d`, `boomer-shooter`, `racer-2-5d`, `adventure-escape-room`, `website-visual`.
- Scripts under `scripts/` are ESM `.mjs` with JSDoc types; tests are `scripts/**/*.test.mjs` run by `pnpm test:scripts`. No committed Markdown fixtures under `scripts/` (every tracked `*.md` must be an input of `twopoint5d-testing:typecheck`, `scripts/checkDocSnippets/typecheckInputs.test.mjs`): tests build their fixture catalogs in `fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'))`.
- Code, comments and docs in English; Conventional Commits; `pnpm run ci` passes before every commit (AGENTS.md).

## Review Focus

1. **Headings with inline code, punctuation or repeats** — a `guide` anchor must match what GitHub and Astro generate: `### Atlases built at run time: \`DynamicAtlas\`` → `atlases-built-at-run-time-dynamicatlas`; a second `## Performance` → `performance-1`; a `#` line inside a fenced code block is no heading. Tests in Task 3.
2. **YAML that parses to the wrong type** — `since: 1.0` is the number `1`, `exports: Display` is a string, not a list; the check reports the field and the expected type instead of crashing. Tests in Task 4.
3. **Changelog mentions inside longer code spans** — `` `Display#pixelZoom` ``, `` `new Display()` `` and `` `display.start()` `` mention `Display` only in the first two (identifiers are case-sensitive); `DisplayEvent` does not mention `Display`. Tests in Task 3.
4. **Files that are not entries** — `README.md`, the three `.yaml` files and anything outside a topic directory are not read as entries; an entry in a directory whose name is not its `topic`, or whose file name is not its `id`, is reported. Tests in Tasks 2 and 4.
5. **Line endings** — an entry saved with CRLF parses like one with LF (frontmatter delimiters, headings). Test in Task 2.

---

### Task 1: One list of the library's exports, shared

**Files:**
- Create: `scripts/shared/libraryExports.mjs`
- Create: `scripts/shared/libraryExports.test.mjs`
- Modify: `scripts/lookbook/demoMetadata.test.mjs:12-29` (use the helper instead of its own program)

**Interfaces:**
- Produces: `libraryExports(entry?: string): {name: string, module: string}[]` — sorted by name, one item per name. `entry` defaults to `packages/twopoint5d/src/index.ts`. `module` is the first path segment of the declaring file below `packages/twopoint5d/src/`, without `.ts` (`'display'`, `'sprites'`, `'events'`), resolved through aliases (`checker.getAliasedSymbol`).

- [ ] **Step 1: Write the failing test** — `libraryExports.test.mjs`:
  - `it('lists Display under display and OnDisplayResize under events')`: the result contains `{name: 'Display', module: 'display'}` and `{name: 'OnDisplayResize', module: 'events'}`.
  - `it('lists each name once, sorted')`: `names` equals `[...new Set(names)].sort()`.
  - `it('counts type-only exports such as VO')`: contains an item with `name: 'VO'`.
- [ ] **Step 2: Run** `node --test scripts/shared/libraryExports.test.mjs` — Expected: FAIL, module not found.
- [ ] **Step 3: Implement `libraryExports()`** with the compiler options `demoMetadata.test.mjs` uses today (lines 17–23), reading the sources, not `dist`.
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Switch `demoMetadata.test.mjs`** to `const exported = new Set(libraryExports().map(({name}) => name));` and drop its own program; run `node --test scripts/lookbook/demoMetadata.test.mjs` — Expected: PASS.
- [ ] **Step 6: Commit** after `pnpm run ci` passes:
  `git commit -m "test(scripts): share the list of the library's exports"`

### Task 2: Read the catalog

**Files:**
- Create: `scripts/catalog/readCatalog.mjs`
- Create: `scripts/catalog/readCatalog.test.mjs`
- Create: `packages/twopoint5d/catalog/topics.yaml`, `kinds.yaml`, `plumbing.yaml`

**Interfaces:**
- Produces:
  - `catalogDir` — absolute path of `packages/twopoint5d/catalog/`
  - `readCatalog(dir = catalogDir): {entries: CatalogEntry[], topics: {id: string, title: string}[], kinds: {assets: Kind[], builds: Kind[]}, plumbing: {name: string, reason: string}[]}` with `Kind = {id: string, title: string, description: string}`
  - `CatalogEntry = {file: string, dir: string, data: unknown, lead: string, sections: string[]}` — `file` relative to `dir` in POSIX form (`display/display.md`), `dir` its topic directory name, `data` the parsed frontmatter as is (validated by Task 4), `lead` the trimmed text between the frontmatter and the first `## ` heading, `sections` the `## ` headings in order (text after `## `).
  - Throws `readCatalog: <path>: <reason>` for a file without frontmatter or with YAML that does not parse.

Vocabulary files, exact content:

`topics.yaml` — a list of `{id, title}` in this order: `display` Display; `stages` Stages and projections; `camera` Camera rig; `director` Director and transitions; `masks-and-post-process` Masks and post-processing; `sprites` Sprites; `sprite-features` Sprite features; `textures` Textures and atlases; `animation` Animation; `text` Text; `tile-maps` Tile maps; `stage-art` Stage art; `vertex-objects` Vertex objects; `controls` Controls.

`kinds.yaml` — `assets:` and `builds:` lists of `{id, title, description}` with the ids from Global Constraints, in that order; titles and one-line descriptions are the implementer's (e.g. `sprite-sheet-grid` "Grid sprite sheet" — "One PNG with frames of equal size in rows and columns").

`plumbing.yaml` — `[]` for now.

- [ ] **Step 1: Write the failing tests** — each builds a temp catalog:
  - `it('reads an entry with its frontmatter, lead and sections')`: `display/display.md` with `id: display` frontmatter, a lead paragraph, `## Good for`, `## Not for`, `## Saves you from` → one entry with `file: 'display/display.md'`, `dir: 'display'`, `data.id === 'display'`, `sections` deep-equal to the three headings, `lead` the paragraph.
  - `it('skips README.md, the yaml files and Markdown outside a topic directory')`: `README.md` and `stray.md` at the root → `entries` empty.
  - `it('parses CRLF like LF')`: the same entry with `\r\n` → identical `data`, `lead`, `sections`.
  - `it('throws with the path for a file without frontmatter')`: `assert.throws(..., /readCatalog: .*display\/broken\.md: /)`.
  - `it('reads the real vocabulary')`: `readCatalog()` returns 14 topics, 8 asset kinds, 8 build kinds.
- [ ] **Step 2: Run** `node --test scripts/catalog/readCatalog.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `readCatalog()` and write the three YAML files; frontmatter is the block between a first line `---` and the next line `---`, parsed with `yaml`'s `parse`; entries are the `*.md` files exactly one directory deep.
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** after `pnpm run ci`: `git commit -m "feat(catalog): read the feature catalog and its vocabulary"`

### Task 3: Guide anchors and changelog mentions

**Files:**
- Create: `scripts/catalog/markdown.mjs`
- Create: `scripts/catalog/markdown.test.mjs`

**Interfaces:**
- Produces:
  - `githubSlug(heading: string): string` — GitHub's rule: lower-case, drop every character that is not a letter, digit, mark, space, `-` or `_` (backticks, colons, dots, parentheses, `#` included), spaces to `-`.
  - `markdownAnchors(markdown: string): Set<string>` — the slugs of every ATX heading (`#` to `######`) outside fenced code blocks (``` and ~~~), a repeat of a slug suffixed `-1`, `-2`, … in document order.
  - `changelogReleases(markdown: string): {versions: string[], firstMention: Map<string, string>}` — `versions` the released versions of the `## [x.y.z] - date` headings, newest first (`## [Unreleased]` is not one); `firstMention` maps each identifier found inside a backtick code span to the oldest section that holds it: a version, or `'unreleased'` when only `## [Unreleased]` holds it. Identifiers are `/[A-Za-z_$][\w$]*/g` matches inside each span.

- [ ] **Step 1: Write the failing tests**:
  - `githubSlug`: `'Atlases built at run time: \`DynamicAtlas\`'` → `'atlases-built-at-run-time-dynamicatlas'`; `'Frames out of a table: \`tableFrame()\`'` → `'frames-out-of-a-table-tableframe'`; `'Segments: ropes, chains, lasers'` → `'segments-ropes-chains-lasers'`; `'Größe & Maß'` → `'größe--maß'`.
  - `markdownAnchors`: two `## Performance` → contains `performance` and `performance-1`; a `## Not a heading` inside a ``` fence and inside a ~~~ fence → absent; `#NoSpace` → absent.
  - `markdownAnchors` on the real `packages/twopoint5d/docs/sprites.md` contains `axis-billboards`, `nine-slice-panels`, `palette-swap-and-colour-cycling`.
  - `changelogReleases`: a text with `## [Unreleased]` naming `` `NewThing` ``, `## [0.25.0] - 2026-11-01` naming `` `Display#pixelZoom` `` and `` `display.start()` ``, `## [0.24.0] - 2026-10-25` naming `` `new Display()` `` → `versions` `['0.25.0', '0.24.0']`; `firstMention.get('Display')` `'0.24.0'`; `get('NewThing')` `'unreleased'`; `get('pixelZoom')` `'0.25.0'`; `has('DisplayEvent')` false.
- [ ] **Step 2: Run** `node --test scripts/catalog/markdown.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** after `pnpm run ci`: `git commit -m "feat(catalog): compute guide anchors and changelog mentions"`

### Task 4: The rules of the catalog

**Files:**
- Create: `scripts/catalog/checkCatalog.mjs`
- Create: `scripts/catalog/checkCatalog.test.mjs`

**Interfaces:**
- Consumes: `CatalogEntry`, `Kind` (Task 2); the shapes of `libraryExports()` (Task 1) and `changelogReleases()` (Task 3).
- Produces:
  - `GUIDE_FILES` — the eight file names of Global Constraints.
  - `BODY_SECTIONS = ['Good for', 'Not for', 'Saves you from']`
  - `checkCatalog(input): string[]` — every offence, sorted; `[]` when the catalog holds. `input = {entries, topics, kinds, plumbing, exported: {name, module}[], demos: Set<string>, guides: Map<string, Set<string>>, releases: {versions, firstMention}, pendingModules: Set<string>}`.

Rules and the exact offence lines (`<file>` is `CatalogEntry.file`):

| rule | offence |
| --- | --- |
| frontmatter shape: `id`, `title`, `topic`, `since` strings; `exports`, `assets`, `builds`, `demos`, `guide` lists of strings; `combinesWith` a list of `{id, why}` strings; `variants` a list of `{name, description}` strings with an optional `demo` string; no other keys | `<file>: <field> must be <a string \| a list of strings \| a list of {id, why} \| a list of {name, description, demo?}>`; `<file>: unknown field <field>`. An entry with a shape offence gets no further rule. |
| `id` is the file name, `topic` the directory, `topic` in `topics.yaml` | `<file>: id <id> is not the file name`; `<file>: topic <topic> is not its directory`; `<file>: unknown topic <topic>` |
| ids are unique | `<file>: id <id> is also used by <other file>` |
| each export is published | `<file>: export <name> is not published by index.ts` |
| an export in one entry only | `<file>: export <name> is also claimed by <other file>` |
| every published export claimed or plumbing — skipped for exports whose `module` is in `pendingModules` | `index.ts: export <name> (<module>) belongs to no catalog entry` |
| plumbing names published, unclaimed, with a reason | `plumbing.yaml: <name> is not published by index.ts`; `plumbing.yaml: <name> is also claimed by <file>`; `plumbing.yaml: <name> has no reason` |
| demos exist | `<file>: unknown demo <demo>` (also for a variant's `demo`) |
| guide refs are `<file>#<anchor>` into `GUIDE_FILES` with an existing anchor | `<file>: guide <ref> is not one of the guides`; `<file>: guide <ref> has no such heading` |
| `combinesWith` ids exist and are not the entry itself; `why` not empty | `<file>: combinesWith <id> is no entry`; `<file>: combinesWith names itself`; `<file>: combinesWith <id> has no why` |
| `assets`/`builds` values in `kinds.yaml` | `<file>: unknown assets kind <kind>`; `<file>: unknown builds kind <kind>` |
| every kind used by an entry — only when `pendingModules` is empty | `kinds.yaml: <assets\|builds> kind <kind> is used by no entry` |
| `since` is `unreleased` or one of `releases.versions` | `<file>: since <since> is no released version` |
| `since` no later than the oldest mention of any of its exports (`semver.gt`); `unreleased` only when no export is mentioned in a released section | `<file>: since <since> is later than <version>, where the changelog names <export>`; `<file>: since unreleased, but the changelog names <export> in <version>` |
| body: non-empty `lead`, `sections` exactly `BODY_SECTIONS` | `<file>: no lead paragraph`; `<file>: sections must be Good for, Not for, Saves you from` |

- [ ] **Step 1: Write the failing tests** — one `it` per row of the table, each building a minimal valid `input` (a helper `validInput()` with one entry `display/display.md`, export `Display` of module `display`, demo `display-minimal`, guide `display.md` with anchor `the-display`, versions `['0.25.0']`, `firstMention` `Display → '0.25.0'`), breaking one thing and asserting the exact offence line; plus `it('returns [] for a valid catalog')`, `it('reports since: 1.0 as a type offence')` (`data.since` the number `1` → `display/display.md: since must be a string`), `it('reports exports: Display as a type offence')`, and `it('skips the coverage of a pending module')`.
- [ ] **Step 2: Run** `node --test scripts/catalog/checkCatalog.test.mjs` — Expected: FAIL.
- [ ] **Step 3: Implement** `checkCatalog()`.
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** after `pnpm run ci`: `git commit -m "feat(catalog): check the catalog against exports, demos, guides and changelog"`

### Task 5: Run the check on the real catalog, and write down its rules

**Files:**
- Create: `scripts/catalog/catalog.test.mjs`
- Create: `packages/twopoint5d/catalog/README.md`
- Modify: `AGENTS.md` (the `pnpm test:scripts` bullet, the "Deeper docs" list, the guide rule)
- Modify: `packages/twopoint5d/docs/proposals/README.md` (section "Proposals and guides")

**Interfaces:**
- Consumes: `readCatalog`, `catalogDir` (Task 2); `markdownAnchors`, `changelogReleases` (Task 3); `checkCatalog`, `GUIDE_FILES` (Task 4); `libraryExports` (Task 1); `listLookbookDemos` from `scripts/lookbook/lookbookDemos.mjs`.
- Produces: `PENDING_MODULES` in `catalog.test.mjs`, a `Set` of every module name `libraryExports()` reports today: `controls`, `display`, `events`, `map2d`, `sprites`, `stage`, `stage-art`, `text`, `texture`, `utils`, `vertex-objects`. Tasks 6–12 remove names from it.

- [ ] **Step 1: Write `catalog.test.mjs`** — `it('holds the feature catalog to the library, the lookbook, the guides and the changelog')`: builds the input from the real sources (`guides` from `GUIDE_FILES` read in `packages/twopoint5d/docs/`, `releases` from `packages/twopoint5d/CHANGELOG.md`, `demos` from `listLookbookDemos()` ids) and `assert.deepEqual(checkCatalog(input), [], …)` with a message that says to fix the catalog entry, not the check.
- [ ] **Step 2: Run** `node --test scripts/catalog/catalog.test.mjs` — Expected: PASS (no entries; every module pending).
- [ ] **Step 3: Write `catalog/README.md`** — for authors of entries, short: who reads the catalog (deciders, human and agent: what a feature is for, when to reach for it); the file layout and the frontmatter fields with one example entry in a plain `md` block (not `ts check`); the writing rules: lead two or three sentences on what it is; "Good for" concrete situations; "Not for" names the entry to use instead as a relative link; "Saves you from" what a developer would otherwise write; no internals, tests, proposals or history; no option tables or signatures — link the guide section; events and their listener interfaces belong to the entry of the object that emits them; options and result types to the entry of the call that takes them; `plumbing.yaml` only for symbols no decider ever picks, each with its reason; how to find `since` (the oldest changelog section that names one of its exports in a code span; for a feature the changelog never names, the oldest released version in it).
- [ ] **Step 4: Update `AGENTS.md`** — add to the `pnpm test:scripts` bullet "one that holds the feature catalog under `packages/twopoint5d/catalog/` to the library's exports, the lookbook demos, the guides and the changelog"; add a "Deeper docs" bullet for the catalog (for deciders; every public export belongs to one entry); extend the guide rule to "a new or changed feature changes its guide section and its catalog entry in the same commit".
- [ ] **Step 5: Update the proposals README** — one paragraph in "Proposals and guides": the catalog is a third kind of text, for deciders; it follows the rules of a guide on internals and history, and it states no API detail a guide owns but links to it.
- [ ] **Step 6: Commit** after `pnpm run ci`: `git commit -m "docs(catalog): run the catalog check and write down how entries are written"`

### Tasks 6–12: The entries, topic by topic

Every one of these tasks has the same steps; only the scope differs.

**Files:** Create `packages/twopoint5d/catalog/<topic>/<id>.md` for its topics; modify `scripts/catalog/catalog.test.mjs` (remove its modules from `PENDING_MODULES`); `plumbing.yaml` where a symbol of its modules needs no entry.

**Sources per entry:** the module's `public-api.ts`, the guide sections of the feature, the lookbook demos whose `_<name>.json` tags name its exports, and `packages/twopoint5d/CHANGELOG.md` for `since`. Read the guide sections whole; the catalog repeats no API detail of them.

- [ ] **Step 1:** List the features of the task's scope (one line each, the unit a decider thinks in), and assign every export of its modules to one of them or to plumbing.
- [ ] **Step 2:** Write the entries, following `catalog/README.md`. `combinesWith` may name entries of topics not written yet only if the entry is written in this task too — otherwise add the link in the later task.
- [ ] **Step 3:** Remove the task's modules from `PENDING_MODULES`.
- [ ] **Step 4: Run** `node --test scripts/catalog/catalog.test.mjs` — Expected: PASS; every offence it lists is fixed in the entries.
- [ ] **Step 5: Commit** after `pnpm run ci`: `git commit -m "docs(catalog): <scope>"`

| task | topics | modules removed from `PENDING_MODULES` | main guide |
| --- | --- | --- | --- |
| 6 | `display`, and the `OnDisplay…` events | `display` | `display.md` |
| 7 | `textures`, `animation` | `texture` | `textures.md`, `sprites.md` (frames, animation, Aseprite, `DynamicAtlas`, `tableFrame`) |
| 8 | `sprites`: kinds, the base, `FeatureSprites`, presets, placements and billboards, segments, draw order, picking, passes, uniform bindings, atlas frames on meshes, glow | — | `sprites.md` |
| 9 | `sprite-features`: the built-in features (flip, anchor, nine-slice, waves, fade and flash, visibility, palette swap) and writing a feature | `sprites` | `sprites.md` |
| 10 | `stages`, `camera` | — | `stages.md` |
| 11 | `director`, `masks-and-post-process` | `stage` | `stages.md` |
| 12 | `tile-maps`, `text`, `stage-art`, `vertex-objects`, `controls`, and what is left of `utils` and `events` | `map2d`, `text`, `stage-art`, `vertex-objects`, `controls`, `utils`, `events` | `map2d.md`, `text.md`, `stage-art.md`, `resource-lifecycle.md` |

Task 6 is the pilot: after it, have the entries reviewed for voice and depth before Task 7 starts, and fold what the review changes into `catalog/README.md`.

### Task 13: Drop the scaffolding

**Files:**
- Modify: `scripts/catalog/checkCatalog.mjs`, `scripts/catalog/checkCatalog.test.mjs`, `scripts/catalog/catalog.test.mjs`

- [ ] **Step 1:** Remove `pendingModules` from `checkCatalog()`'s input: coverage and the kinds rule apply always. Delete `it('skips the coverage of a pending module')`; the kinds-rule test no longer passes an empty set.
- [ ] **Step 2:** Remove `PENDING_MODULES` from `catalog.test.mjs`.
- [ ] **Step 3: Run** `pnpm test:scripts` — Expected: PASS, including every kind of `kinds.yaml` used by an entry.
- [ ] **Step 4: Run** `pnpm run ci` — Expected: exit 0.
- [ ] **Step 5: Commit**: `git commit -m "test(catalog): hold every export and every kind to the catalog"`
