# `twopoint5d check` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a `bin` in `@spearwolf/twopoint5d`, `npx twopoint5d check [paths…]`, that names for each hand-rolled piece of an agent's code the catalog entry that covers it.

**Architecture:** The patterns live in the catalog entries' frontmatter (`handRolled`), held by the catalog check. The build collects them into `dist/bin/hand-rolled.json` and copies two dependency-free modules beside it: a pure scanner and a thin CLI. The skill tells the agent to run the command once the code stands.

**Tech Stack:** Node built-ins only in the shipped files; `node --test` specs under `scripts/`; JSDoc types checked by `pnpm typecheck` (`checkJs`).

**Spec:** `packages/twopoint5d/docs/proposals/agent-check.md` — status *design sketch*, not yet `specified`. This plan stands on it as it is, with the decisions below.

## Decisions this plan takes (proposal §10 and two refinements)

- Name: the bin is `twopoint5d`, the check its subcommand `check` (§10.1, decided by the user on 2026-12-08). `twopoint5d` with no command or with `--help` lists the commands; an unknown command is refused with `twopoint5d: unknown command <name>`, exit 2.
- Patterns in the entries' frontmatter (§10.2), each with a `hit` and a `miss` sample beside it (§7 offered both places; one place is enough).
- No `--strict` (§10.3): exit `0` with or without hits; exit `2` only for a usage error (unknown flag, a path that does not exist, nothing to check).
- The `bin` field comes from `packages/twopoint5d/package.override.json`, the manifest's existing override, not from new code in `makePackageJson.mjs` (§6); `removeDistPathPrefix()` already handles `bin`.

## Global Constraints

- Shipped files (`dist/bin/*.mjs`) import nothing but `node:` modules and each other.
- Ignore marker, verbatim: `twopoint5d check: ignore`, on the hit's line or the line above it.
- Scanned extensions: `.ts`, `.tsx`, `.js`, `.mjs`, `.html`; skipped directories: `node_modules`, `dist`, and any whose name starts with `.`.
- Default input: `src/` and `index.html` of the working directory, whichever exist.
- Hit line, verbatim shape: `src/main.ts:42  a fullscreen toggle of your own → Fullscreen (node_modules/@spearwolf/twopoint5d/catalog/display/fullscreen.md)`.
- Error and warning messages start with `twopoint5d check: ` (AGENTS.md, "Error and warning messages").
- `pnpm run ci` before every commit; Conventional Commits; the docs change in the same commit as the feature.

## Review Focus

- **pnpm's symlinked store.** `import.meta.url` of the bin resolves to `node_modules/.pnpm/…`; the entry path printed must be the short `node_modules/@spearwolf/twopoint5d/catalog/…` where that path exists relative to the working directory, else the resolved one → Task 4, test `prints the entry path under node_modules when it exists`.
- **CRLF sources.** A file with `\r\n` line ends reports the same line numbers as with `\n`, and `$` in a pattern still matches → Task 3, test `counts lines of a CRLF file`.
- **A wrong path or an empty project.** `npx twopoint5d check src/mian.ts` or a run where neither `src/` nor `index.html` exists ends with one `twopoint5d check: …` line and exit 2, no stack trace → Task 4, tests `refuses a path that does not exist`, `refuses to run on nothing`.
- **Ignore marker in any comment form.** `// …`, `/* … */` and `<!-- … -->` all silence, because the marker is matched as a substring of the line → Task 3, test `takes the marker in an HTML comment`.
- **A pattern that would never fire, or always.** A regex that does not compile, or whose `miss` sample hits, fails `pnpm test:scripts`, not a user's run → Task 1.

---

### Task 1: The `handRolled` field in the catalog check

**Files:**
- Modify: `scripts/catalog/checkCatalog.mjs` (`KNOWN_FIELDS`, `shapeOffences()`, the per-entry loop in `checkCatalog()`)
- Modify: `packages/twopoint5d/catalog/README.md` (example entry and field table)
- Test: `scripts/catalog/checkCatalog.test.mjs`

