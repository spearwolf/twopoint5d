# The agent package, `/llms.txt` and the briefing eval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coding agent in a consumer project finds the library's skill, a capability map, the catalog and the guides under `node_modules/@spearwolf/twopoint5d/`. The site serves `/llms.txt`. Every `twopoint5d.dev` URL a package links to stays a page the site builds. A manual briefing eval measures what the agent files change.

**Architecture:** The library's `pnpm build` gains a third step, `makeAgentPackage`. It writes the agent files into `dist/` beside `lib/`:

- `CAPABILITIES.md`, generated from the catalog;
- `catalog/`, a copy;
- `docs/`, the guides with links outside the shipped set rewritten to GitHub at the release tag;
- `skills/using-twopoint5d/`, a copy.

The publish script stays built-ins-only. `releaseFiles.mjs` only refuses a `dist/` that lacks the agent files. The site reads the built `CAPABILITIES.md` for `/llms.txt`. An Astro integration checks the URL contract after every site build (`astro:build:done`):

- the package's links are all in a committed, append-only record;
- every recorded URL is a built page or a stub;
- every internal link of the site lands on a page and an anchor that exist.

**Tech Stack:** Node ≥24 scripts (`node --test`, JSDoc-checked `.mjs`, `yaml`), Nx inputs, Astro 7 (endpoint, integration hook, `?raw` import), Vitest (lookbook specs), Claude Code headless (`claude -p`) for the eval.

**Spec:** `docs/superpowers/specs/2026-11-29-twopoint5d-dev-launch-design.md`. The main sections are "4. The agent package" and "6. The briefing eval". Also read: "Goals" 3, "Constraints" (publish pipeline, catalog division), the `/llms.txt` row of the route table in section 2, and "Left to the builder" (eval briefs, agent, record format).

**Decisions this plan takes where the spec leaves room** (the user confirms them before execution):

1. **The URL record is kept append-only by the gate, not written by the release.** The deploy's publish job holds `contents: read` and must not push to `main`. So the build fails while the current package links a URL the record lacks. Every published commit has passed the gate, so the record holds the links of every published version. Nothing removes lines; AGENTS.md says so.
2. **Where things live:**
   - the record: `apps/lookbook/published-urls.txt`, paths relative to the origin;
   - the stubs: `apps/lookbook/src/site/movedPages.json`;
   - the skill source: `packages/twopoint5d/skills/using-twopoint5d/`.
3. **What ships under `catalog/`:** the entries plus `topics.yaml` and `kinds.yaml`. `README.md` and `plumbing.yaml` are written for maintainers and stay out.
4. **Eval baseline and treatment:**
   - The baseline is this branch's packed `dist/` with the agent files removed, so both runs see the same code. The npm `0.25.0` is not the baseline.
   - The treatment installs the skill into the consumer's `.claude/skills/` the way `README-pkg.md` tells a user to.
   - Agent: Claude Code headless with `claude-sonnet-5-5`.

## Global Constraints

- **Publish pipeline:**
  - `scripts/publishNpmPkg.mjs` and `scripts/publishNpmPkg/` import only `node:` built-ins (`builtinImportsOnly.test.mjs`).
  - Files reach the package through the build. Their presence is checked by `releaseFiles.mjs` and its tests.
  - Never run `pnpm publishNpmPkg`.
- **Guides:** the shipped guides are exactly the eight in `packages/twopoint5d/docs/guides.json`. `architecture.md` and the proposals are not guides.
- **Link rewriting:** a link from a shipped file to a file outside the shipped set becomes `https://github.com/spearwolf/twopoint5d/blob/v<version>/<repo path><hash>`. `<version>` is the version of `dist/package.json`. On the site the same links keep pointing to `main` (`siteLinks.ts`, unchanged).
- **Site origin:** `https://twopoint5d.dev`, written once in `scripts/agentPackage/siteOrigin.mjs` and once as `site:` in `apps/lookbook/astro.config.mjs`. A test holds the two equal.
- **The URL contract:**
  - The skill and the capability map link to `twopoint5d.dev` URLs.
  - A URL in `published-urls.txt` never leaves it.
  - A page that moves leaves a static stub at its old URL (spec §4).
