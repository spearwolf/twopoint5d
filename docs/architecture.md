# Monorepo architecture

How this workspace is wired: what Nx runs, how the published package is assembled, and
which knobs break things when turned. The library's own architecture is
[`packages/twopoint5d/docs/architecture.md`](../packages/twopoint5d/docs/architecture.md).

## 1. Projects and the dependency graph

pnpm workspaces (`pnpm-workspace.yaml`) define the packages, Nx (`nx.json` plus a
`project.json` per project) defines the task graph.

| Project | Path | Tags | Role |
| --- | --- | --- | --- |
| `twopoint5d` | `packages/twopoint5d` | `ci`, `twopoint5d` | the published library |
| `twopoint5d-testing` | `packages/twopoint5d-testing` | `browser`, `twopoint5d` | browser integration tests, under WebGPU and WebGL 2 |
| `lookbook` | `apps/lookbook` | `app`, `ci` | Astro showcase |
| `scripts` | `scripts` | `scripts` | the Node scripts; as a project only their type check |

`twopoint5d-testing` and `lookbook` both depend on the library through `workspace:*`, so
`dependsOn: ["^build"]` makes any test or dev-server run compile the library first.

Tags are how the root scripts select projects (`--projects=tag:ci`). A project without
tags does not error — it silently drops out of every tagged run. Give every new project
at least one tag.

## 2. Nx targets

`targetDefaults` in `nx.json` sets the shared behaviour:

- `build` — depends on `^build`, caches `{projectRoot}/dist`.
- `test` — depends on `^build`, cached. `namedInputs.vitestDefaults` lists what
  invalidates a Vitest run (config, `package.json`, the shared tsconfigs, the vitest
  binaries themselves, and the packages that specs and tested code load at runtime:
  `three`, `@spearwolf/eventize`, `@spearwolf/signalize`), and the Node
  version (`{"runtime": "node --version"}`): the allocation specs measure what V8
  allocates, and another V8 inlines differently. A spec that loads a
  package outside that list adds it there, or to the inputs of its own targets, as the
  lookbook does with `marked` and `yaml`; otherwise a bump of that package leaves an old
  result standing in the cache. `test` measures no coverage, so a run over a single
  spec is not held to thresholds meant for the whole suite.
- `typecheck` — cached, runs the project's own `typecheck` script. `scripts` has no
  manifest: its `project.json` calls `tsc` through `nx:run-commands` and names its
  inputs itself.
- `checkPkgTypes`, `checkNameableTypes`, `lintPkg`, `publishNpmPkg` — all depend on
  `build` and are deliberately uncached, since they inspect build output.

The library's Vitest config splits its specs into two projects, each with 30 seconds per
test: `allocations`, the allocation specs (`src/**/hot-path-allocations*.spec.ts`), and
`specs`, everything else. `test` runs both. The allocation specs measure heap bytes over
tens of thousands of hot-path calls; under V8 coverage those calls run some five times
slower, and on a shared CI runner a single test takes anywhere from 3.5 to 6 seconds, so
under Vitest's default timeout of 5 seconds the clock would decide the verdict instead of
the bytes.

The library and the lookbook each add a target `coverage`. The library's runs the project
`specs` with `--coverage`, cached with the inputs of `test`. Its output is
`{projectRoot}/coverage`, which the CI workflow archives. Without the allocation specs
the coverage still stays above every threshold. The lookbook's runs through
`apps/lookbook/vitest.config.ts` — Vitest reads that file, Astro does not; because
`vitestDefaults` knows only `vite.config.*`, the lookbook's `test` and `coverage` name the
file as an input themselves —, measures the logic modules its `coverage.include` names one
by one and hangs on the library's build output through `^build`, as its specs import
`@spearwolf/twopoint5d` from `dist/`. Its config turns `fsModuleCache` off: Vitest's cache of
transformed modules keeps the file an import resolved to, so after a change to the `exports`
of the library the specs would run against the old one. The CI workflow does not archive its
output.

The library also adds the target `allocations`, the project `allocations` without
coverage, cached with the inputs of `test`.

It also adds the target `bench`: `vitest bench` over `src/**/*.bench.ts`, uncached, since
a timing is never a cache hit. Its output is `{projectRoot}/bench-results/results.json`,
which the nightly workflow `bench.yml` archives and compares with the last archive of the
default branch (§3).

Per-project `inputs` narrow the cache key further. The library's `build` input list
excludes `*.spec.ts`, `*.bench.ts` and `src/testing/` — tests, benches and their helpers
do not invalidate a build, which is also why `pnpm build` alone never type-checks the
tests and `pnpm typecheck` exists separately.

The consumers of the library — `test`, `quick` and `typecheck` of `twopoint5d-testing`,
`build`, `typecheck`, `test` and `coverage` of `lookbook` — take its build output as input,
not its sources. They import its code only as `@spearwolf/twopoint5d`, that is from `dist/`,
so a change to a spec of the library leaves them in the cache, and a changed `dist/lib/`
does not. `dist/` holds the agent package beside the code (§4), and only `lookbook:build`
reads that, for the URL contract: it takes the whole of `dist/`
(`{"dependentTasksOutputFiles": "**/*", "transitive": true}`). The others take the named input
`builtLibrary`: `dist/lib/`, `dist/package.json` and the `package.json` of
`packages/twopoint5d/`, whose `exports` lead a workspace package to `dist/lib/`. So a change
to a guide, a catalog entry or the skill leaves the browser tests in the cache.
`scripts/nxInputs/builtLibraryInputs.test.mjs` asks Nx for the inputs it resolves and holds
the targets to exactly these files.

What a consumer reads from the library's directory beside that, its inputs name:
`twopoint5d-testing:test` and `:quick` the fixtures under `src/**/fixtures/`,
`lookbook:build` and `lookbook:typecheck` the guides, the catalog, the changelog and the
`package.json`, which a page of the site imports, `lookbook:build` `README-pkg.md` as
well, `lookbook:test` and `:coverage` the few files the modules and specs of the site
import.

`twopoint5d-testing:typecheck` reads every Markdown file git tracks, so each of them is an
input. It checks the browser tests through the package's own
`tsconfig.json` (`checkJs` under the strict root config, `noImplicitAny` and
`strictNullChecks` included), the test runner configs (`web-test-runner*.config.js`) as a
program of their own, `tsconfig.node.json`, and every code block marked `ts check` through
`scripts/checkDocSnippets.mjs`, all against the library's build output. Its inputs are
`builtLibrary`, the tests, the tsconfigs of the package and of the root, the test runner
configs, the `package.json` of the package, the modules of the check, those under
`scripts/shared/` — the tsconfig reader it shares with `checkNameableTypes` and the fence
reader it shares with the checks of the guides among them — and every Markdown file git
tracks: a marked block can sit in any tracked Markdown file, and one that stops compiling
has to turn the target red.
`project.json` names those files by the directories that hold tracked docs, and the five at
the root by name: `AGENTS.md`, `CLAUDE.md`, `README.md`, `audit.md`, which `pnpm audit:md`
writes, and `remediation-plan.md`. So an untracked note in any other place — which the
check never reads — does not invalidate the cache. The plan of a remediation run and its
files under `docs/remediation/` are inputs although they are untracked while the run lasts:
its last step commits them, and the gate has to hold on that commit.
`scripts/checkDocSnippets/typecheckInputs.test.mjs` asks Nx for the inputs it resolves and
fails on a tracked `*.md` outside them; a doc in a new place gets its glob there.