**Interfaces:**
- Produces: frontmatter field `handRolled?: {pattern: string, says: string, hit: string, miss: string}[]`; `pattern` is a JavaScript `RegExp` source without flags, over one line.

- [ ] **Step 1: Write the failing tests** in the file's existing fixture style:
  - `handRolled must be a list of {pattern, says, hit, miss}` for a missing or non-string field.
  - `handRolled pattern <source> does not compile: …` for `"("`.
  - `handRolled pattern <source> has no says` for `says: "  "`.
  - `handRolled pattern <source> does not hit its sample` when `hit` does not match.
  - `handRolled pattern <source> hits its miss sample` when `miss` matches.
  - A valid list produces no offence.
- [ ] **Step 2: Run** `node --test scripts/catalog/checkCatalog.test.mjs` — the new tests fail.
- [ ] **Step 3: Implement.** `handRolled` joins `KNOWN_FIELDS`; the shape check goes in `shapeOffences()`; compiling (`new RegExp(pattern)` in a `try`) and the sample checks go in the per-entry loop.
- [ ] **Step 4: Document the field.** Add a row to the table in `catalog/README.md` (`handRolled` | what an agent writes instead of using the feature: `pattern`, a regular expression over one line of source; `says`, the hint; `hit` and `miss`, a line it must match and one it must not — read by `twopoint5d check`). Add one item to the example entry.
- [ ] **Step 5: Run** `pnpm test:scripts` — PASS.
- [ ] **Step 6: Commit** `feat(catalog): a handRolled field with the patterns of what an agent writes by hand`

### Task 2: The first patterns

**Files:**
- Modify: the nine entries below, under `packages/twopoint5d/catalog/`

**Interfaces:**
- Consumes: the `handRolled` field from Task 1.

The patterns come from the proposal's table (§3). The implementer writes a `hit` and a `miss` for each, taken from the eval records under `docs/briefing-eval/records/`.

| entry | pattern | says |
| --- | --- | --- |
| `display/fullscreen.md` | `\b(requestFullscreen\|exitFullscreen)\s*\(` | `a fullscreen toggle of your own` |
| `display/fullscreen.md` | `fullscreenchange` | `the fullscreen state kept in step by hand` |
| `display/display.md` | `\brequestAnimationFrame\s*\(` | `a frame loop of your own` |
| `display/display.md` | `\bnew\s+ResizeObserver\b` | `the canvas sized by hand` |
| `display/display.md` | `\bdevicePixelRatio\b` | `the pixel ratio handled by hand` |
| `display/fixed-timestep-loop.md` | `\bwhile\s*\(\s*\w*acc\w*\s*>=` | `a fixed-timestep accumulator of your own` |
| `textures/texture-classes.md` | `\bRepeatWrapping\b\|\.(colorSpace\|magFilter\|minFilter)\s*=[^=]` | `texture options set by hand` |
| `textures/texture-factory.md` | `\bnew\s+(TextureLoader\|CanvasTexture)\b` | `textures loaded by hand` |
| `sprite-features/atlas-frame.md` | `\.setXY\s*\(\|getAttribute\(\s*['"]uv['"]` | `an atlas frame written into the uvs by hand` |
| `sprites/feature-sprites.md` | `\bnew\s+InstancedBufferGeometry\b` | `instanced sprites of your own` |
| `sprites/sprite-picking.md` | `\bnew\s+Raycaster\b` | `picking by a raycast of your own` |
| `stages/projections.md` | `\b(clientWidth\|clientHeight\|offsetWidth\|offsetHeight\|innerWidth\|innerHeight)\b.*-\s*0?\.5\b` | `the view size worked out again from the canvas` |

(`\|` in the table stands for `|` in the pattern.)

