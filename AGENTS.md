# AGENTS.md

`twopoint5d` is a TypeScript toolkit for 2.5D rendering with three.js — lots of 2D
sprites and billboards in a 3D scene. It is not a three.js wrapper; it adds features to
existing three.js projects. Nx + pnpm workspaces monorepo, ESM only.

This file is the agent context for the whole repo. It holds what you would otherwise
have to dig for. Everything else is in the linked docs, read them when the task needs
them.

## Projects

| Path | Role |
| --- | --- |
| `packages/twopoint5d` | the published library `@spearwolf/twopoint5d` — almost all work happens here |
| `packages/twopoint5d-testing` | browser integration tests, each file that renders under WebGPU and under WebGL 2, kept out of the library so it stays Vitest-only, and the type check of the docs' marked code blocks |
| `apps/lookbook` | the Astro site — lookbook, atlas, docs, the page for agents (`/agents/`), the changelog (`/changelog/`) and the credits (`/credits/`), every guide, every atlas page and the changelog served as Markdown too — and the de-facto live documentation |
| `scripts` | the Node scripts — publish pipeline, CI cache server, the checks of the repo; as an Nx project only their type check |

Nx tags select projects in the root scripts: `twopoint5d` (library + browser harness),
`ci` (Vitest suite), `browser` (Playwright suite), `app` (lookbook), `scripts` (the type
check of `scripts/`). A project without tags silently drops out of every
`--projects=tag:…` run.

The repo root also carries large generated files — `audit.json`, `audit.md`, `remediation-plan.md`.
Do not read them unless the task is about them.

## Commands

All from the repo root. Node `^24.16.0 || >=26.3.0` (no 25.x), pnpm `>=10.22.0` —
`engines` in `package.json`.

- `pnpm install` — its `prepare` script (`scripts/ci/installGitHooks.mjs`) points Git's
  `core.hooksPath` at `.githooks/` when it runs at the top of a Git work tree, unless the
  checkout sets another hooks path, and names on stderr the hooks this switches off: hooks
  of one's own in `.git/hooks`, or a global `core.hooksPath`. In `.githooks/`,
  `pre-commit` runs `biome check` on the staged files, and the four hooks of Git LFS lie
  beside it, because `core.hooksPath` switches off those in `.git/hooks` — so on a branch
  or commit without `.githooks/` no hook runs, LFS's `pre-push` included
- `pnpm outdated -r` — what is behind in every project of the workspace, the catalog
  included; updates come through Dependabot (`.github/dependabot.yml`), and pnpm installs
  no release younger than a day (`minimumReleaseAge` in `pnpm-workspace.yaml`)
- `pnpm exec playwright install chromium firefox webkit` — the browsers for
  `pnpm test:browser`; once after the first install and after every Playwright bump
- `pnpm lint` — `biome ci --error-on-warnings`: Biome's linter and formatter check,
  nothing written, and a warning fails it as an error does; `pnpm format` writes the
  formatting and the safe lint fixes (`biome check --write`). Config in `biome.jsonc`; a
  suppression is `// biome-ignore <rule>: <reason>`, and the reason is required
- `pnpm build` — everything; `pnpm build:twopoint5d` — the library only, which compiles,
  writes the `package.json` and then the agent files into `dist/`: `CAPABILITIES.md` from
  the catalog, `catalog/`, `docs/` with the guides and their images, and
  `skills/using-twopoint5d/` (`scripts/makeAgentPackage.mjs`). `astro build` of the lookbook
  fails on a broken URL contract, see "The agent package and the URL contract" below
- `pnpm test` — everything; `pnpm test:ci` — Vitest only, no browser;
  `pnpm test:browser` — Playwright only, all four launchers; `pnpm test:browser:quick` — the
  same tests under Chromium with WebGPU alone; `pnpm test:affected` — Nx affected graph
- `pnpm test:coverage` — the library's Vitest suite once with coverage, held to the
  thresholds in `packages/twopoint5d/vite.config.ts`, without the allocation specs, and
  the specs of the lookbook, held to those in `apps/lookbook/vitest.config.ts`, whose list
  of measured modules `scripts/coverage/lookbookCoverageModules.test.mjs` holds to every
  module with a spec of its own name; `pnpm test`, `pnpm test:ci` and a single-file run
  measure nothing. Every directory under the library's `src/` has a threshold of its own or
  is taken out of the measurement, held by
  `scripts/coverage/libraryCoverageThresholds.test.mjs`