The inputs of the library's `test`, `coverage` and `allocations` are `vitestDefaults` and
every file under `src/`, not only its `.ts` files: specs read fixtures at runtime — bitmap
fonts, atlas JSON, images and the graphs of `presetGraphs.spec.ts` under `src/**/fixtures/`
—, and a changed fixture has to run them again.
`scripts/nxInputs/libraryVitestInputs.test.mjs` asks Nx for the inputs it resolves for the
three targets and fails on a tracked file under `src/` outside them.

Specs read files at runtime that no import names, and an import alone makes no file an
input. The lookbook's `test` and `coverage` therefore name the `.json` and `.fnt` files
under `public/assets/`, one by one the files outside the app that the modules and specs
under `src/site/` import, and, as external dependencies, `marked` and `yaml`, which
modules under `src/site/` import and `vitestDefaults` does not list. The browser tests
load fixtures of the library and images and atlases of the lookbook by URL:
`twopoint5d-testing:test` and `:quick` name the fixtures as a whole and the files of the
lookbook one pattern at a time, not the whole directory, so that a change to other art
does not start the suite anew. `scripts/nxInputs/browserTestAssets.test.mjs` holds them to
the files the tests name.

`scripts/nxInputs/typecheckPrograms.test.mjs` asks TypeScript for the files of every
program a `typecheck` target compiles and holds the inputs of the target to the tracked
ones among them.

Named inputs worth knowing: `sharedTsconfigs` (root + project tsconfig),
`builtLibrary` (what a consumer reads of the built library, above),
`makePackageJson` (everything that feeds the publish manifest, the root `package.json`
included) and `agentPackage` (the catalog, the Markdown files right under `docs/`, their
`guides.json` and their images, the skill, and the scripts that write them into `dist/`) —
change anything in the last two and the library rebuilds.

## 3. The CI gate

`pnpm run ci` (alias `pnpm cbt`) chains:

```
clean → ci:checks → coverage + allocations → test:browser
ci:checks = lint → build → typecheck → checkPkgTypes → checkNameableTypes → lintPkg → test:scripts
```

Coverage and allocation specs run side by side in one Nx call: the verdict of the allocation
specs does not hang on the load of the machine (§2). The browser tests wait for them, because
theirs — frames, timeouts, the graphics card — can.

The suites leave room for whoever works on the machine. The Vitest configs start eight workers at
most: the longest specs set the time, and on 24 cores, 24 workers took as long as eight, for a third
more CPU time and twice the memory. The browser tests run all four launchers with two pages each
from twelve cores on, Firefox in two processes of one page each, and two launchers with one page
below that, on the CI runner too. All three configs lower the priority of their process, which the
workers inherit. That holds for the CPU alone: Firefox and WebKit draw on the graphics card where
there is one, Chromium under WebGPU on SwiftShader, that is on the CPU. `twopoint5d-testing:quick`
(`pnpm test:browser:quick`) runs Chromium under WebGPU alone and serves the time of development; it
is no part of the gate.

The chain is the script `ci:gate`; `pnpm run ci` runs it through
`scripts/ci/runExclusive.mjs`, which holds the lock `.nx/ci-gate.lock` while the gate
runs. Two gates in one checkout break each other: the `clean` of the second deletes the
`dist/` the browser tests of the first are loading, and stopping them leaves Nx a failed
run beside a passing one of the same hash, which it reports as a flaky task. So a second
`pnpm run ci` refuses with exit code 1 while the process the lock names lives, and takes
the lock over once that process is gone. A second gate goes into a `git worktree`, which
has a `dist/` and a lock of its own. `ci:gate` called directly takes no lock.
Ctrl-C reaches the gate once: the terminal sends SIGINT to the whole foreground process
group, the command included, so the lock hands it on to nobody — Nx and pnpm take a second
SIGINT for "stop at once". It hands on SIGTERM and SIGHUP; a run is stopped by its pid
with SIGTERM, while a SIGINT to the pid of the lock alone stops nothing.

A commit runs a hook, not the gate: `.githooks/pre-commit` holds the staged files to
`biome check --staged --error-on-warnings`, the part of `lint` that is cheap enough for
every commit; the gate stays a run by hand. `pnpm install` sets `core.hooksPath` to
`.githooks` through the root's `prepare` (`scripts/ci/installGitHooks.mjs`) at the top of
a Git work tree, leaves a value of the repository's or the worktree's own config as it
is, and names on stderr the hooks this switches off — hooks of one's own in `.git/hooks`,
or a global `core.hooksPath`. `.githooks/` also holds the four hooks of Git LFS, because
`.gitattributes` sends `*.xcf` through LFS and `core.hooksPath` switches `.git/hooks` off.
The relative path holds for every worktree and every checkout: on a branch or commit
without `.githooks/` no hook runs at all, the `pre-push` of LFS included.

- `lint` = `biome ci --error-on-warnings .`: Biome checks the formatting of every `.ts`,
  `.js`, `.mjs`, `.astro`, `.json`, `.jsonc` and `.css` file outside the ignores in
  `biome.jsonc`, lints all of them but the stylesheets, and writes nothing, and a warning
  fails it as an error does; `pnpm format` writes.
  Markdown, YAML and the SVG assets are neither formatted nor linted. `noConsole` is an
  error everywhere except in the `.mjs` scripts and the browser tests. The `.ts` rules
  (`useImportType`, the ban on a `.ts` suffix in a relative import through
  `noRestrictedImports`) apply to `.astro` files as well: to the frontmatter and to
  every `<script>` block; the markup and the `<style>` blocks are formatted, not linted.
  Biome's support for `.astro` files is still experimental, and its formatting of them
  is not always stable in one go: when `biome ci` still finds a difference right after
  `pnpm format`, a second `pnpm format` settles it. `noFloatingPromises` and
  `noMisusedPromises` hold every file Biome lints. Both are still in Biome's
  nursery and read the types Biome infers itself, not those of the TypeScript checker,
  so they see less than a rule that read the TypeScript checker's types would; and Biome
  runs that inference only for a rule switched on at the top of the config, which is why
  they are switched on there, for every file. `noExplicitAny` holds the published library
  code, not the specs, benches and `src/testing/`.
  `noNonNullAssertion` stays off: `arr[i]!` is the idiom under
  `noUncheckedIndexedAccess`, see the comment beside the rule in `biome.jsonc`. The
  rules of Biome's recommended preset that the code breaks on purpose are off, each with
  its reason beside it — `useLiteralKeys`, for one, contradicts
  `noPropertyAccessFromIndexSignature`. `@biomejs/biome` is pinned to an exact version:
  a release that formats differently turns `lint` red, so a bump comes with its
  reformatting in the same commit.
- `typecheck` covers the library including its specs, the lookbook — its `.ts` files and
  its `.astro` pages, via `astro check` — the browser tests of `twopoint5d-testing`, the
  configs of the library's Vitest (`tsconfig.typecheck.json`), of the lookbook's Vitest
  and Astro (`astro check`) and of the test runner (`tsconfig.node.json`), and
  every code block marked `ts check` in the tracked Markdown files. The tests and the
  blocks are checked against the built library. The scripts under `scripts/` are checked
  as JavaScript (`checkJs` under the strict root config, `noImplicitAny` and
  `strictNullChecks` included) by the Nx project `scripts`. The asset generators under
  `apps/lookbook/assets-src/` are checked by the `typecheck` of the lookbook
  (`assets:check`, `tsc -p assets-src/tsconfig.json`) as JavaScript under the strict root
  config, without `noUncheckedIndexedAccess`; the reason stands in
  `apps/lookbook/assets-src/tsconfig.json`.