- [ ] **Step 1: Add the `handRolled` lists** to the nine entries, with YAML-escaped patterns and the samples.
- [ ] **Step 2: Run** `node --test scripts/catalog/catalog.test.mjs` — PASS: every pattern compiles, hits its `hit` and misses its `miss`.
- [ ] **Step 3: Check that the site still builds the atlas:** `pnpm nx build lookbook`. The schema in `apps/lookbook/src/content.config.ts` drops unknown keys, so nothing has to change there.
- [ ] **Step 4: Commit** `feat(catalog): the first hand-rolled patterns, from the briefing eval`

### Task 3: The scanner

**Files:**
- Create: `scripts/agentPackage/handRolledCheck.mjs` (shipped as is, Node built-ins only)
- Test: `scripts/agentPackage/handRolledCheck.test.mjs`

**Interfaces:**
- Produces:
  - `export const IGNORE_MARKER = 'twopoint5d check: ignore'`
  - `@typedef {{entry: string, title: string, pattern: string, says: string}} HandRolledPattern`, where `entry` is the catalog-relative file, `display/fullscreen.md`
  - `@typedef {{file: string, line: number, says: string, entry: string, title: string}} HandRolledHit`, where `line` counts from 1
  - `export function findHandRolled(sources: {file: string, text: string}[], patterns: HandRolledPattern[]): HandRolledHit[]`, sorted by `file`, then `line`, then pattern order

- [ ] **Step 1: Write the failing tests:**
  - `reports a hit with its file, line, says, entry and title`
  - `reports two patterns on one line as two hits, in pattern order`
  - `sorts hits by file and line`
  - `skips a line that carries the marker`
  - `skips a line below a line that carries the marker`, while the line two below still hits
  - `takes the marker in an HTML comment` (`<!-- twopoint5d check: ignore -->`)
  - `counts lines of a CRLF file`: `"a\r\nrequestFullscreen()\r\n"` hits at line 2, and the pattern `\)$` hits as well
  - `answers [] for no patterns or no sources`
- [ ] **Step 2: Run** `node --test scripts/agentPackage/handRolledCheck.test.mjs` — FAIL, module missing.
- [ ] **Step 3: Implement `findHandRolled()`.** Split on `/\r?\n/` and compile each pattern once with `new RegExp(pattern)`, no flags.
- [ ] **Step 4: Run** the test — PASS. Then run `pnpm typecheck` and `pnpm lint`.
- [ ] **Step 5: Commit** `feat(agent-package): find hand-rolled features by the catalog's patterns`

### Task 4: The command

**Files:**
- Create: `scripts/agentPackage/twopoint5d.mjs` (shipped as is, `#!/usr/bin/env node`)
- Test: `scripts/agentPackage/twopoint5d.test.mjs`

**Interfaces:**
- Consumes: `findHandRolled()` and `HandRolledPattern` from Task 3.
- Reads at run time: `./hand-rolled.json` beside itself, a `HandRolledPattern[]`; and the package root, `new URL('..', import.meta.url)`, whose `catalog/` holds the entries.
- Produces: the command's output and exit codes (below).

Behaviour (all of `twopoint5d check`; the first argument of `twopoint5d.mjs` names the command, and `check` is the only one):
- Arguments are paths. `--help` prints one usage paragraph and exits 0. Any other argument starting with `-` is refused.
- No arguments: `src/` and `index.html` of the working directory, whichever exist. Neither exists → `twopoint5d check: nothing to check — give paths, or run it where src/ or index.html is`, exit 2.
- A directory is walked recursively; skip the directories of Global Constraints and keep the extensions there. A given path that does not exist → `twopoint5d check: <path> does not exist`, exit 2.
- Hits: one line each in the shape of Global Constraints; file paths are relative to the working directory, in POSIX form. The entry path is `node_modules/@spearwolf/twopoint5d/catalog/<entry>` when that file exists relative to the working directory, else the path of `<package root>/catalog/<entry>` relative to the working directory.
- Last line, always: `twopoint5d check: <n> hints in <m> of <k> files` followed by ` — read each entry, then replace the code or mark the line "twopoint5d check: ignore" with a reason` when `n > 0`. Exit 0.