- `pnpm test:allocations` — the allocation specs (`src/**/hot-path-allocations*.spec.ts`)
  alone, without coverage: the Vitest project `allocations` in
  `packages/twopoint5d/vite.config.ts`, 30 s per test. Its workers compile optimized code
  in the main thread (`--no-concurrent-recompilation --no-concurrent-osr`): which calls V8
  inlines hangs on the moment a function is optimized, and with background compile jobs
  that moment — and with it the verdict — shifted with the load of the machine. So a
  failure on CI is one on every machine. A case measures under the V8
  feedback of the cases before it in its file, so a failure is reproduced with the whole
  file, never with `-t`. `pnpm test` runs them along with the rest. The Nx hash of the
  Vitest targets includes `node --version`, so the cache replays no measurement taken
  under another Node
- `pnpm bench` — the library's hot-path benchmarks (`src/**/*.bench.ts`) through
  `vitest bench`; the timings land in `packages/twopoint5d/bench-results/results.json`,
  which the nightly workflow `bench.yml` archives and whose medians it compares with the
  last archive of the default branch: more than 30 % slower puts a warning on the job
  summary. Not part of `pnpm run ci` nor of the CI workflow: timings are not held to a
  limit
- `pnpm test:scripts` — `node --test` over the helpers of the publish pipeline, the CI
  cache server, the lock of the local gate, the audit filter of the deploy, the
  peer-dependency check, the docs' code block check, the Nameable-Types check, the feature
  catalog and the agent package, the scanner of the briefing eval and the lookbook's
  preview generator (`scripts/**/*.test.mjs`), plus specs that start
  `makePackageJson.mjs`, `checkPeerDependenciesOnly.mjs`, `checkNameableTypes.mjs`,
  `nxCacheServer.mjs`, `runExclusive.mjs`, `auditInstalledDependencies.mjs`,
  `installGitHooks.mjs`, `compareBenchResults.mjs` and `countHandRolled.mjs` as child
  processes, one that holds the hooks under `.githooks/`, one that holds the coverage
  thresholds of the library to the directories under its `src/`, one that holds the
  `sideEffects` of the library to the modules that run a statement as they load, one that
  checks the lookbook's vendored `rainbow-line` script, one that holds the tags and routes
  of the lookbook's demo metadata to the library's exports and the tags of what a page
  constructs, one that holds the lookbook's pages and URLs to a site served from the root
  and the origin of the site's config to the one the package links (`siteBase.test.mjs`),
  one that holds the links and tables of the guides, one that holds the whole page of an
  open world in its guide to the copy in the skill, one that asks Nx whether the site's
  build sees every guide and catalog file and the changelog, one that asks Nx whether the
  lookbook's test and coverage targets see the out-of-app files its site modules import and
  the data files of its assets, one that asks Nx whether each type check sees every file of
  its programs, one that asks Nx whether the browser tests' targets see the files the tests
  load, one that holds the lookbook's coverage list to its specs, one that holds the debug
  pages of the Firefox launcher to the visible browser,
  one that holds the feature catalog under `packages/twopoint5d/catalog/` to the library's
  exports, the lookbook demos, the guides and the changelog, one that holds its
  hand-rolled patterns off the code of the guides and the skill, one that builds the capability map from
  the catalog, one that rewrites the links of the guides that leave the shipped set, one
  that writes the agent package into a directory, one that holds the skill's links to its
  folder, the site's absolute URLs and the catalog, one that asks Nx whether the library's
  build sees every file the agent package is made of, one that asks Nx whether the tests and
  type checks that run against the built library see its code and manifests and nothing else
  of its `dist/` — the one that needs `pnpm build:twopoint5d` first —, one that asks Nx
  whether the site's build sees the README and the changelog the URL contract reads,
  one that holds the preview images of the lookbook to its demos, ids and card size, one
  that holds the credits of the site to the files it ships and the art its demos load, one
  that holds the stills of the landing page to the size of their `<img>`, one that holds
  the view-transition names of the lookbook's navbar to its two pages and the stylesheets
  to those names, one that asks Nx whether every tracked Markdown file is an input of the
  docs' type check, one that asks Nx whether every tracked file under the library's `src/`
  is an input of its Vitest targets, and one that holds the publish script to Node's
  built-ins; the Nx project `scripts` has no `test` target, so `pnpm test` leaves them out