- `checkPkgTypes` runs Are-The-Types-Wrong against the built `dist/` with the profile
  `esm-only`: the package is ESM only, so `node10` and a `require` from CommonJS lie
  outside, and every other resolution has to succeed.
- `checkNameableTypes` (`scripts/checkNameableTypes.mjs`) walks `dist/lib/index.d.ts` and
  fails on published declarations that reference a type consumers cannot name. It reads
  its compiler options from the root `tsconfig.json`, as the code block check does, and
  follows a reference in every form the declarations carry — a type reference, a `typeof`
  query, an `import("…")` type — judging it by its leftmost name. Its logic lives in
  `scripts/checkNameableTypes/`. `attw` and `publint` resolve such a type structurally and
  stay quiet, which is exactly why this check exists. It stops with exit code 2 when the
  declarations do not compile, because a reference that does not resolve would otherwise
  drop out of the walk unseen, and it fails on an entry of its `ACCEPTED` list that no
  reachable name matches any more.
- `lintPkg` runs publint against `dist/` and then `scripts/checkPeerDependenciesOnly.mjs`,
  which fails as soon as `dist/package.json` declares `dependencies`,
  `optionalDependencies` or `bundleDependencies` (spelled `bundledDependencies` too; a
  list names what it bundles, `true` bundles only what `dependencies` names already), and
  also when a `.js`, `.cjs`, `.mjs`, `.d.ts`, `.d.cts` or `.d.mts` file in `dist/`
  imports a package that is not a peer; apart from its peers the package may import
  relative paths and its own `#` subpath imports only. The library reaches its
  consumers with peer dependencies only, and the non-blocking audit step in CI relies on
  that (see below).
- `test:scripts` runs `node --test` over `scripts/**/*.test.mjs`: the specs of the helpers
  and entry points under `scripts/` and the specs that hold files, configs and Nx inputs of
  the repo to each other. §6 lists them.
- `test:coverage` runs the library's Vitest project `specs` once, with coverage, against
  the thresholds in `packages/twopoint5d/vite.config.ts`. `test:ci` is not part of the
  gate: it runs every spec without coverage. The thresholds sit two points under the level
  measured when they were set, globally and per module: the measured percentage rounded
  down, minus two. A regression turns the gate red, a line that moves does not. Every
  directory under `packages/twopoint5d/src/` has a threshold of its own or stands in
  `coverage.exclude` (`src/testing/`), held by
  `scripts/coverage/libraryCoverageThresholds.test.mjs`.
  `src/sprites/**` is the exception and stands at 100 % for statements, branches,
  functions and lines: complete coverage is a requirement of the sprite module, so a line
  without a test there is a regression, not noise.
  `src/display/Stylesheets.ts` is not counted: it writes into a real `CSSStyleSheet`,
  which the specs, run under Node without a DOM, do not have, and the browser suite
  covers it.
  `test:coverage` runs the specs of the lookbook as well, against the thresholds in
  `apps/lookbook/vitest.config.ts`, which sit two points under the measured percentage,
  rounded down, as well. Its `coverage.include` names the measured modules one by one, and
  `scripts/coverage/lookbookCoverageModules.test.mjs` holds it to every module with a spec
  of its own name beside it.
- `test:allocations` runs the Vitest project `allocations` (§2) without coverage: the
  heap bytes a hot-path call puts on the V8 heap, each against its limit in the spec.

### In CI

`.github/workflows/ci.yml` runs the gate on every push and on every pull request from a
fork, in five jobs side by side — one matrix job per part, `ci:checks` twice: `ci:checks`
on Node 24 and on Node 26, the two lines `engines` allows, then `test:coverage`,
`test:allocations` and, under `xvfb-run`, `test:browser` on 24 alone. `fail-fast` is off,
so a red job does not hide the verdict of the others, and "Re-run failed jobs" repeats
only the part that failed. Every job and every long step carries a `timeout-minutes`; a
hosted job otherwise runs for six hours. A pull request from a branch of this repository
skips its `pull_request` run: the push of that branch has sent the same commit through the
gate already, and the second run would only double the minutes. The workflow has no path
filter: Markdown is an input of `twopoint5d-testing:typecheck` (§2), so a push that
changes nothing but docs runs the gate as well, and the Nx cache answers every target
whose inputs the push leaves alone. Every action is pinned to a full commit SHA with a `#
vX.Y.Z` comment naming the release, so a moved tag cannot swap the code that runs. The
workflow reads `contents` only. Every checkout, in every workflow, sets
`persist-credentials: false`: no job pushes from a checkout — the `tag` job of
`deploy.yml` writes its ref through the REST API (§4) — so no token lies in `.git/config`
for an install script to find. The concurrency group of the workflow is the ref: the
branch, or the merge ref of a pull request. A newer push cancels the running or waiting
run of the same ref, except on `main`, where the group is the commit: every commit there
gets its own run, which nothing cancels, because `deploy.yml` follows each successful one.

The step `Audit dependencies` follows the install in the Node 24 job of `ci:checks` and
runs `pnpm audit --audit-level=high`; the dependencies are the same under both Node lines.
It reports high and critical advisories without failing the run: the published package
declares peer dependencies only (`lintPkg` holds that), so whatever the audit finds sits
in tooling, and Dependabot proposes the update that fixes it (§5). A hit, or an audit that
gets no answer from the registry, puts a warning on the summary page of the run and the
report into the job summary; `pnpm audit` gets 90 seconds, so an audit that runs out of
them puts up the same warning, and it leaves the job green. Dependabot also keeps the
commit SHAs of the actions, and the version comment next to each, current. The build job
of the deploy holds what it installs to the same level and stops on a hit (§4).

The benchmarks run in a workflow of their own, `.github/workflows/bench.yml`: nightly on
`main` and by hand (`workflow_dispatch`) on any branch. It installs the workspace root and
the library only and runs `bench` through pnpm. A nightly run skips a commit whose
`bench-<commit sha>` is still kept; a run by hand always measures. The artifact
`bench-<commit sha>` keeps `packages/twopoint5d/bench-results/results.json` for 90 days,
and a run without a `results.json` fails; the coverage report of the CI workflow is kept
for 3. The timings are not held to a limit: a shared runner's timings vary too much for a
gate. Each run picks, through `gh api` and a `jq` filter in `bench.yml`, the newest kept
`bench-<commit sha>` of the default branch other than its own commit, leaving out the
artifacts of runs from forks; `scripts/ci/compareBenchResults.mjs` then compares the
medians of the two reports and puts the table into the job summary, and below it, one to
a line, the benchmarks that only one of the two reports has. A benchmark that takes more
than 30 % longer raises a warning and leaves the job green, while a report that cannot be
read turns it red. For the earlier archive the job `bench` reads `actions` beside
`contents`. What can be counted — the heap bytes of a hot-path call — the allocation
specs hold in the gate.

The browser suite runs every test file that renders in four browsers, each pinned to one
backend of three's `WebGPURenderer`: `Chromium WebGPU`, `Chromium WebGL2`,
`Firefox WebGL2` and `Webkit WebGL2`
(`packages/twopoint5d-testing/web-test-runner.config.js`; the reporter names a launcher
after the capitalized product and the backend). Left to themselves the browsers would pick
by machine: headless Chromium has `navigator.gpu` but finds no adapter without
`--enable-unsafe-webgpu`, and headless Firefox has no `navigator.gpu` at all (measured
with Playwright 1.65.0, Chromium 158 and Firefox 159, on Linux). So both would end up on
WebGL2, and WebGPU would go untested. An init script of each launcher therefore sets the
backend before the page loads: for WebGL2 it takes `navigator.gpu` away, and three falls back as
it does for a user without WebGPU. Chromium WebGPU runs on SwiftShader, the software
adapter Chromium ships, with its compositor on SwiftShader as well
(`--use-angle=swiftshader`, and on Linux through Vulkan:
`--enable-features=Vulkan --use-vulkan=swiftshader`). A compositor on anything else cannot
take the canvas texture of a SwiftShader device, and Dawn drops the instance with every
device of the page ("A valid external Instance reference no longer exists"). Linux x86_64
needs all three, measured with Playwright 1.65.0: with none of them, or with
`--use-angle=swiftshader` alone, a clear pass on the canvas is submitted, and two
animation frames later the queue of the device rejects with that error; with all three the
device stays. Measured with Playwright 1.63.0, macOS needs the first of them, and Linux on
arm64 in Playwright's `v1.63.0-noble` image all three. WebKit runs under WebGL 2 alone:
Playwright's WebKit offers no `navigator.gpu`.