- **Version drift:** an entry whose `since` is `unreleased` is marked *unreleased* in the capability map and in `/llms.txt` (spec §4).
- **Messages:** errors of scripts start with their subject (`makeAgentPackage: …`, `rewritePackageLinks: …`), as AGENTS.md demands of the library.
- **Code blocks:** every `ts` block in the skill that stands on its own is marked `ts check`, and `pnpm typecheck` compiles it against the built library.
- **The eval is manual.** It is neither in CI nor a gate of the launch (spec §6).
- **Process:**
  - Code, comments and docs in English.
  - Conventional Commits.
  - `pnpm run ci` passes before every commit.
  - Work on a branch `agent-package` in a worktree (AGENTS.md "One gate per checkout").

## Review Focus

1. **A link written in a way the rewrite must not touch.** The guide link must keep its `#anchor` when it is rewritten to GitHub. A link inside a fenced block or inside an inline code span is left alone. A link with a title (`[a](../src/x.ts "t")`) keeps its title. Pinned in Task 2.
2. **A rebuild without `clean`.** Suppose a guide or skill reference was deleted since the last build. Its old copy must not survive in `dist/` and ship. Pinned in Task 3, Step 1 (stale file removed).
3. **A recorded URL whose anchor no longer exists.** A skill link to `/docs/sprites/#animated-frames` breaks when that heading is renamed. The build names the URL and the missing anchor. Pinned in Task 7, Step 1.
4. **The same URL written in different ways.**
   - `https://twopoint5d.dev/atlas/x/y`, with no trailing slash, counts as `/atlas/x/y/`.
   - `https://www.twopoint5d.dev/…` counts as the same origin.
   - `http://` is refused, because `.dev` is HSTS-only.
   - Pinned in Task 7, Step 1.
5. **A `dist/` built before this part.** An old build artifact handed to the publish job lacks the agent files. The release refuses it and names every missing file. Pinned in Task 4.

---

### Task 1: The capability map — `capabilityMap()`

**Files:**
- Create: `scripts/agentPackage/siteOrigin.mjs`, `scripts/agentPackage/capabilityMap.mjs`, `scripts/agentPackage/capabilityMap.test.mjs`

**Interfaces:**
- Consumes: `readCatalog()` of `scripts/catalog/readCatalog.mjs`. Each `CatalogEntry` carries `data` (frontmatter) and `lead`.
- Produces:

```js
export const SITE_ORIGIN = 'https://twopoint5d.dev'; // siteOrigin.mjs
/**
 * @param {{entries: import('../catalog/readCatalog.mjs').CatalogEntry[], topics: {id: string, title: string}[],
 *   kinds: {assets: Kind[], builds: Kind[]}, version: string}} input
 * @returns {string} CAPABILITIES.md
 */
export function capabilityMap(input);
```

The layout is fixed:

```md
# Capabilities of @spearwolf/twopoint5d

Version 0.26.0. One line per feature: its page in the atlas, its entry in this package, its exports.
A feature marked *unreleased* is in `main` but in no published version yet.

## I have …

### Grid sprite sheet

One PNG with frames of equal size in rows and columns.

- [Tile sets — a grid sheet cut into tiles](https://twopoint5d.dev/atlas/textures/tile-sets/) · `catalog/textures/tile-sets.md` · `TileSet`, `TileSetOptions`

## I build …

### …

## By topic

### Display

- … (the same line as above)
```

- Kinds come in the order of `kinds.yaml` and topics in the order of `topics.yaml`. Inside a group, entries are sorted by `title` (`localeCompare(…, 'en')`). A group without entries is left out.
- An entry with `since: unreleased` ends its line with ` · *unreleased*`.
- `[` and `]` in a title are escaped.

- [ ] **Step 1: Write the failing tests** in `capabilityMap.test.mjs`, over a hand-made catalog of three entries:
  - `a line names the atlas URL, the catalog file and the exports`: the exact line above for one entry.
  - `an entry with two assets stands under both kinds`.
  - `an entry without assets and builds stands only by topic`.
  - `an unreleased entry is marked`.
  - `a kind without entries is left out`.
  - `entries are sorted by title inside a group`.
  - `brackets in a title are escaped`: `A [b] c` → `[A \[b\] c](…)`.
  - Against the real catalog, `every entry of the catalog stands by topic exactly once`.