- one Vitest file: `pnpm nx test twopoint5d -- src/path/to/file.spec.ts`, in the lookbook
  `pnpm nx test lookbook -- src/demos/utils/checkJson.spec.ts`; every spec that reaches an
  uncommitted change: `pnpm nx test twopoint5d -- --changed`; one browser test file:
  `pnpm test:browser:quick --files test/stage-art.test.js` — the thirteen files that render
  nothing run along, in some three seconds
- `pnpm typecheck` — the library *including* its specs, which `pnpm build` skips, plus
  the lookbook's `.ts` and `.astro` files, the browser tests, the scripts under
  `scripts/` and the asset generators under `apps/lookbook/assets-src/`, the last three as
  JavaScript (`checkJs` under the strict root config: a parameter or variable whose type
  the checker cannot infer carries a JSDoc type; the generators without
  `noUncheckedIndexedAccess`, the reason stands in their `tsconfig.json`), and every code
  block marked `ts check` in the Markdown files; the tests and the blocks are checked
  against the built library; the configs of Vitest, Astro and the test runner are type-checked
  too
- `pnpm lookbook` — Astro dev server of the site at <http://localhost:4321/> (the root
  is the landing page, the lookbook lives at `/lookbook/`) and on every network interface
  (`server.host: true`). Run it once and pass on every URL it prints,
  the network ones included — they change with the network, so none is written down here.
  No port check before, no polling or probe after. Started by an agent, Astro moves the
  server into the background by itself, prints its URLs and the command returns while the
  server keeps running; `pnpm exec astro dev status`, `… logs` and `… stop` in
  `apps/lookbook` reach it. Started in a terminal, it stays in the foreground
- `pnpm lookbook:assets` — regenerates the generated assets of the lookbook demos under
  `apps/lookbook/public/assets/<demo>/` from `apps/lookbook/assets-src/`;
  `--only=<demo>,…` for some, `--skip-render` reuses Blender's render cache. Not part of
  `pnpm run ci`: the outputs are committed, and a change to an asset is a commit of its
  generator and its output together. Every output file, frame name, palette and font
  metric is documented in `apps/lookbook/assets-src/README.md`
- `pnpm lookbook:generate-previews` — the preview image of every lookbook demo, through
  Playwright's Chromium against `astro preview`; `--only=<name>,…` for some. Not part of
  `pnpm run ci`: it needs a browser and writes binary files. The protocol is in
  `apps/lookbook/README.md`, "Preview images"
- `pnpm lookbook:generate-landing-stills` — the stills of the landing page's live scenes, which
  stand in their boxes while a scene loads or cannot run, through Playwright's Chromium against
  `astro preview`; `--only=<name>,…` for some. Not part of `pnpm run ci`, for the same reasons. The
  protocol is in `apps/lookbook/README.md`, "Landing page stills"
- `pnpm audit:md` — writes `audit.md` anew from `audit.json`; `pnpm audit:html` — serves the
  same report as an interactive page, rendered live from `audit.json`, until it is stopped, and
  prints its URL. Both call the renderer of the `js-ts-project-audit` skill under
  `~/.claude/skills/`, so they run only where that skill is installed. `audit.json` and
  `audit.md` are committed, an `audit.html` is ignored by Git
- `pnpm run ci` (alias `pnpm cbt`) — the full gate: clean, then `ci:checks` (lint,
  build, typecheck, checkPkgTypes, checkNameableTypes, lintPkg, test:scripts), then
  the coverage and the allocation specs side by side, then test:browser. When to run it stands
  in "Which tests, and when"; the pre-commit hook checks only lint and format of the staged
  files. CI runs the
  four parts as parallel jobs, `ci:checks` once on Node 24 and once on Node 26. Locally
  it runs the chain `ci:gate` under the lock `.nx/ci-gate.lock`
  (`scripts/ci/runExclusive.mjs`) and refuses while another run holds it in this checkout.

### Which tests, and when

The gate loads the machine for minutes, and someone may be working on it. So it runs once per
piece of work, not once per edit:

1. **While you work** — the specs of what you change, by file or with `--changed`, and for
   rendering or GPU-buffer code the browser test files it touches, under
   `pnpm test:browser:quick --files …`.
2. **Before an intermediate commit on a branch** — the same, plus `pnpm typecheck`.
3. **Once, when the work is done**, before it goes onto `main` — `pnpm run ci`, with all four
   launchers. Firefox, WebKit and Chromium under WebGL 2 are first seen here, so work on
   shaders, on the backend or on input events runs `pnpm test:browser --files …` earlier.

Nothing is left out for good: CI runs the whole gate on every push. Never start two suites side by
side by hand; the gate and the configs already run in parallel what gains from it.

Never run `pnpm publishNpmPkg` or anything in `scripts/publishNpmPkg.mjs` without an
explicit instruction.

## Rules you cannot read off the code

- **Public surface.** `packages/twopoint5d/src/index.ts` re-exports each module's
  `public-api.ts`. Anything not re-exported there is internal, and a new public symbol
  is not published until you add it to its module's `public-api.ts`.
- **Imports.** Relative imports carry the `.js` suffix (NodeNext) even though the
  sources are `.ts`. Types use `import type` — lint enforces it.
- **Code that runs as a module loads.** A statement at the top level of a module under
  `packages/twopoint5d/src`, outside any declaration, needs the module in `sideEffects` of
  `packages/twopoint5d/package.json` as `**/<dir>/<Module>.js`: a bundler leaves out a module
  none of whose exports a bundle uses, and the statement with it. An import of a module alone
  (`import './x.js'`) is such a statement, since it runs that module.
  `scripts/sideEffects/librarySideEffects.test.mjs` fails on such a module missing from the
  list, on an entry that names none and on one that also matches a module without such a
  statement. Wiring that other modules rely on stands as a statement of its own, never inside
  the initializer of a constant, which the spec does not see.
- **Private members.** In `packages/twopoint5d/src` a member private to its class is an
  ECMAScript private member — `#field`, `#method()`, `static #helper()` —, never
  TypeScript's `private`, whose member stays reachable at run time; that holds for
  constructor parameters too. `protected` stays for what a subclass reads. A `#` method
  allocates no more on a hot path than a public one, and `pnpm test:allocations` holds the
  hot paths free of allocations.
- **Error and warning messages** start with their subject, unbracketed: the class
  (`BitmapFont: …`), the call — `VertexObjectPool#sortBy(): …`, `new Display(): …`,
  `RootRenderPipeline.buildOutputNode(): …` —, or a function by its bare name
  (`writeText: …`). A quoted name may follow the subject where it tells instances apart
  (`FeatureSprites "hud": …`). The subject is followed by a colon and what is wrong, or a
  sentence goes on from it (`StageRenderer#add() cannot take …`). A number check goes
  through the helpers in `src/utils/` — `assertFinite()`, `assertPositiveFinite()`,
  `assertFiniteAtLeast()`, `assertShare()`, `assertPositiveShare()`, `assertWholeNumber()`,
  `assertWholeNumberOrInfinity()` —, which write
  `Subject: name must be a finite number …, got …` or `… a whole number …, got …`, a lower
  bound as `of 1 or more` and a limit that `Infinity` turns off with
  `, or Infinity`. A check whose message says more — an upper bound other than the 1 of a
  share, the place of the value in a list, a hint after it — writes its own in the same
  words; one on a hot path stays inline, with a comment that says why. A refused value is
  quoted through `describeValue()` in `src/utils/`, never through `String()`,
  `JSON.stringify()`, `toString()` or an interpolation, bare or in quotes of its own: it
  writes a string in double quotes, with a quote, a backslash, a control char, a line or
  paragraph separator and a lone surrogate escaped as in a JSON string, a symbol as
  `Symbol(a)`, a BigInt as `1n`, and an array or a plain object by its content, and it
  throws for no value. Every name a message writes goes through it as well, typed as a
  string or a symbol — of a feature, a stage, a frame, a resource, a url —: the one that
  tells instances apart (`FeatureSprites "hud": …`), the one a look-up did not find, and
  each of a list of the names that are known (`its tags are: "idle", "run"`); and so does
  each argument of a call a message writes out (`getAsync("hero", ["atlas", "texture"])`).
  A message quotes no interpolation by hand: a `"${name}"` would leave a quote, a backslash
  or a line break in the name unescaped. The words of the library's own vocabulary — the
  keys of its options, the choices it lists from a constant, the names of its exports — are
  text of the message, not names. A three.js object refused for its class is named by its
  `type`, through `describeThreeValue()` in `src/utils/`. A failure of `expectDefined()`
  reports a broken invariant of the library, not a refusal, and names no subject; the
  refusals a feature's `checkKind` throws get theirs from `defineSprite()`.