three falls back to WebGL2 without a word when WebGPU fails its init, and every other
test would then pass on the wrong backend. `test/renderer-backend.test.js` is the one
that fails then: it holds the backend three picked to the pinned one, read through
`expectedBackend()` from `test/helpers/fixtures.js`, and writes
`[renderer-backend] <WebGPU|WebGL2> on <browser>/<version>` into the "Browser logs" of
each launcher. The same file holds that WebKit offers no WebGPU, read through
`testBrowser()`, and a Playwright update that changes that fails there.

A file none of whose tests renders, reads a pixel back or asserts anything about the
renderer or its backend runs once per engine instead: the files in `RENDERER_FREE_FILES`
of `web-test-runner.config.js` form a group of their own on Chromium WebGPU, Firefox and
WebKit, and the default group leaves them out. Under the WebGL2 launcher of Chromium they
would only repeat the run of the WebGPU launcher — the engine is the same, and the backend
is the one thing that differs. The runner starts each launcher once, however many groups
name it, because the groups share the launcher objects. A new test file that does not
render belongs into the list.

The last lines of a run are the block `Skipped tests:` of `skippedTestsReporter()`: per
launcher the number of skipped tests and their names, on CI as well, where the progress
report and its count are off. `EXPECTED_SKIPS` in the config lists, per launcher, the tests
that skip on purpose; a skip that the list does not name, or a listed test that ran or no
longer exists, fails the run, and a new `this.skip()` needs its entry there. The Native
tests of `test/display-fullscreen.test.js` have to run in every launcher: their
`beforeEach` asserts `document.fullscreenEnabled`, so a launcher without the Fullscreen
API fails there instead of passing the native path by unseen. Firefox grants fullscreen only in
the active window of its process, and another page of the same process takes that away with a click
or by opening, so `onePagePerBrowser()` in the config gives each of the two pages a browser of its
own; in the debug mode of a watch run every page of Firefox opens in the visible browser.

The runner puts a logger into every page that writes each unhandled rejection into the
"Browser logs" as "An error was thrown in a Promise outside a test", with its stack,
whether a listener prevented its default or not. A test that leaves a rejection unhandled
on purpose — the control of `whenRejectionsReported()` in `test/helpers/fixtures.js`,
which waits until the browser has reported every rejection that went unhandled before it
was called — hands it to `twopoint5dExpectRejection()`, which a second init script of each
launcher puts into the page. Its listener comes before the logger's and takes the report
off the page, so a green run writes no error text; `test/harness-rejections.test.js` fails
when the logger hears of the control.

Only the job of the browser tests installs Playwright. The browsers are cached under the
key `playwright-<os>-<version>-<browsers>`, the version being what `pnpm exec playwright
--version` reports from the root package and the browsers those the two install steps
fetch: a cache saved before a browser joined them would restore without it, and its
launcher would find no browser. A hit still runs `playwright install-deps`, since the
cache holds the browsers and not the system libraries they link against. That is an
`apt-get update` and `install`, which once fell back from the Azure mirror to
`archive.ubuntu.com` and waited on a silent connection for over twenty minutes: apt has no
overall timeout. The job therefore gives apt a 30-second network timeout and three retries
(`/etc/apt/apt.conf.d/99ci-network-timeouts`), cuts each attempt of `install-deps` off
after three minutes and tries three times. The key follows the root `playwright`, so the
root `playwright` and the one `@web/test-runner-playwright` resolves have to be the same
version.

Nx indexes its local cache in a database named after the machine id, and every runner
comes with a new one, so a restored Nx cache directory would never hit. Nx does take
results from a self-hosted remote cache, so the job starts `scripts/ci/nxCacheServer.mjs`
on `127.0.0.1:47873`, serving `$RUNNER_TEMP/nx-cache` with a random per-run token, and
hands `NX_SELF_HOSTED_REMOTE_CACHE_SERVER` and `NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN`
to every later step. Each job keeps a cache of its own — `actions/cache` restores that
directory under `nx-<os>-<job>-node<line>-<hash of pnpm-lock.yaml>-<commit sha>`, falling
back to the newest entry of the same job and lockfile and then to the newest entry of the
job at all. Five jobs of one commit would otherwise race for one key, and only the first
save would count. The Node line stands in the key because the Nx hash of the build
and of the type checks leaves it out — the Vitest targets alone count it (§2) —: the Node 26
job would otherwise replay the results of the Node 24 job and check nothing. The server
touches every entry it serves. After a green run the job deletes each entry older than the
server start — what this run neither used nor wrote — and saves the directory under the
commit's key, so each saved state holds exactly the results of one green job of one commit
and does not grow from run to run. A red job saves nothing, and its next run restores the
last green state.

The server refuses a hash of more than 128 characters with 400 and an entry of more than
512 MiB (`MAX_ENTRY_BYTES`, judged by the declared `Content-Length` before any body is
read) with 413.

A GET reads the entry from the file it has opened, so a cleanup in the meantime changes
nothing about the answer, and an entry that is missing is a 404. Every failure of the
server except a client that went away is written as
`nx cache server: <method> <path> failed: <reason>` to `$RUNNER_TEMP/nx-cache-server.log`
and answered with 500 as long as the response has not begun. The job shows the log at the
end of every run that is not cancelled, so a cache that never hits names its reason there.

The cache is only as trustworthy as what writes to it: its entries come solely from CI
runs on pushes to this repository; a pull request run restores the cache and saves
nothing. `deploy.yml` does not use it and builds the published package from source.

## 4. Build and publish pipeline

`packages/twopoint5d`'s `build` is `tsc -p tsconfig.build.json` into `dist/lib/`, followed
by `scripts/makePackageJson.mjs` and `scripts/makeAgentPackage.mjs`. The last one writes
the agent package beside `lib/`: `CAPABILITIES.md` from the catalog, `catalog/`, `docs/`
with the guides and their images, and `skills/using-twopoint5d/`. The build writes neither
declaration maps nor source maps, because both would point at `src/`, which the package
does not contain. In the workspace, "Go to definition" from the lookbook or the testing
package into the library lands in `dist/lib/*.d.ts`, and the browser shows its `.js`.