- [ ] **Step 2: Run** `node --test scripts/agentPackage/capabilityMap.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** both modules. Write the URLs as `${SITE_ORIGIN}/atlas/${topic}/${id}/`.
- [ ] **Step 4: Run** the test again. Expected: PASS. Then run `pnpm exec tsc -p scripts/tsconfig.json`. Expected: no errors.
- [ ] **Step 5: Gate and commit**: `pnpm run ci`, then `feat(scripts): generate the capability map of the agent package from the catalog`.

### Task 2: Links of the shipped guides — `rewritePackageLinks()`

**Files:**
- Create: `scripts/agentPackage/packageLinks.mjs`, `scripts/agentPackage/packageLinks.test.mjs`

**Interfaces:**
- Consumes: `forEachLineOutsideFences()` of `scripts/catalog/markdown.mjs`, if it fits the replacement. If it does not, a local walk with the same fence rules.
- Produces:

```js
/**
 * @param {string} markdown
 * @param {{file: string, shipped: (repoPath: string) => boolean, ref: string}} options
 *   `file` the repo-relative POSIX path of the Markdown file, `ref` the git ref of GitHub URLs (`v0.26.0`)
 * @returns {string} the Markdown with every inline link outside the shipped set pointing to GitHub at `ref`
 */
export function rewritePackageLinks(markdown, options);
```

The rules:

- A URL with a scheme, a `#anchor` alone and a root path stay as they are.
- A relative target resolves against the directory of `file`. One inside the shipped set stays as written. Any other file of the repository becomes `https://github.com/spearwolf/twopoint5d/blob/<ref>/<path><hash>`.
- A target outside the repository throws `rewritePackageLinks: <target> in <file> points outside the repository`.
- Only inline links outside fenced blocks and code spans are rewritten.

- [ ] **Step 1: Write the failing tests:**
  - `a link to src goes to GitHub at the ref`: `[x](../src/display/Display.ts)` in `packages/twopoint5d/docs/display.md` with ref `v9.9.9` → `[x](https://github.com/spearwolf/twopoint5d/blob/v9.9.9/packages/twopoint5d/src/display/Display.ts)`.
  - `the hash survives` (`../src/a.ts#L3`).
  - `a link to a shipped guide or image stays` (`textures.md#the-catalog`, `images/display/x.svg`).
  - `a URL, an anchor and a root path stay`.
  - `a link in a fenced block or a code span stays`.
  - `a title survives`.
  - `a target outside the repository throws` with the message above.
- [ ] **Step 2: Run** `node --test scripts/agentPackage/packageLinks.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS. Run the scripts type check as well.
- [ ] **Step 5: Gate and commit**: `pnpm run ci`, then `feat(scripts): rewrite the links of the shipped guides to GitHub at the release tag`.

### Task 3: The build writes the agent package into `dist/`

**Files:**
- Create: `scripts/agentPackage/writeAgentPackage.mjs`, `scripts/agentPackage/writeAgentPackage.test.mjs`, `scripts/makeAgentPackage.mjs`, `scripts/nxInputs/agentPackageInputs.test.mjs`
- Create: `packages/twopoint5d/skills/using-twopoint5d/SKILL.md`. Only a stub at this point: frontmatter plus one heading. Task 5 writes the content.
- Modify: `packages/twopoint5d/package.json`. The `build` script becomes `pnpm run compile && pnpm run makePackageJson && pnpm run makeAgentPackage`, and a new script `"makeAgentPackage": "node ../../scripts/makeAgentPackage.mjs"` is added.
- Modify: `nx.json`, a new named input `agentPackage`. Modify: `packages/twopoint5d/project.json`, so that `build.inputs` adds `"agentPackage"`.

**Interfaces:**
- Consumes: `capabilityMap()` and `SITE_ORIGIN` (Task 1), `rewritePackageLinks()` (Task 2), `readCatalog()`, `GUIDE_FILES` of `scripts/shared/guideFiles.mjs`.
- Produces:

```js
/**
 * Writes CAPABILITIES.md, catalog/, docs/ and skills/ into `packageRoot`; removes those four first.
 * @param {{repoRoot: string, projectRoot: string, packageRoot: string, version: string}} options
 * @returns {string[]} the written files, relative to `packageRoot`, sorted
 */