- [ ] **Step 1: Write the failing spec.** Each test copies `twopoint5d.mjs` and `handRolledCheck.mjs` into `<tmp>/pkg/bin/`, writes a fixture `hand-rolled.json` and `<tmp>/pkg/catalog/display/fullscreen.md`, and runs `node <tmp>/pkg/bin/twopoint5d.mjs` through `execFileSync`/`spawnSync` with `cwd` in a fixture project:
  - `prints one line per hit and the summary, exit 0`: exact stdout for a `src/main.ts` with `requestFullscreen()` on line 3.
  - `prints no hint lines and exit 0 for clean code`.
  - `prints the entry path under node_modules when it exists`: the package placed at `<project>/node_modules/@spearwolf/twopoint5d/` behind a symlink, as pnpm lays it out.
  - `skips node_modules, dist and dot directories`.
  - `refuses a path that does not exist`, exit 2, stderr exactly `twopoint5d check: src/mian.ts does not exist`.
  - `refuses to run on nothing`, exit 2.
  - `refuses an unknown flag`, exit 2.
  - `refuses an unknown command`, exit 2, stderr exactly `twopoint5d: unknown command lint — the commands are: check`; and `lists the commands` for no argument and for `--help`, exit 0.
- [ ] **Step 2: Run** `node --test scripts/agentPackage/twopoint5d.test.mjs` — FAIL.
- [ ] **Step 3: Implement** with `fs.readdirSync(dir, {withFileTypes: true})` recursion and `fs.existsSync` for the `node_modules` path. Catch errors at the top: message to stderr, exit 2.
- [ ] **Step 4: Run** the spec — PASS. Then run `pnpm typecheck` and `pnpm lint`.
- [ ] **Step 5: Commit** `feat(agent-package): the twopoint5d command and its check`

### Task 5: Into the package

**Files:**
- Modify: `scripts/agentPackage/writeAgentPackage.mjs` (`OWNED` gains `'bin'`; write `bin/hand-rolled.json`, copy the two modules)
- Modify: `packages/twopoint5d/package.override.json` (`"bin": {"twopoint5d": "bin/twopoint5d.mjs"}`)
- Modify: `scripts/publishNpmPkg/releaseFiles.mjs` (the agent files gain `bin/twopoint5d.mjs`, `bin/handRolledCheck.mjs`, `bin/hand-rolled.json`; update its doc comment)
- Test: `scripts/agentPackage/writeAgentPackage.test.mjs`, `scripts/publishNpmPkg/releaseFiles.test.mjs`
- Create: `scripts/agentPackage/shippedBinBuiltinsOnly.test.mjs`

**Interfaces:**
- Consumes: `readCatalog()` entries with `data.handRolled` (Task 1); the two modules (Tasks 3, 4).
- Produces: `dist/bin/hand-rolled.json`, a `HandRolledPattern[]` in catalog order (`{entry: entry.file, title: data.title, pattern, says}`, without the samples); `dist/bin/twopoint5d.mjs`; `dist/bin/handRolledCheck.mjs`.

- [ ] **Step 1: Write the failing tests:**
  - `writeAgentPackage.test.mjs`: the written list includes the three `bin/` files. `hand-rolled.json` parses and holds one item per pattern of a fixture catalog, with no `hit` and no `miss`. A stale `bin/` in the package root is removed first.
  - `releaseFiles.test.mjs`: a package root without `bin/hand-rolled.json` is refused, naming the path.
  - `shippedBinBuiltinsOnly.test.mjs`: modelled on `scripts/publishNpmPkg/builtinImportsOnly.test.mjs`. The two modules import only `node:` specifiers and each other: `findUndeclaredImports()` for packages, and every relative import resolves to one of the two.
