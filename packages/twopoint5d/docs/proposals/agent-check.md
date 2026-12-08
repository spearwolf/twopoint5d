# Proposal: a check for hand-rolled features — `twopoint5d-check`

Status: **design sketch**

## 1. Goal

A coding agent with the agent package still writes by hand what the library offers. The briefing
eval (`docs/briefing-eval/records/2026-12-08-0.25.0-*.md`) counted 16 such features over twelve
briefs without the agent files (19 when judged again) and 5 with them, in each of two treatment
runs; the skill was invoked in every treatment run. What is left are short pieces — a `contain` fit worked out again, a frame floored on
the CPU, a scroll factor per layer —: too short for an agent to look up before it writes them.

An agent runs tools reliably, though: the runs of the eval checked their own work with `tsc` and a
headless browser without being asked. So the package ships a check that reads the agent's code and names, per place,
the entry that covers it. The skill tells the agent to run it after writing and to answer each
hint: replace the code, or say why not.

## 2. A command, not an MCP server

The check is a `bin` of the npm package, run as `npx twopoint5d-check [paths…]`. An MCP server
would reach the same code, but it has to be registered per project or per user before an agent
sees it, and an agent that has a shell has `npx` without any set-up. The skill names the command;
nothing else has to be installed. An MCP server around the same patterns stays possible later
(§9).

## 3. Where the patterns live

In the catalog, beside the feature they point to: a new frontmatter field `handRolled` of an entry
lists what an agent writes instead of using it.

```yaml
handRolled:
  - pattern: "\\b(requestFullscreen|exitFullscreen)\\s*\\("
    says: "a fullscreen toggle of your own"
  - pattern: "fullscreenchange"
    says: "the button state kept in step by hand"
```

`pattern` is a JavaScript regular expression over one line of source; `says` is the hint, written
from the reader's side. The catalog stays the one source: the check, the capability map and the
site read the same entries, and an entry that moves or is renamed takes its patterns with it.

The first patterns come from the eval's records, each with the entry it points to:

| written by hand | entry |
| --- | --- |
| `requestFullscreen`, `exitFullscreen`, `fullscreenchange` | `display/fullscreen` |
| `requestAnimationFrame`, `new ResizeObserver`, `devicePixelRatio` | `display/display` |
| an accumulator loop of fixed steps | `display/fixed-timestep-loop` |
| `RepeatWrapping`, `.colorSpace =`, `.magFilter =`, `.minFilter =` | `textures/texture-classes` |
| `new TextureLoader`, `new CanvasTexture` | `textures/texture-factory` |
| `uv.setXY`, `getAttribute('uv')` on a plane | `sprite-features/atlas-frame` |
| `new InstancedBufferGeometry` | `sprites/feature-sprites` |
| `new Raycaster` beside a `FeatureSprites` | `sprites/sprite-picking` |
| `clientWidth … - 0.5` to map a pointer | `stages/projections` (`getViewRect()`) |

A pattern is a hint, not a verdict: `devicePixelRatio` in an app that drives its own renderer is
fine. The check therefore never fails a build by default (§4), and a pattern that the eval shows
firing where nothing was hand-rolled is narrowed or removed.

## 4. The command

- Input: the paths given, or `src/` and `index.html` of the working directory; `.ts`, `.tsx`,
  `.js`, `.mjs`, `.html`. `node_modules/` and `dist/` are skipped.
- Output, one line per hit, sorted by file and line:
  `src/main.ts:42  a fullscreen toggle of your own → Fullscreen (node_modules/@spearwolf/twopoint5d/catalog/display/fullscreen.md)`.
  The path of the entry is the one inside the installed package, so the agent reads it at once.
- Exit code `0`, with or without hits; `--strict` exits with `1` on a hit, for a project that wants
  it in its own CI.
- A line can be silenced with a comment `twopoint5d-check: ignore` on it or above it, so that an
  agent that answered a hint with "not here, because …" does not see it again.
- No dependency: Node's built-ins only, like the publish pipeline.

## 5. The skill

`SKILL.md` gets a short section after "Before you write this yourself": run
`npx twopoint5d-check` once the code stands, read each entry it names, and for each hint either
replace the code or leave the ignore comment with a reason. The step sits beside the agent's own
type check, where the eval saw every run already working.

## 6. Build and package

- `scripts/makeAgentPackage.mjs` writes `bin/twopoint5d-check.mjs` and the patterns, collected from
  the catalog, as `bin/hand-rolled.json` into `dist/`.
- `scripts/makePackageJson.mjs` adds `"bin": {"twopoint5d-check": "bin/twopoint5d-check.mjs"}`.
- `scripts/publishNpmPkg/releaseFiles.mjs` refuses a package without the two files, as it refuses
  one without the other agent files.

## 7. Tests

- The catalog check (`scripts/catalog/`) compiles every `pattern`, refuses an empty `says` and a
  pattern without a sample.
- Every pattern carries a sample line that must hit and one that must not, in the entry
  (`hit:`/`miss:`) or in a fixture beside the check; `node --test` runs them.
- A spec runs the built `bin` against a fixture directory and holds its output and exit codes.

## 8. Measuring

The check counts as working when the eval, run three times per brief, shows fewer hand-rolled
features in the treatment than without it; one run per brief is below the noise of the judges
(about three items over twelve briefs, `…-treatment-2.md`). The procedure gets one more line for
the treatment: the check is part of the package, nothing else changes.

## 9. Left out

- An analysis of the syntax tree: regular expressions over lines are enough for the patterns the
  eval found, and they cost no dependency.
- Rewriting the code: the check names the entry; the agent writes the change.
- An MCP server: possible over the same `hand-rolled.json` once a user asks for one.

## 10. Open questions

- The name: `twopoint5d-check`, or a subcommand of a `twopoint5d` command that might do more later.
- Whether the patterns live in the entries' frontmatter or in one file beside the catalog — the
  frontmatter keeps them with their feature, one file is easier to review as a whole.
- Whether `--strict` is needed at all before anyone asks for it.