`makePackageJson.mjs` synthesizes the publish-time manifest from the source `package.json`
merged with `package.override.json`. The override file's `null` entries strip
development-only fields (`scripts`, `devDependencies`) from what ships. Specifiers are
resolved to real ranges: `catalog:` and `catalog:<name>` from the default or the named
catalog in `pnpm-workspace.yaml`; `workspace:` from the `package.json` of the package it
names (`workspace:^` and `workspace:~` keep their operator, `workspace:*` becomes a caret
range, a spelled-out range ships as it is written, only without the whitespace around it
and not in the form semver normalizes it to — but only if it is a version range; anything
else, a range of nothing but whitespace included, leaves the specifier standing). A
`package.json` there that cannot be read, or whose version semver cannot read, leaves the
specifier standing as well. If a `catalog:`, `workspace:`, `link:`, `file:` or `portal:`
specifier is left in the manifest afterwards, or a bare `*` that neither a package under
`packages/` nor the root `package.json` resolved, the build fails — npm installs none of
these protocols, the last three point at a path on the machine that builds the package,
which the consumer does not have, and a `*` would let in any version. A value that is no
string, a `null` or a number, stays standing with a warning, and the build fails on it the
same way, with a message that names the section, the name and the value. The script writes
`dist/package.json` only into an existing `dist/` and stops without the compiled library,
with the hint to compile first; an input file it cannot read stops it with the path and
the reason. Since `dist/` is what gets published, `main`, `module`, `types`, `typings`,
`browser` and every target in `exports`, `imports`, `bin` and `typesVersions` lose a
leading `dist/` or `./dist/`; a `dist/` further inside a path is part of the name and
stays. In those four maps only the values are rewritten — subpaths, `#` names, command
names and the version ranges and patterns of `typesVersions` are no file paths; a
`browser` map is rewritten in its keys and its string values alike, and a `false` stays.
The rewrite runs after `package.override.json` is merged in, so a path the override brings
loses its `dist/` as well.

The logic of `makePackageJson.mjs`, `makeAgentPackage.mjs` and `publishNpmPkg.mjs` lives in
`scripts/makePackageJson/`, `scripts/agentPackage/` and `scripts/publishNpmPkg/`, next to
its `node --test` specs; the scripts themselves only wire it up. Which of skip, publish and
fail an answer of `npm show` means is `decidePublish()` in
`scripts/publishNpmPkg/publishDecision.mjs`, whose spec goes through every answer; the
arguments of `npm publish`, the dist-tag included, are `publishArguments()` in the same
file, and its spec covers them; no spec starts the publish script itself. The refusal of
those specifiers, `findUnpublishableSpecifiers`, lies in `scripts/publishNpmPkg/`, because
the publish script holds it itself and imports nothing but Node's built-ins;
`makePackageJson.mjs` imports it from there.

The publishable artifact is therefore `dist/`, not the source package directory.
`publishNpmPkg` runs `checkPkgTypes`, `lintPkg` and `checkNameableTypes` first and then
publishes `dist/`. It skips a version npm already lists and takes npm's `E404` for a first
publish. Before it asks npm anything, and so also for a version it then skips, it copies
`LICENSE` from the workspace root, and `CHANGELOG.md` and the README from the directory it
is started in, into the package directory; the README is `README-pkg.md`, or `README.md`
if there is none, and ships as `README.md`. A workspace `.npmrc` goes along if there is
one, so that `npm show` and `npm publish` read the same one. A `-dev` version is skipped
before any of this. A prerelease — a version with a `-` after its patch number, such as
`1.0.0-beta.1` — is published under the dist-tag `next`, so
`npm install @spearwolf/twopoint5d` without a version keeps installing the latest stable
release; every other version goes out under npm's `latest`. `npm show` asks the registry
from `publishConfig.registry` of the manifest, handed over as `npm_config_registry`,
because that is the registry `npm publish` uploads to — it takes `publishConfig` over
every config file and environment variable, and `npm show` reads none of it.
`checkManifest` refuses a `publishConfig.registry` that is no http or https URL, and a
manifest that still carries a specifier the build refuses — so a source package, or a
`dist/` whose manifest still carries such a specifier, does not get as far as npm.
`npm show` gets 60 s; a registry that does not answer in time ends the script with a line
that says so, exit code 1, and a killed npm is never taken for a first publish.
`npm publish` gets no time limit: one killed in the middle of the upload leaves an
uncertain state, and the job as a whole is bounded by `timeout-minutes` in `deploy.yml`.
`publishNpmPkg.mjs <package-dir> [--dry-run]` stops with a usage line and exit code 1 on a
missing directory, on a second one and on any other option — a misspelled `--dry-run`
included — before it asks npm. npm is asked with `npm show .` in the package directory, so
the name comes from the manifest that `npm publish` reads there and no value from it
stands on a command line. npm runs without a shell; on Windows, where `npm` is an
`npm.cmd` that Node starts only through `cmd.exe`, it runs as a single string of literals,
and an argument with any character besides letters, digits and `_ @ . / -` is refused on
every platform. Every failure — a manifest that is unreadable, has no `name` or `version`
or carries a specifier the build refuses, one of those three files or a file of the agent
package that is missing, an npm that is missing or fails — ends with one line and exit code
1, and what `npm publish` itself prints goes straight to the console. `publishNpmPkg.mjs`
exits 0 when `npm publish` succeeds, a `--dry-run` included, and when it publishes nothing:
for a `-dev` version and for one the registry lists already. Never publish from
`packages/twopoint5d/` and never run these scripts without being asked to.

`.github/workflows/deploy.yml` runs after every successful CI run on `main`, in four
jobs. Each works on `github.event.workflow_run.head_sha`, the commit that CI run tested:
`main` may have moved on while CI ran, and a newer commit gets a CI run and a deploy of
its own. They run only for a CI run triggered by a push to this repository, the one kind
of run that may name the commit to publish. The runs share the concurrency group
`deploy` with `queue: max`: one deploy runs at a time and the others wait their turn, up
to 100 of them, where the default would keep one waiting run and let a newer one cancel
it — a version bump whose deploy waits behind another would never be published.

- `version` asks npm whether the manifest version is published already, or whether it
  ends in `-dev`; only if neither holds do the other three run.
- `build` holds no right but reading the repository, and it is the job in which the
  dependencies and their install scripts run. It installs the workspace root and the
  library alone, `pnpm install --frozen-lockfile --filter twopoint5d-workspace --filter
  @spearwolf/twopoint5d`, so the lookbook, the browser tests and their dependencies stay
  out; it audits what it installed and stops on a high or critical advisory reached from
  the workspace root or the library (`scripts/ci/auditInstalledDependencies.mjs`), and on
  an audit without an answer within 90 seconds, whose output then stands in the log; it
  builds the library, runs `checkPkgTypes`, `lintPkg` and `checkNameableTypes` and hands
  `dist/` on as the artifact `package`.
- `publish` is the only job with `id-token: write`. It installs nothing: it checks out
  the commit, takes `dist/` from the artifact and runs `node
  ../../scripts/publishNpmPkg.mjs dist` in `packages/twopoint5d`, so with the publish
  rights only that script, its helpers and npm run. That is why `publishNpmPkg.mjs` and
  `scripts/publishNpmPkg/` import nothing but Node's built-ins and each other, which
  `scripts/publishNpmPkg/builtinImportsOnly.test.mjs` holds. The step sets
  `npm_config_ignore_scripts`: `dist/package.json` comes from the `build` job, so npm
  runs none of its lifecycle scripts with the publish rights. The job authenticates
  through npm Trusted Publishing (OIDC), so there is no npm token. Releases carry SLSA
  provenance and name `GitHub Actions <npm-oidc-no-reply@github.com>` as their
  publisher, the first being 0.21.2.
- `tag` follows a successful publish and creates the tag `v<version>` on the published
  commit through the REST API, with `contents: write` as its only right, without a
  checkout and without an install. A version gets its tag once: a tag that exists
  already stays, with a warning if it points at another commit. A tag that the
  `GITHUB_TOKEN` of the workflow creates starts no CI run. Versions up to 0.21.2 carry
  no tag.