- [ ] **Step 2: Run** the three tests — FAIL.
- [ ] **Step 3: Implement** the writer and `releaseFiles` changes, and add `bin` to the override.
- [ ] **Step 4: Run the end-to-end check by hand.** Run `pnpm build:twopoint5d`. Then from a scratch directory with a `src/main.ts` holding `document.body.requestFullscreen()`, run `node <repo>/packages/twopoint5d/dist/bin/twopoint5d.mjs` and see the hit. `dist/package.json` has `"bin": {"twopoint5d": "bin/twopoint5d.mjs"}`, and `pnpm lintPkg` (publint) passes.
- [ ] **Step 5: Run** `pnpm test:scripts`. `agentPackageInputs.test.mjs` passes unchanged, because the new modules match `scripts/agentPackage/*.mjs` in the named input `agentPackage` of `nx.json`.
- [ ] **Step 6: Commit** `feat(agent-package): ship the twopoint5d command as a bin of the npm package`

### Task 6: Calibrate against the eval's code

No commit unless a pattern changes.

- [ ] **Step 1: Run the built check** over every run directory of the last eval, if the scratchpad still holds it: `/tmp/claude-1000/s/443332412631/scratchpad/briefing-eval/{baseline,treatment,treatment2}/*/`, with `cwd` in each run directory.
- [ ] **Step 2: Compare.** Set the hits against the items the judges counted (`judged.json`, `judged2.json` there, and the records under `docs/briefing-eval/records/`). Note each hit with nothing hand-rolled behind it, and each counted item without a hit.
- [ ] **Step 3: Narrow or remove** a pattern that fires mostly where nothing was hand-rolled (proposal §3), with its `miss` sample taken from that false hit. Run `pnpm test:scripts`.
- [ ] **Step 4: Commit,** only if something changed: `fix(catalog): narrow the hand-rolled patterns the eval's code showed too wide`

### Task 7: Skill, readme, changelog, proposal

**Files:**
- Modify: `packages/twopoint5d/skills/using-twopoint5d/SKILL.md` (a short section right after "Before you write this yourself, check …")
- Modify: `packages/twopoint5d/README-pkg.md` (section "For coding agents": one item for the command)
- Modify: `packages/twopoint5d/CHANGELOG.md` (`[Unreleased]` → `### Added`; follow the `updating-changelog` skill)
- Modify: `packages/twopoint5d/docs/proposals/agent-check.md` (status and the decisions)

- [ ] **Step 1: Skill section** `## Once the code stands, run the check`. It holds:
  - the command `npx --no twopoint5d check` (paths optional; `--no` never installs a package of that name from the registry);
  - read each entry it names, then replace the code or leave `// twopoint5d check: ignore — <reason>` on the line;
  - the step sits beside the type check.

  Five lines at most. `node --test scripts/agentPackage/skill.test.mjs` passes.
- [ ] **Step 2: Readme item:** ``- `bin/twopoint5d.mjs` — `npx --no twopoint5d check [paths…]`: names, per line of your code, the catalog entry for what it builds by hand``.
- [ ] **Step 3: Changelog line** under Added. It says:
  - what the command reads and prints, with exit 0 and 2;
  - the ignore marker;
  - the `handRolled` field of a catalog entry.
- [ ] **Step 4: Proposal.**
  - Status → `**built**`, with a sentence that measuring (§8) is still open.
  - §4 drops `--strict` and states exit 2.
  - §6 names `package.override.json`.
  - §7 states the samples in the entry.
  - §10 keeps only what is still open: the three-run eval of §8.
  - Index line in `docs/proposals/README.md` only if it repeats a status (it must not).
- [ ] **Step 5: Run** `pnpm run ci` — green.
- [ ] **Step 6: Commit** `docs(agent-check): the skill runs the check; readme, changelog and proposal follow the build`

## Not in this plan

- The measuring of proposal §8 (the eval at three runs per brief): a separate run that costs tokens, started on the user's word once a release carries the check.
- A release: `pnpm publishNpmPkg` only on explicit instruction.