- **Invalid input is refused.** A value a public call or setter cannot use throws, in the
  words of the rule above, and the object keeps what it held; nothing is passed over or
  replaced without a word. The one exception are the measures a layout may hand in anew
  with every frame: `Display#pixelZoom`, `#maxPixelRatio`, `#maxPixels`,
  `#resolutionScale` and `#maxDeltaTime`, `Chronometer#maxDeltaTime`, the options
  `maxPixelRatio` and `maxPixels` of `new Display()`, `pixelZoom`, `minPixelZoom` and
  `maxPixelZoom` of `fitIntoRectangle()`, and the `pixelRatio` that comes with a size —
  of `fitIntoRectangle()`, of `updateViewRect()` of `OrthographicProjection` and
  `ParallaxProjection`, of `Stage2D#resize()`, of `StageRenderer#resize()` (a
  `StageDirector`'s included) and of `Canvas2DStage#setContainerSize()`. They count an
  invalid value — the `NaN` of a container 0 pixels wide while the page lays it out, a
  negative one — as the value that leaves them without effect (`0`; `1` for
  `resolutionScale`, the `pixelZoom` of `fitIntoRectangle()` and every `pixelRatio`;
  `minPixelZoom` and `maxPixelZoom` do not apply), and their TSDoc says so: the frame is
  drawn with the fallback instead of throwing in it. A new measure of that kind joins this
  list; every other input throws.
- **Shared dependency versions.** `three`, `@types/three`, `@spearwolf/eventize`,
  `@spearwolf/signalize` are pinned in the `catalog:` block of `pnpm-workspace.yaml`.
  Bump them there, never in an individual `package.json`. The catalog also holds every
  tool that more than one manifest names — `typescript` (7), `rimraf`, `@types/node`,
  `playwright`, `vitest`, `@vitest/coverage-v8`, `yaml` —, likewise to be raised only there.
  `three`, `@spearwolf/eventize` and `@spearwolf/signalize` are peer dependencies of the
  library; `@types/three` is an optional one (only a TypeScript consumer needs it). The
  catalog range lands verbatim in the published manifest, and a 0.x minor of `three`
  breaks, so `three` stays on the tilde — and every `three` bump is a release: until the
  library publishes, a consumer on the newer `three` meets a peer conflict.
  [Monorepo architecture §5](docs/architecture.md#5-shared-dependency-versions) lists the
  steps of a bump.
- **Each package declares what it uses.** A workspace package lists every tool its scripts
  call and every package its code, specs, tests and configs import — type packages
  included — in its own `package.json`. The root lists only what the root scripts,
  `scripts/` and the workflows call at the root. pnpm resolves an undeclared package from
  the root's `node_modules` as long as the root has it, so a missing entry shows only in a
  filtered install like the deploy's.
- **Two TypeScripts.** `tsc` is TypeScript 7 — it builds the library and runs every type
  check outside the lookbook. Its compiler API (`typescript/sync`, `typescript/ast`) is
  not the classic one, so a script that needs `createProgram()` and its kin imports the
  classic API from `@typescript/typescript6`, never from `typescript`. The lookbook keeps
  its own TypeScript 6 for `astro check`, whose peer range ends at 6: `typescript` there
  is the alias `npm:@typescript/typescript6`, so an update of the catalog's `typescript`
  never reaches it, and its binary is `tsc6`, not `tsc` ([monorepo architecture
  §5](docs/architecture.md#5-shared-dependency-versions)).
- **`apps/lookbook/public/js/rainbow-line-v0.6.0.js`** is the web component behind every
  `RainbowLine` from `@spearwolf/astro-rainbow-line`. That component emits
  `<script src="${BASE_URL}/js/rainbow-line-v0.6.0.js">` at runtime and expects the file
  in `public/` — it ships a copy but does not serve it. The only reference lives inside
  `node_modules`, so a grep of the repo finds nothing; the file is not dead weight and
  stays. Keep it byte-for-byte identical to the package's copy, and replace it when a
  package bump changes the version in that path —
  `scripts/lookbook/rainbowLineScript.test.mjs` (`pnpm test:scripts`) fails otherwise.
  The `!apps/lookbook/public/js` entry in `biome.jsonc` exists for it and stays too.
- **Creating assets.** Where the `asset-creation` skill is available in the local
  environment, it is cleared for use at any time, without asking first, for the lookbook
  demos, other demos and every asset the development of this project needs. An asset
  that lands in the repo gets its credit in `apps/lookbook/src/data/credits.json` — origin, tools,
  license, the demos that load it; `assetCredits.test.mjs` fails otherwise — and stays reproducible: its generator goes under
  `apps/lookbook/assets-src/`, its output is documented in that directory's `README.md`,
  and both are committed together, as `pnpm lookbook:assets` above describes.
- **The agent package and the URL contract.** The skill lives in
  `packages/twopoint5d/skills/using-twopoint5d/` and is installed as a folder of its own, so
  its links are absolute (`https://twopoint5d.dev/…`) or stay inside that folder, never
  `../`; `skill.test.mjs` fails otherwise. The capability map, the skill and
  `README-pkg.md` link pages of `twopoint5d.dev` — so does `CHANGELOG.md`, which the publish copies into every package, and the contract scans it too — and an agent follows such a link long after
  the release: `apps/lookbook/published-urls.txt` records every one, is append-only and is
  never pruned, and `astro build` fails when a URL a package file links is missing there or
  a URL of the record or an internal link of the site is no page or no anchor. A recorded anchor
  freezes the id of its heading: a stub page carries no ids, and the build fails when the
  heading of a recorded `…/#anchor` is renamed, so keep the heading text as it is. A new URL the
  build asks for is appended to the record, which stays sorted. A page that
  moves keeps its old URL as a stub: add `{from, to}` to
  `apps/lookbook/src/site/movedPages.json`, which `src/pages/[...moved].astro` renders.
  `scripts/publishNpmPkg/releaseFiles.mjs` refuses a package without the agent files.
- **A change reaches the agent package in the same commit.** What a consumer sees anew — an
  export, an option, a default, a behaviour — changes, beside the guide section, the catalog
  entry that claims the export (its lead, "Good for", "Not for", "Saves you from", `handRolled`)
  and every row of the skill's table and every recipe in `skills/using-twopoint5d/` that shows
  it. The CI holds the structure — every export claimed by an entry or `plumbing.yaml`, `since`
  to the changelog, the code blocks of guides, skill and recipes type-checked — but not the
  meaning of the text; step 6 of the `updating-changelog` skill walks through it.
- **Publishing** happens from the generated `dist/`, never from `packages/twopoint5d/`.
  `scripts/makePackageJson*`, `scripts/makeAgentPackage.mjs` with `scripts/agentPackage/`,
  `scripts/checkNameableTypes*`, `scripts/checkPeerDependenciesOnly*`,
  `scripts/publishNpmPkg*` and what these import from `scripts/catalog/` and
  `scripts/shared/` are the publish pipeline — changes there can break the published
  package. Nothing else under `scripts/` publishes anything.
  `scripts/publishNpmPkg.mjs` and `scripts/publishNpmPkg/` import nothing but Node's
  built-ins (`node:`) and each other, because the publish job of the deploy installs
  nothing; `builtinImportsOnly.test.mjs` fails on anything else.
- **Exit codes of the scripts.** A check or generator under `scripts/` exits 0 when it is
  done with nothing to report, 1 when it ran and found something — an offence, an item
  that failed — and names it in its output, and 2 when it could not run: an argument
  missing or wrong, an input it cannot read, a tool that fails. Its header comment lists
  its codes. Six scripts keep codes of their own, and their header comments say so.
  `runExclusive.mjs` passes on the exit code of its command, `installGitHooks.mjs`
  always exits 0 and `briefingEval/countHandRolled.mjs` exits 0 with or without hits. The
  steps of the build and the publish — `makePackageJson.mjs`, `makeAgentPackage.mjs`,
  `publishNpmPkg.mjs` — exit 1 whenever they fail, whatever the cause;
  `publishNpmPkg.mjs` exits 0 as well when it publishes nothing, because the version is
  a development one (`-dev`) or the registry has it already.
- **`dispose()` and ownership** follow [the resource lifecycle
  rules](packages/twopoint5d/docs/resource-lifecycle.md). They are binding, not
  advisory.
- **Two test surfaces.** `*.spec.ts` next to the source (Vitest, logic) — in the library
  and under `apps/lookbook/src/`, where they hold the logic of the demos, the landing page
  and the site (the demo pages are left to the preview generator) — and `*.test.js` in
  `packages/twopoint5d-testing/test/` (real browsers, visual, every file that renders
  under WebGPU and under WebGL 2; a file none of whose tests renders runs once per engine
  and goes into `RENDERER_FREE_FILES` in `web-test-runner.config.js`). A change to
  rendering or GPU-buffer code needs both.
  A `hot-path-allocations.spec.ts` measures the heap bytes of a hot-path call through
  `measureSettledBytes()` in `src/testing/`: it collects what earlier tests left behind
  before the round warms up and answers the lowest of three measurements of
  `measureAllocatedBytes()`, which empties only the young generation before its rounds.
  The Vitest config starts its workers with `--expose-gc` for these two helpers, and
  `src/testing/` never reaches `dist/`.
  A spec that measures bytes per tile or per vertex object as the difference of two
  sizes — two views of a camera, two ranges of a pool — calls `measureAllocatedBytes()`
  directly, so that the two sizes take turns within one sequence of measurements and a
  cost that is still settling falls on both alike; `measurePerTile()` in
  `src/map2d/hot-path-allocations.tilted-view.spec.ts` shows the sequence.
  A round hands the calls it measures whole numbers, constants and objects, never a
  fractional value it works out itself: V8 boxes such a value at each call it leaves
  un-inlined, and which calls it inlines shifts with the inlining budget, which block
  coverage uses up sooner — the round would measure heap numbers of its own. For the
  same reason a round calls a function that answers a fraction from one call site only:
  of two in one loop V8 may inline one, and the answer of the other is boxed in the round
  (`rampAt()` in `src/stage-art/hot-path-allocations.stage-art.spec.ts` measures its two
  easings in two rounds). Whether a
  method hands the values of its caller on without boxing them is checked by what it
  calls, as `src/sprites/hot-path-allocations.spec.ts` does for the sprite setters.
  The browser tests share their fixtures through
  `packages/twopoint5d-testing/test/helpers/fixtures.js`; a helper that a second test
  file needs goes there, not into both. A helper there carries JSDoc types for its
  parameters, because `tsconfig.json` of the package checks every test with `noImplicitAny`
  and `strictNullChecks`, and a test reads a target back through `readTargetPixels()`.
  Every browser test file passes both flags, and a new file falls under them by itself: a
  fixture variable that a `beforeEach` assigns carries its type at the declaration, without
  `undefined`, and the `afterEach` does not reset it; a value that may be missing is
  narrowed through chai's `assert.exists()`; a new sprite or vertex object comes from
  `spawnSprite()` or `spawnVO()` of the fixtures, which fail where the pool is full; an
  index into pixels or texels is read through `valueAt()` of the fixtures; no cast that
  only takes `undefined` away.
  A browser test that asserts what the canvas shows on the screen — the picture a frame
  that drew nothing has left there — reads it through `pageScreenshot()` of the fixtures,
  a screenshot Playwright takes of the page: `drawImage()`, `readPixels()` and a
  read-back of a target read the drawing buffer or the target, not what the compositor
  shows.
- **Code blocks in Markdown.** A plain `ts` code block is an excerpt and nothing checks
  it. A block that stands on its own — imports everything it uses, declares everything
  it names — carries `ts check` as its info string, and `pnpm typecheck` compiles it as
  a module of its own against the built library under the root tsconfig (unused locals
  and parameters allowed). In a `CHANGELOG.md` the check compiles only the blocks of the
  `## [Unreleased]` section: a released section is history, its blocks show the API of
  their release and are not marked after the fact.
  Backtick and tilde fences count alike, and a block marked `check` inside a blockquote
  fails the check, because quotes are not unwrapped and the block would go unchecked.
  A fence counts where CommonMark sees one: indented at most three columns past
  the start of its line or past the content of its list item; a line indented
  further is code of an indented block and opens no block. The checks of the guides —
  anchors, links, tables, the changelog —, the link rewrite of the agent package and the
  `/llms.txt` of the site read fences the same way (`scripts/shared/markdownFences.mjs`).
- **One gate per checkout.** Two runs side by side in one checkout — of `pnpm run ci`, of
  `clean`, of a build — delete the `dist/` the other is reading. Nx then records the run
  that broke as failed beside a passing run of the same hash and reports a flaky task
  that is none. `pnpm run ci` refuses a second run by its lock; `ci:gate` called directly
  and the single targets take no lock, so do not start them beside a running gate. Work
  that has to run in parallel — a second agent, a second gate — goes into a `git
  worktree`, which has a `dist/` and a lock of its own. Stop a run of your own through
  its own handle (its background task, its pid), never by a pattern such as `pkill -f
  web-test-runner`, which reaches the runs of others as well.
- **Commits** follow [Conventional
  Commits](https://www.conventionalcommits.org/en/v1.0.0/). Code, comments and docs are
  written in English.

## Working on the library

Read a module's sources whole instead of grepping symbol by symbol: the pooled-buffer,
signal and ownership plumbing only makes sense in one piece, and assembling it from grep
hits is how wrong assumptions get in. Whole does not mean the whole directory, though.
`controls`, `text` and `utils` hold about 1k lines each or less without their specs,
`grass`, `ground-shadows`, `ground-tracks`, `meshes`, `particles`, `picking`, `scatter`,
`terrain`, `water` and `wind` 1k to 3k with their specs, and `cat src/<module>/*.ts` is one
cheap call. The others are far larger, their specs not counted — `stage` about 16k lines,
`texture` about 9k, `display` about 7k, `sprites` about 10k and `map2d` about 7k with their
subdirectories, `vertex-objects` about 6k, `fields` about 5k, `stage-art` about 4k — and a
`cat` over one of them buries the part you need. Read those one area at a time: a class
together with the files beside it that it imports — in `stage` the camera rig, the
director, the renderer, or `Stage2D` with its projections; in `texture` the store, a
resource, the atlas loaders, or the frame-based animations; in `stage-art` `StageArt` with
its layout and its poses, or the readers of its sources.

`@spearwolf/eventize` and `@spearwolf/signalize` are used heavily. The `using-eventize`
and `using-signalize` skills carry the semantics that differ from other event and signal
libraries.

## Deeper docs

- [Library architecture](packages/twopoint5d/docs/architecture.md) — layers, the
  vertex-object core, what each module owns
- [Resource lifecycle](packages/twopoint5d/docs/resource-lifecycle.md) — `dispose()` and
  ownership
- [Vertex objects](packages/twopoint5d/src/vertex-objects/README.md) — what a
  description declares and which accessors it generates
- The guides of the library: [sprites](packages/twopoint5d/docs/sprites.md),
  [text](packages/twopoint5d/docs/text.md), [tile
  maps](packages/twopoint5d/docs/map2d.md),
  [display](packages/twopoint5d/docs/display.md),
  [textures](packages/twopoint5d/docs/textures.md),
  [stages](packages/twopoint5d/docs/stages.md), [stage
  art](packages/twopoint5d/docs/stage-art.md), [open
  worlds](packages/twopoint5d/docs/open-world.md) — written for the users of the library;
  they describe the code as it is, with no internals and no history, and a new or changed
  feature changes its guide section and its catalog entry in the same commit
- [Feature catalog](packages/twopoint5d/catalog/README.md) — written for deciders, human
  and agent: one entry per feature, what it is for and when to reach for it, linking its
  guide sections; every public export belongs to one entry or to its `plumbing.yaml`. The
  README says how an entry is written
- [Proposals](packages/twopoint5d/docs/proposals/README.md) — written for the developers
  of the library: the idea of each feature, its inner workings and the basis of its build;
  no tutorial for users. They may lag behind the code, and where one disagrees with a
  guide, the guide holds. Read the one for a feature before building or changing it, and
  the README for how guides and proposals divide their readers
- [Monorepo architecture](docs/architecture.md) — Nx targets and caching, the build and
  publish pipeline, the CI gate