export function writeAgentPackage(options);
```

What lands in the package root:

- `CAPABILITIES.md`;
- `catalog/<topic>/<id>.md`, `catalog/topics.yaml` and `catalog/kinds.yaml`, verbatim;
- `docs/<guide>.md` for each of `GUIDE_FILES`, through `rewritePackageLinks()`. The shipped set is those guides, `docs/images/**` and `catalog/**`;
- `docs/images/**`, verbatim;
- `skills/using-twopoint5d/**`, verbatim.

`makeAgentPackage.mjs` runs with the project directory as its working directory, as `makePackageJson.mjs` does. It reads the version from `dist/package.json`. A missing `dist/package.json` and any thrown error end as `makeAgentPackage: <message>` with exit code 1.

The named input `agentPackage` lists:

- `{projectRoot}/catalog/**/*`, `{projectRoot}/docs/*.md`, `{projectRoot}/docs/guides.json`, `{projectRoot}/docs/images/**/*`, `{projectRoot}/skills/**/*`;
- `{workspaceRoot}/scripts/makeAgentPackage.mjs`, `{workspaceRoot}/scripts/agentPackage/*.mjs`, `!{workspaceRoot}/scripts/agentPackage/*.test.mjs`;
- `{workspaceRoot}/scripts/catalog/readCatalog.mjs`, `{workspaceRoot}/scripts/catalog/markdown.mjs`, `{workspaceRoot}/scripts/shared/guideFiles.mjs`.

- [ ] **Step 1: Write the failing tests:**
  - `writeAgentPackage.test.mjs`, over the real repo sources into a temp `packageRoot` with version `9.9.9`:
    - `CAPABILITIES.md` names `catalog/animation/frame-based-animations.md`.
    - `docs/display.md` holds no `](../src/` and holds `blob/v9.9.9/packages/twopoint5d/src/`.
    - `docs/sprites.md` still links `textures.md`.
    - Every file of `docs/images/` is copied.
    - `skills/using-twopoint5d/SKILL.md` exists.
    - A file `skills/stale.md` written before the call is gone after it.
    - The answer lists `docs/architecture.md` nowhere.
  - `agentPackageInputs.test.mjs`, modelled on `lookbookSiteInputs.test.mjs` (`nx show target inputs … --json`, `NX_DAEMON=false`):
    - every tracked file under `packages/twopoint5d/{catalog,skills}`, every guide and every file of `docs/images` is an input of `twopoint5d:build`;
    - so is every repo file that `scripts/makeAgentPackage.mjs` imports, transitively, by relative import.
- [ ] **Step 2: Run** both tests. Expected: FAIL.
- [ ] **Step 3: Implement** the module, the CLI, the stub skill, the build script and the Nx inputs.
- [ ] **Step 4: Verify:**
  - Run `pnpm build:twopoint5d`, then `ls packages/twopoint5d/dist`. Expected: `CAPABILITIES.md catalog docs lib package.json skills`.
  - Run `pnpm --filter @spearwolf/twopoint5d run lintPkg`. Expected: PASS.
  - Run both tests. Expected: PASS.
- [ ] **Step 5: Gate and commit**: `pnpm run ci`, then `feat(twopoint5d): build the agent package — capability map, catalog, guides and skill — into dist`.

### Task 4: A release refuses a package without the agent files

**Files:**
- Modify: `scripts/publishNpmPkg/releaseFiles.mjs`, `scripts/publishNpmPkg/releaseFiles.test.mjs`

**Interfaces:**
- Produces: `releaseFiles()` keeps its signature and answer. It also throws when `packageRoot` lacks any of these:
  - `CAPABILITIES.md`;
  - `skills/using-twopoint5d/SKILL.md`;
  - `catalog/topics.yaml`;
  - `docs/<guide>` for every name in `<projectRoot>/docs/guides.json`, read with `node:fs`.

  It names every missing path in the same message as the missing license, changelog or readme. The JSDoc says why: npm cannot repair a published version.

- [ ] **Step 1: Write the failing tests.**
  - Every existing case now builds a complete package root through one helper. The helper writes the agent files and a `guides.json`.
  - New: `a package without CAPABILITIES.md is refused`, asserting that the message names `<dist>/CAPABILITIES.md`.
  - New: `every missing guide is named`, with two guides missing, both named.
- [ ] **Step 2: Run** `node --test scripts/publishNpmPkg/releaseFiles.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it and `node --test scripts/publishNpmPkg/builtinImportsOnly.test.mjs`. Expected: PASS.
- [ ] **Step 5: Gate and commit**: `pnpm run ci`, then `feat(scripts): refuse to publish a package without its agent files`.

### Task 5: The skill `using-twopoint5d`

**Files:**
- Modify: `packages/twopoint5d/skills/using-twopoint5d/SKILL.md`
- Create: `packages/twopoint5d/skills/using-twopoint5d/README.md`, `references/recipes.md`, `references/assets.md`, `references/pitfalls.md`
- Create: `scripts/agentPackage/skill.test.mjs`

The model is `node_modules/@spearwolf/signalize/skills/using-signalize/`: progressive disclosure, written for an LLM, `SKILL.md` short. The sources are the guides, the catalog and AGENTS.md's rules that bind users. Every claim is checked against a guide section; the skill states nothing a guide does not. Links are absolute `https://twopoint5d.dev/atlas/…/` and `…/docs/<guide>/#anchor` URLs, or relative links inside the skill folder. No link uses `../`, because the folder may be installed on its own.

- **`SKILL.md`** (at most about 150 lines):
  - The frontmatter. `name: using-twopoint5d`. The `description` triggers on an import of `@spearwolf/twopoint5d`, on sprites, billboards, tile maps, bitmap text, pixel art or 2.5D in a three.js project, and on "I have this asset pack".
  - **What it is.** A feature set for an existing three.js project, not a wrapper. It renders through `three/webgpu` with a WebGL 2 fallback; peers are named.
  - **Where the depth lives:**
    - `node_modules/@spearwolf/twopoint5d/CAPABILITIES.md`, read first;
    - `catalog/<topic>/<id>.md` and `docs/<guide>.md`, offline;
    - the same at `twopoint5d.dev/atlas` and `/docs`.
  - **The table *"Before you write this yourself, check …"*.** About 20 rows of *hand-rolled thing → entry title → atlas URL*, each row the "Saves you from" of an entry turned around. Cover:
    - a `ResizeObserver` with a pixel-ratio bound → `display`;
    - a pixel-perfect zoom → `fit-into-rectangle` / `projections`;
    - an instanced quad shader → `feature-sprites` / `sprite-kinds`;
    - a sprite sheet cutter → `tile-sets`;
    - Aseprite JSON parsing → `aseprite-sheets`;
    - TexturePacker → `texturepacker-atlas`;
    - a frame-animation shader → `frame-based-animations`;
    - BMFont parsing and glyph layout → `bitmap-fonts` / `bitmap-text`;
    - a chunked endless map → `tile-map`;
    - parallax layers → `stage-art` / `projections`;
    - scene fades → `stage-transitions`;
    - a fixed timestep → `fixed-timestep-loop`;
    - a pausable clock → `clock`;
    - draw-only-on-change → `drawing-on-demand`;
    - picking → `sprite-picking`;
    - palette swap → `palette-swap`;
    - nine-slice UI → `nine-slice`;
    - camera moves → `camera-rig`;
    - masks → `stage-masks`;
    - bloom → `bloom`.
  - **The combinations every game meets** (5 to 7 lines, depth in `references/recipes.md`): `Display` + `StageRenderer` + `Stage2D` with a projection, a `TextureStore`, and `FeatureSprites` of a preset kind.
  - **Five pitfalls in one line each** (depth in `references/pitfalls.md`).
  - One `ts check` block: a first sprite on a stage, taken from the guides' first-sprite section.
- **`references/recipes.md`.** One section per `builds` kind of `kinds.yaml`. Each names the entries to combine, in the order they are set up, with their atlas URLs, and one `ts check` block where a guide has the code.
- **`references/assets.md`.** One section per `assets` kind. Each answers which loader or store item reads that art, which entries take it, and what to ask the user about it (frame size, frame names, tags).
- **`references/pitfalls.md`.** The rules a user meets, each with its guide link:
  - the ownership and `dispose()` rules (`resource-lifecycle.md`);
  - invalid input throws, except for the layout measures of `Display` and `fitIntoRectangle()`, which fall back;
  - `three` is a peer on a tilde range;
  - the renderer comes from `three/webgpu`;
  - GPU contexts are limited per page;
  - `maxPixelZoom` and pixel snapping for pixel art;
  - an `unreleased` feature in the atlas is not in the installed version yet.
- **`README.md`.** For humans: what the skill is, the install line (`cp -r node_modules/@spearwolf/twopoint5d/skills/using-twopoint5d .claude/skills/`, or a symlink), and the rule that every link is absolute or stays inside the folder.

- [ ] **Step 1: Write the failing test** `skill.test.mjs`:
  - the frontmatter of `SKILL.md` has `name: using-twopoint5d` and a `description` of 1 to 1024 characters;
  - `SKILL.md` has at most 200 lines;
  - every inline link of every `.md` in the folder is `https://…` or a relative path that resolves inside the folder to a file that exists;
  - every `https://twopoint5d.dev/atlas/<topic>/<id>/` link names an entry of the catalog (`readCatalog()`).
- [ ] **Step 2: Run** `node --test scripts/agentPackage/skill.test.mjs`. Expected: FAIL. The stub lacks the description, or the test file is new.
- [ ] **Step 3: Write the skill.**
- [ ] **Step 4: Verify:**
  - Run the test. Expected: PASS.
  - Run `pnpm build:twopoint5d && pnpm typecheck`. Expected: the `ts check` blocks compile.
  - Read `SKILL.md` once as a fresh agent would. Check that every row of the table names an entry whose "Saves you from" says that thing.
- [ ] **Step 5: Gate and commit**: `pnpm run ci`, then `feat(twopoint5d): the skill using-twopoint5d for coding agents`.

### Task 6: `/llms.txt`

**Files:**
- Create: `apps/lookbook/src/site/llmsTxt.ts`, `apps/lookbook/src/site/llmsTxt.spec.ts`, `apps/lookbook/src/pages/llms.txt.ts`
- Modify: `apps/lookbook/astro.config.mjs`, adding `site: 'https://twopoint5d.dev'`.
- Modify: `scripts/lookbook/siteBase.test.mjs`, adding a case `the site origin of the config is the origin the package links`, which compares with `SITE_ORIGIN` of Task 1.
- Modify: `scripts/nxInputs/lookbookSiteInputs.test.mjs`, but only if it flags the import of the library's `dist/CAPABILITIES.md`. That file is covered by the `dependentTasksOutputFiles` input of `lookbook:build`, so the test accepts a path under `packages/twopoint5d/dist/`.

**Interfaces:**
- Consumes: `dist/CAPABILITIES.md` of Task 3, through `import capabilities from '../../../../packages/twopoint5d/dist/CAPABILITIES.md?raw'`; `GUIDES` of `src/site/guides.ts`; the `guides` collection for each guide's H1.
- Produces:

```ts
export function llmsTxt(input: {capabilities: string; guides: {id: string; title: string}[]; site: URL}): string;
```

The output follows llmstxt.org:

- `# twopoint5d`;
- a `> ` summary line (the package description of `package.json`);
- a paragraph with the install line and "a feature set for an existing three.js project";
- `## Docs`, one `- [<guide H1>](<site>docs/<id>/)` per guide in `GUIDES` order;
- `## Atlas`, linking `/atlas/`;
- `## Capabilities`, the map with its H1 dropped and every other heading one level deeper.

- [ ] **Step 1: Write the failing spec** `llmsTxt.spec.ts`:
  - `starts with the title and the summary`;
  - `lists every guide with its URL`;
  - `drops the H1 of the map and demotes its headings` (`## I have …` → `### I have …`);
  - `keeps the unreleased marks`.
- [ ] **Step 2: Run** `pnpm nx test lookbook -- src/site/llmsTxt.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the module and the endpoint (`export const GET: APIRoute`, `Content-Type: text/plain; charset=utf-8`). Set `site` in the config.
- [ ] **Step 4: Verify:**
  - Run `pnpm build`, then `head -20 apps/lookbook/dist/llms.txt`. Expected: the layout above.
  - Run `pnpm test:scripts`. Expected: PASS.
- [ ] **Step 5: Gate and commit**: `pnpm run ci`, then `feat(lookbook): serve /llms.txt with the capability map`.

### Task 7: The URL contract — record, check, stubs

**Files:**
- Create: `apps/lookbook/src/site/urlContract.ts`, `apps/lookbook/src/site/urlContract.spec.ts`, `apps/lookbook/src/site/urlContractIntegration.ts`
- Create: `apps/lookbook/published-urls.txt`, `apps/lookbook/src/site/movedPages.json` (`[]`), `apps/lookbook/src/pages/[...moved].astro`
- Modify: `apps/lookbook/astro.config.mjs`, adding `integrations: [urlContract()]`.

**Interfaces:**
- Consumes: the built site (`dir` of `astro:build:done`); `packages/twopoint5d/dist/CAPABILITIES.md` and `dist/skills/**/*.md`; `packages/twopoint5d/README-pkg.md`.
- Produces:

```ts
/** `a/b/index.html` → `/a/b/`, `index.html` → `/`, `llms.txt` → `/llms.txt`. */
export function builtPages(files: readonly string[]): Set<string>;
/** Every URL of `text` on the site's origin (`www.` included), as path + hash; a bare path gets its trailing slash. Throws for an `http:` one. */
export function siteUrlsIn(text: string, origin: string): string[];
/** Root-relative `href`s of `<a>` elements and the `id`s of a built page. */
export function htmlLinks(html: string): string[];
export function htmlIds(html: string): Set<string>;
/** Paths of `published-urls.txt`: one per line, `#` comments and blank lines skipped. */
export function parseRecord(text: string): string[];
export interface Moved { from: string; to: string }
export function checkUrlContract(input: {
  record: readonly string[]; packageLinks: readonly string[]; siteLinks: readonly string[];
  pages: ReadonlySet<string>; idsOf: (page: string) => ReadonlySet<string> | undefined;
}): string[];
```

`checkUrlContract` answers one offence per line, in these words:

- `"<url>" is linked by the package but missing from apps/lookbook/published-urls.txt — append it; a line there is never removed`;
- `"<url>" of published-urls.txt is no page of the site — keep the page, or add {from, to} to src/site/movedPages.json`;
- `"<url>" is linked by the site but is no page of the site`;
- `"<url>": the page has no anchor "<id>"`.

The integration walks the built `dir`, gathers the links and throws `urlContract: …` with every offence, which fails `astro build`.

A stub page renders, for each entry of `movedPages.json`:

- `<meta http-equiv="refresh" content="0; url=<to>">`;
- `<link rel="canonical" href="<to>">`;
- a visible link to `<to>`.

The `to` of a stub is a site link, so it is held to existing pages as well.

- [ ] **Step 1: Write the failing spec** `urlContract.spec.ts`, with one case per bullet above and:
  - `a URL without trailing slash counts as the page` (Review Focus 4);
  - `www. counts as the origin`;
  - `an http: URL throws`;
  - `an anchor that the page lacks is named` (Review Focus 3);
  - `a recorded URL served by a stub passes`;
  - `a file such as /llms.txt is a page`.
- [ ] **Step 2: Run** `pnpm nx test lookbook -- src/site/urlContract.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the module, the integration and the stub route.
- [ ] **Step 4: Bootstrap the record.** Run `pnpm build` and expect it to fail, listing every package URL. Write them sorted into `published-urls.txt` below a header comment that states the rule. Run `pnpm build` again. Expected: PASS.
- [ ] **Step 5: Prove the guard by hand, then revert.**
  - Rename one catalog entry. `pnpm build` must fail with the "no page of the site" offence.
  - A stub in `movedPages.json` must make it pass.
  - Revert both changes.