`.github/workflows/pages.yml` puts the site on GitHub Pages, after every successful CI run on
`main`, whether or not `deploy.yml` publishes a version; `workflow_dispatch` on `main` builds
its tip by hand. The same condition as in `deploy.yml` lets only a push to this repository
name the commit. The site shows the newest commit on `main` whose CI run is green, which need
not be `head_sha`: CI runs do not end in the order of their commits, and a slow or repeated
run of an older commit would otherwise put the site back. Such a run builds the newer commit
rather than skipping itself, because the group may have replaced the waiting run of that
commit by this one. Where the CI run of the tip is red, the site shows the newest green commit
before it. The runs share the concurrency group `pages` with the default
queue: a running deployment is never cut off, and of the waiting runs the newest replaces the
others, since the site has one state and no version to miss.

- `commit` holds `actions: read` alone, checks nothing out and installs nothing. After a CI
  run it asks the API for a green run of a later push to `main` (a higher `run_number`) and
  answers with its commit, else with `head_sha`; by hand it answers with the tip.
- `build` holds no right but reading the repository. It checks out that commit, installs the
  whole workspace and runs
  `pnpm nx run lookbook:build` from source, without the Nx cache of the CI workflow; that
  build fails on a URL of `apps/lookbook/published-urls.txt` that leads nowhere. It hands
  `apps/lookbook/dist` on as the Pages artifact.
- `deploy` holds `pages: write` and `id-token: write` and nothing else, in the environment
  `github-pages`. It checks nothing out and installs nothing.

The site is built for the root of `https://twopoint5d.dev`, `base: '/'`: under
`spearwolf.github.io/twopoint5d/` its assets and links lead nowhere. The domain is a setting of
the repository; a deployment through a workflow reads no `CNAME` file.
`apps/lookbook/src/pages/404.astro` is what Pages answers for a URL the site does not have.

Changes to what builds, checks or publishes the package are changes to the publish
pipeline: `scripts/makePackageJson*`, `scripts/makeAgentPackage.mjs` with
`scripts/agentPackage/`, `scripts/checkNameableTypes*`,
`scripts/checkPeerDependenciesOnly*`, `scripts/publishNpmPkg*` and what these import from
`scripts/catalog/` and `scripts/shared/`. Treat them accordingly. Nothing else under
`scripts/` publishes anything: `scripts/ci/` holds the cache server of the CI workflow, the
lock of the local gate and the setup of the Git hooks (§3), the audit filter of the
deploy's `build` job and the comparison of the benchmark reports; the rest is the check of
the docs' code blocks, the specs that hold the repo to itself with their checkers, the
briefing eval and the image generators of the lookbook.

## 5. Shared dependency versions

`three`, `@types/three`, `@spearwolf/eventize` and `@spearwolf/signalize` are pinned in
the `catalog:` block of `pnpm-workspace.yaml`, and so is every tool that more than one
manifest names: `typescript` (7), `rimraf`, `@types/node`, `playwright`, `vitest`,
`@vitest/coverage-v8` and `yaml`. Individual `package.json` files reference them as
`"catalog:"`, so a version bump happens in exactly one place and stays consistent across
library, test harness and lookbook. In the library the first four are `peerDependencies`;
`@types/three` is an optional peer (`peerDependenciesMeta`), because only a TypeScript
consumer needs it.

Each package declares what it uses. A workspace package lists every tool its scripts call
and every package its code, specs, tests and configs import — type packages included — in
the `devDependencies` or `dependencies` of its own `package.json`; the root lists only
what the root scripts, `scripts/` and the workflows call at the root. The root does not
carry the tools of the packages: pnpm resolves an undeclared package from the root's
`node_modules` as long as the root has it, so a missing entry would show only in a
filtered install like the one of the deploy, and a package that no longer needs a tool
would never lose it. A tool that two manifests name goes into the catalog, or their ranges
drift apart.

`.github/dependabot.yml` has Dependabot look at `npm` and `github-actions` once a week.
The minor and patch updates of the toolchain arrive as one pull request, the group
`toolchain`. The four peer entries of the catalog stay out of it (the tool entries belong
to the group): a jump of `three` moves the peer range of the library and is a release of
its own, because the catalog range lands verbatim in the published manifest. So each of
them, and every major update from npm but those of `@types/node`, which it ignores (see
below), comes as a pull request by itself, to be reviewed on its own. `playwright`
stays out of the group as well: each of its updates brings the Chromium, Firefox and
WebKit the browser suite runs on, so it comes as a pull request of its own.
The actions of the workflows arrive as the group `actions`, majors included, and their
version updates wait three days (`cooldown`); the three the publish job runs, named below,
stay out of the group and come one by one.
`.github/workflows/dependabot-auto-merge.yml` turns on auto-merge for every minor and
patch update, security updates included, and GitHub squashes it in once the five jobs of
the CI gate — the required checks of `main` — are green. Majors, the four peers and the
three actions the publish job runs with its OIDC token (`actions/checkout`,
`actions/setup-node`, `actions/download-artifact`) wait for review. The workflow cannot
tell the severity of an advisory — that takes a token with access to the Dependabot alerts
— so a security fix that needs a major waits as well. Overrides live in
`pnpm-workspace.yaml`. Each one carries a comment that names the advisory it answers and
says when the entry can go. Its value is a range from the fixed version on, no exact pin,
so that an update of the lockfile takes the next fix. An advisory that no update and no
override can answer — no release fixes it, or the package that depends on it cannot take
the release that does — goes into `auditConfig.ignoreGhsas` in the same file, with a
comment that says why it cannot reach the workspace and when the entry can go;
`pnpm audit` leaves it out, and so do the audit step of CI (§3) and the audit filter of
the deploy (§4); both act on a `high` or `critical` advisory alone, so an entry of lower
severity quiets a plain `pnpm audit` and changes nothing there. A `pnpm patch` answers
none of them: `pnpm audit` judges a package by its version, and a patched release keeps
it.

The catalog ranges of `three` and `@types/three` land verbatim as peer ranges in the
published manifest. They stay a tilde on exactly one minor: a 0.x minor of `three` breaks,
and the gate runs against that one minor alone — a range across two minors would vouch for
one no gate has ever run against. The library also reaches past the typed API of `three`
in places — the animation loop of a renderer (`renderer._animation`,
`packages/twopoint5d/src/display/AnimationLoopHold.ts`) and the context-loss listener of
the WebGL backend (`backend._onContextLost`,
`packages/twopoint5d/src/display/canvasHandover.ts`) —, which a minor may move without
notice. So every bump of `three` is a release, and a consumer on the newer minor meets a
peer conflict until that release is published. A bump takes these steps:

1. raise both entries together in the `catalog:` block of `pnpm-workspace.yaml`;
2. `pnpm install`;
3. check `packages/twopoint5d/src/testing/threeInternals.ts` and every place that names a
   version of `three`
   (`git grep -nE "three 0\.[0-9]+|r1[0-9]{2}|@types/three@" -- packages`) against the
   sources of the new release, and raise the minor that
   `packages/twopoint5d/README-pkg.md` names, in its text and in the install command, which stands in
   `README.md`, the skill's `SKILL.md` and `apps/lookbook/src/site/agentCommands.ts` as well
   (`agentCommands.spec.ts` holds the four together);
4. `pnpm run ci`;
5. an entry under `### Changed` and a section "The `three` peer dependency range" in the
   `### Migration Guide` of `packages/twopoint5d/CHANGELOG.md`.

A new `version` in `packages/twopoint5d/package.json` on `main` triggers the release:
`deploy.yml` publishes after the CI run once npm does not know the version and it does not
end in `-dev` (§4).