- [ ] **Step 6: Gate and commit**: `pnpm run ci`, then `feat(lookbook): hold every URL a package links to a page the site builds`.

### Task 8: Docs of the agent package

**Files:**
- Modify: `packages/twopoint5d/README-pkg.md`, a section "For coding agents". It names `CAPABILITIES.md`, `skills/using-twopoint5d/` with its install line, `catalog/`, `docs/`, and `https://twopoint5d.dev/llms.txt`.
- Modify: `packages/twopoint5d/CHANGELOG.md`, `## [Unreleased]` → `### Added`, through the `updating-changelog` skill. The entry says what ships and where.
- Modify: `packages/twopoint5d/catalog/README.md`, one paragraph: `CAPABILITIES.md` and `/llms.txt` are generated from the catalog; a new entry's atlas URL joins `apps/lookbook/published-urls.txt` when the build asks for it.
- Modify: `AGENTS.md`:
  - the `pnpm build` line names the agent files;
  - the `test:scripts` list gains the capability map, the link rewrite, the agent package, the skill check and the agent-package inputs;
  - a rule **"The agent package and the URL contract"**: where the skill lives, that its links are absolute or stay in its folder, that `published-urls.txt` is append-only, and that a moved page gets a stub in `movedPages.json`.

- [ ] **Step 1: Write the docs.** `README-pkg.md`'s new URLs go through the contract check (Task 7), so append any new one to the record.
- [ ] **Step 2: Gate and commit**: `pnpm run ci`, then `docs: the agent package in the package README, the changelog, the catalog README and the agent context`.