pnpm resolves no version younger than a day (`minimumReleaseAge: 1440` in
`pnpm-workspace.yaml`): a compromised release is usually found and pulled within hours,
and the day keeps it out of every fresh resolution. The packages under `@spearwolf/` are
exempt (`minimumReleaseAgeExclude`), so a release of eventize or signalize can be taken
the day it is published. Dependabot waits the same day (`cooldown`), or the install of an
update to a younger version would fail. `pnpm outdated -r` lists what is behind in every
project of the workspace, the catalog entries included; an update comes through Dependabot
or by hand, a catalog entry in `pnpm-workspace.yaml`.

The repo runs two TypeScripts. The catalog's `typescript` is 7.x, the native compiler —
the root, the library and the browser tests reference it: its `tsc` builds the library and
runs every type check but the lookbook's. Its compiler API — `typescript/sync`,
`typescript/async`, `typescript/ast` — is another one than the classic API of 6.x, and
`typescript` itself exports no more than its version. The scripts and specs that drive the
classic API (`createProgram()`, `createSourceFile()`) import it from
`@typescript/typescript6`, the package Microsoft publishes for exactly that;
`git grep -l typescript6 -- 'scripts/*.mjs'` lists them. The code block check therefore
compiles the marked blocks with 6.x, against declarations 7.x emitted. The lookbook keeps
a TypeScript 6.x of its own: `@astrojs/check` declares `typescript ^5.0.0 || ^6.0.0` as
its peer and drives the classic compiler API, which TypeScript 7 does not ship, and
`astro check` type-checks the `.ts` files and `.astro` pages of the lookbook through it.
The lookbook's `package.json` therefore names `typescript` as an alias,
`npm:@typescript/typescript6`, which satisfies that peer; its `assets:check` runs `tsc6`,
the binary of that package. Under its own package name the 6.x line stays out of every
update of `typescript`, so Dependabot and `pnpm up` move the catalog's `typescript` across
majors without touching the lookbook. The alias goes once `@astrojs/check` runs on
TypeScript 7.

`nx` names `typescript ^5.9.0 || ^6.0.0` as an optional peer, but drives the API of 7.1
where it finds one. `peerDependencyRules.allowedVersions` in `pnpm-workspace.yaml` lets
it take `^7.1.0`, so `pnpm install` stays quiet about this one and reports every other
peer conflict. An entry there carries a comment that says why it holds and when it can
go, as an override does.

Node and pnpm versions come from `engines` in the root `package.json`: Node
`^24.16.0 || >=26.3.0` — the 25.x line is out — and pnpm `>=10.22.0`. The exact pnpm
is `packageManager` in the root `package.json`; `pnpm/action-setup`
reads it from there in every workflow that installs and names no version of its own.
`.nvmrc`, `mise.toml` and the `node-version` of the CI workflows name a plain `24`, and the
job `ci:checks` of `ci.yml` runs on a plain `26` as well (§3), so that the second branch of
the range is covered by a run too. Such a plain major answers which version to install, not
which ones are allowed, and none of them understands an alternative like `||`; a `24` picks
the newest 24.x the tool can get and lands inside the range, while a narrower `24.16` would
pin the minor line and cut the repo off from later 24.x releases. `@types/node` stays on
the 24 line, the lowest `engines` allows and the one every workflow runs on: the types of a
later line would let a script or a spec call an API Node 24 lacks, and only a run on 24
would notice. `.github/dependabot.yml` therefore ignores its major updates; they move with
the `node-version` of the workflows. The catalog holds it for the root (the scripts), the
library (its specs), the browser tests (their runner configs) and the lookbook, where it
keeps the peers of astro, vite and sharp from resolving `@types/node` to the newest line.
All four move together when the Node line changes.

## 6. Test surfaces

Two runners, deliberately in separate packages:

- Vitest in `packages/twopoint5d` (tag `ci`) — unit and logic tests as `*.spec.ts` next
  to the source. No browser dependencies in the library package.
- Vitest in `apps/lookbook` (tag `ci`) — the logic of the demos, the landing page, the
  site modules and the components as `*.spec.ts` next to its module, under Node without a
  DOM. The demo pages themselves are left to the preview generator.
- `@web/test-runner` with Playwright Chromium, Firefox and WebKit in
  `packages/twopoint5d-testing` (tag `browser`) — `*.test.js` under `test/`, for anything
  that needs a real GPU context, every file that renders under WebGPU in Chromium and
  under WebGL 2 in Chromium, Firefox and WebKit (the renderer-free files run once per
  engine, §3). `pnpm install` downloads no browsers; they come from
  `pnpm exec playwright install chromium firefox webkit`. The `*.test.js` files are
  type-checked with `checkJs` (`pnpm typecheck`); a fixture that needs a type gets it from
  JSDoc — vertex object interfaces, descriptions. `tsconfig.json` checks every file under
  `test/` under the strictness of the root config, `noImplicitAny` and `strictNullChecks`
  included, as it checks the library. In a test, a fixture variable that a `beforeEach`
  assigns carries its type at the declaration, without `undefined`: the checker does not
  follow the order of the hooks, and the type in one place holds for every test that reads
  the variable. The `afterEach` disposes what has a `dispose()` and sets no variable back:
  each stands until the next `beforeEach` replaces it — a second `dispose()` releases
  nothing. A value that may be missing — the renderer of a display before `start()` has
  settled, an entry of a map, an element of a query — is narrowed through chai's
  `assert.exists()`, which fails the test with a message where a cast would let it run on;
  a new sprite or vertex object comes from `spawnSprite()` or `spawnVO()` of the fixtures,
  which fail where the pool is full; an index into pixels or texels goes through
  `valueAt()` of the fixtures, which throws where the index reaches past the end. The
  package is `"private": true`: it is a test harness, never a release, so npm refuses to
  publish it and `pnpm publish -r` passes it by.

A browser test takes its display down with `dispose()` alone: `Display#dispose()`
stops the loop right away and releases the renderer only once the GPU has run the work
submitted to it and, under WebGPU, the page has drawn two more animation frames — each
wait two seconds at most, the first one with a warning on the console when it runs out.
Firefox 155 under WebGPU needs the frames to keep drawing for the tests that follow.

The helpers of the publish pipeline, the CI cache server, the lock of the local gate, the
audit filter of the deploy, the peer-dependency check, the code block check, the
Nameable-Types check, the feature catalog and the agent package, the scanner of the
briefing eval and the preview generator of the lookbook run under `node --test`
(`pnpm test:scripts`), and more specs share that run. The Nx project `scripts` has no
`test` target, so `pnpm test` leaves all of them out. The specs that share the run are:

- `scripts/lookbook/rainbowLineScript.test.mjs` holds `apps/lookbook/public/js/` to the
  script `@spearwolf/astro-rainbow-line` loads at runtime. Nothing in the repo
  references that file, so only a spec keeps it from being cleaned up.
- `scripts/lookbook/demoMetadata.test.mjs` holds the demo metadata of the lookbook to
  its pages and to the library: every demo page has a JSON file whose `url` is the route
  of the page, and every tag that starts with a capital letter names an export of
  `packages/twopoint5d/src/index.ts`, read through the TypeScript compiler from the
  sources, so the spec needs no build.
- `scripts/lookbook/demoPreviews.test.mjs` holds
  `apps/lookbook/public/images/demo-preview/` (`previewDir` in
  `scripts/lookbook/lookbookDemos.mjs`) to the demos: an `<id>.webp` for each demo,
  nothing else, each in the size of the card, and no metadata file that names an image —
  the card derives it from the id.
- `scripts/lookbook/navViewTransitions.test.mjs` holds the `view-transition-name`s of
  each of the two pages of the lookbook to the pairs of the design, and the stylesheets
  to the names the pages declare; neither the build nor `astro check` sees any of it.
- `scripts/checkDocSnippets/typecheckInputs.test.mjs` runs git and Nx itself: it holds
  the Markdown inputs of `twopoint5d-testing:typecheck` to the files git tracks.
- `scripts/nxInputs/libraryVitestInputs.test.mjs` runs git and Nx as well: it holds the
  inputs of the library's `test`, `coverage` and `allocations` to every file git tracks
  under `packages/twopoint5d/src/`, fixtures included (§2).
- `scripts/publishNpmPkg/builtinImportsOnly.test.mjs` holds `publishNpmPkg.mjs` and its
  helpers to imports of Node's built-ins and of each other, because the publish job of
  the deploy installs nothing (§4).
- `scripts/ci/installGitHooks/installGitHooks.test.mjs` holds, beside the script that
  sets `core.hooksPath`, `.githooks/` to the `pre-commit` hook and the four hooks of Git
  LFS, all executable.
- `scripts/coverage/libraryCoverageThresholds.test.mjs` imports
  `packages/twopoint5d/vite.config.ts`, whose types Node strips, and holds the coverage
  thresholds to the directories under `src/`.
- `scripts/sideEffects/librarySideEffects.test.mjs` reads the modules
  `packages/twopoint5d/tsconfig.build.json` compiles with the TypeScript parser and holds
  `sideEffects` of `packages/twopoint5d/package.json` to those that run a statement at their
  top level, outside any declaration: each of them named, no entry beside them. An import of
  a module alone (`import './x.js'`) is such a statement, since it runs that module. An entry
  names a module where it matches the compiled file under `dist/lib/`, as the workspace
  resolves it, and under `lib/`, as an installed copy does — the package is published from
  within `dist/`, and `sideEffects` is not rewritten (§4). An entry that matches a module
  without such a statement under either path fails, a glob wide enough to take in its
  neighbours among them.
- `scripts/catalog/catalog.test.mjs` holds the feature catalog under
  `packages/twopoint5d/catalog/` to the library's exports, the lookbook demos, the guides
  and the changelog; the catalog is data that no compiler reads.
- `scripts/catalog/handRolledGuides.test.mjs` holds the `handRolled` patterns of the
  catalog off the code the guides and the skill recommend: a pattern that hit it would count the use of
  the library as code written by hand.
- `scripts/agentPackage/skill.test.mjs` holds the skill `using-twopoint5d` to the form of
  a folder that is installed on its own: its frontmatter and length, links that stay in
  the folder or are `https` URLs, and atlas and docs links that name an entry of the
  catalog or a heading of a guide.
- `scripts/docs/guideLinks.test.mjs` and `scripts/docs/guideTables.test.mjs` test their
  checkers and hold the guides under `packages/twopoint5d/docs/` to their links and to the
  cells of their tables; neither Biome nor a build reads Markdown for that.
- `scripts/docs/wholePage.test.mjs` holds the whole page of an open world in
  `packages/twopoint5d/docs/open-world.md` to its copy in the recipes of the skill
  `using-twopoint5d`: the skill is installed as a folder of its own, so the page stands
  in both.
- `scripts/lookbook/siteBase.test.mjs` holds the pages and URLs of the lookbook to a site
  served from the root, and the origin of the site's config to the one the package links;
  a path written by hand builds fine and breaks only where it is followed.
- `scripts/lookbook/assetCredits.test.mjs` holds the credits of the site
  (`apps/lookbook/src/data/credits.json`) to the files the site ships, each covered by
  exactly one entry, to the art each demo loads and to the licenses in the manifests of
  the packages the app depends on.
- `scripts/lookbook/landingStills.test.mjs` holds the stills of the landing page to the
  `<img>` elements that show them, each at `STILL_SCALE` times the CSS size of its
  `<img>`, and tests the helpers of their generator.
- `scripts/nxInputs/agentPackageInputs.test.mjs` runs git and Nx: it holds the inputs of
  `twopoint5d:build` to every file the agent package is made of, so that the Nx cache
  replays no outdated package.
- `scripts/nxInputs/builtLibraryInputs.test.mjs` runs Nx: it holds the inputs of the tests
  and type checks that run against the built library to its code and its manifests, without
  the rest of its `dist/`, and those of `lookbook:build` to the whole of it (§2). It is the
  one spec of this run that needs the library built, and it says so when `dist/` is missing.
- `scripts/nxInputs/lookbookSiteInputs.test.mjs` runs git and Nx as well: it holds the
  inputs of `lookbook:build` and `lookbook:typecheck` to the tracked guides and catalog
  files, the changelog and every source file the site imports from outside the app, those
  of `build` to the README the URL contract reads as well, and those of `test` and
  `coverage` to the files the modules under `src/site/` import from outside the app and to
  the tracked `.json` and `.fnt` files under `public/assets/`. It also keeps the site from
  importing a text of the library from its `dist/`, which is as old as its last build; only
  the manifest may be imported from there.
- `scripts/nxInputs/typecheckPrograms.test.mjs` compiles the programs of the four
  `typecheck` targets and holds the inputs of each target to their tracked files and
  tsconfig files.
- `scripts/nxInputs/browserTestAssets.test.mjs` reads the URLs the browser tests name and
  holds them to tracked files that are inputs of `twopoint5d-testing:test` and `:quick`.
- `scripts/coverage/lookbookCoverageModules.test.mjs` imports
  `apps/lookbook/vitest.config.ts` and holds `coverage.include` to the modules with a spec
  of their own name beside them, and every entry of it to a tracked file.
- `scripts/browserTests/firefoxDebugPages.test.mjs` imports
  `web-test-runner.config.js` and holds every debug page of Firefox to the visible browser.

Some specs of `pnpm test:scripts` start a script itself, as a child process:
`makePackageJson.mjs` in a throwaway project directory, `checkPeerDependenciesOnly.mjs`
against a throwaway manifest, `checkNameableTypes.mjs` against throwaway declaration
files, `scripts/ci/nxCacheServer.mjs` with a command line it refuses, a `--dir` it cannot
create and a port it cannot listen on, `scripts/ci/runExclusive.mjs` around Node
one-liners and a throwaway lock, `scripts/ci/auditInstalledDependencies.mjs` against
throwaway reports, `scripts/ci/installGitHooks.mjs` in throwaway repositories,
`scripts/ci/compareBenchResults.mjs` against throwaway reports and
`scripts/briefingEval/countHandRolled.mjs` over a throwaway directory of a consumer,
because their exit codes, their messages and the manifest the first one does not write are
wiring that no helper test sees. No spec runs `publishNpmPkg.mjs`, which queries the
registry as soon as its arguments fit; `decidePublish()` carries its decision and
`publishArguments()` its arguments, and their spec covers both. No spec runs
`checkDocSnippets.mjs`, which reads git and the file system.

`pnpm test:affected` uses the Nx graph and `defaultBase: main`.

## 7. Lookbook

Astro app, and the de-facto live documentation. It is the site: `astro.config.mjs`
sets `base` to `/`, so `public/` is served from the root, and the lookbook lives below
`/lookbook/` (`src/pages/lookbook/`); the root is the landing page. Beside
it live the docs (`/docs/`, the guides of the library) and the atlas (`/atlas/`, the
feature catalog), both read at build time from `packages/twopoint5d/`; the inputs of
the app's `build` and `typecheck` name those files. It builds against the compiled
library, so a library change needs a rebuild (`dependsOn: ["^build"]` on `dev`/`start`
handles that for the Nx targets).