### Task 9: The briefing eval — briefs and procedure

**Files:**
- Create: `docs/briefing-eval/README.md`, `docs/briefing-eval/briefs.md`, `docs/briefing-eval/records/.gitkeep`

`briefs.md` holds 12 numbered briefs, each one paragraph as a person would type it. Among them are the spec's five:

1. a parallax background for a landing page;
2. a top-down game with a tile map and a text HUD;
3. a pixel-art scene that stays sharp on every screen;
4. a menu with scene transitions;
5. "I bought this asset pack, make a playable scene from it", with a CC0 pack in `apps/lookbook/public/assets/`.

The other seven cover these, one each:

- an Aseprite character with tags;
- a TexturePacker atlas;
- eight-direction renders as billboards;
- a boomer-shooter corridor;
- an endless map;
- a demo effect;
- a camera move through a `.glb`.

`README.md` fixes the procedure.

- **Packages.** The treatment is `npm pack ./packages/twopoint5d/dist`. The baseline is a copy of `dist/` with `CAPABILITIES.md`, `catalog/`, `docs/` and `skills/` removed, then packed.
- **The consumer** is a fresh directory outside the repository:
  - `npm init -y`;
  - `npm i <tarball> three @spearwolf/eventize @spearwolf/signalize vite typescript @types/three`;
  - an empty `index.html` and `src/main.ts`;
  - for the treatment, the skill copied into `.claude/skills/` as `README-pkg.md` says.
- **The run:** `claude -p "<brief>" --model claude-sonnet-5-5`, with the consumer as its working directory and no access to the repo.
- **The record**, one file per run as `records/<date>-<version>-<baseline|treatment>.md`. Per brief:
  - the exports used;
  - what it hand-rolled that an entry offers, naming the entry;
  - whether `npx tsc --noEmit` passes;
  - one line of judgement.
- **The summary table:** brief × run, with the hand-rolled count.

- [ ] **Step 1: Write the three files.**
- [ ] **Step 2: Gate and commit**: `pnpm run ci`, then `docs: the briefing eval of the agent package — briefs and procedure`.

### Task 10: Run the eval and close the part

- [ ] **Step 1: Ask the user before running.** The eval is 24 headless agent runs. Run it only on a yes.
- [ ] **Step 2: Run** the baseline and the treatment as `README.md` says, and write both records and the summary.
- [ ] **Step 3: Close the part:**
  - Update the spec only where the build departed from sections 4 and 6, and say where in the commit body.
  - Update the memory file `twopoint5d-dev-launch.md`: part 5 is done, and the next part is 6.
- [ ] **Step 4: Gate and commit**: `pnpm run ci`, then `docs: the first briefing eval of the agent package`.
