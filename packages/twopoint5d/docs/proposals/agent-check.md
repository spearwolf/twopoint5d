# Proposal: a check for hand-rolled features — `twopoint5d check`

Status: **built** — the command, its patterns and the skill's step are in place; the briefing eval
(§8) does not show it lowering the count beyond the judges' noise.

## 1. Goal

A coding agent with the agent package still writes by hand what the library offers. The briefing
eval (`docs/briefing-eval/records/2026-12-08-0.25.0-*.md`) counted 16 such features over twelve
briefs without the agent files (19 when judged again) and 5 with them, in each of two treatment
runs; the skill was invoked in every treatment run. What is left are short pieces — a `contain`
fit worked out again, a frame floored on the CPU, a scroll factor per layer —: too short for an
agent to look up before it writes them.

An agent runs tools reliably, though: the runs of the eval checked their own work with `tsc` and a
headless browser without being asked. So the package ships a check that reads the agent's code and
names, per place, the entry that covers it. The skill tells the agent to run it after writing and
to answer each hint: replace the code, or say why not.

## 2. A command, not an MCP server

The package has a `bin`, `twopoint5d`, and the check is its command `check`:
`npx --no twopoint5d check [paths…]`. The command is the place for what else the package may run
later. An MCP server would reach the same code, but it has to be registered per project or per user
before an agent sees it, and an agent that has a shell has `npx` without any set-up. `--no` keeps
npx from installing a package of that name from the registry where the library is not installed;
no unscoped `twopoint5d` exists on npm.

## 3. Where the patterns live

In the catalog, beside the feature they point to: the frontmatter field `handRolled` of an entry
lists what an agent writes instead of using it.

```yaml
handRolled:
  - pattern: '\b(requestFullscreen|exitFullscreen)\s*\('
    says: a fullscreen toggle of your own
    hit: 'document.documentElement.requestFullscreen();'
    miss: 'fullscreen.toggle();'
```

`pattern` is a JavaScript regular expression over one line of source, without flags; `says` is the
hint, written from the reader's side; `hit` and `miss` are a line the pattern must match and one it
must not. The catalog stays the one source: the check, the capability map and the site read the
same entries, and an entry that moves or is renamed takes its patterns with it.

The patterns come from the eval's records and were run over the code of its 36 runs:

| written by hand | entry |
| --- | --- |
| `requestFullscreen()`, `exitFullscreen()`, `fullscreenchange` | `display/fullscreen` |
| `requestAnimationFrame()`, `new ResizeObserver`, a bare or `window.` `devicePixelRatio`, a delta time of its own — `now - last` under a `Math.min()` or divided by 1000 | `display/display` |
| `while (acc… >=` — an accumulator of fixed steps | `display/fixed-timestep-loop` |
| `= RepeatWrapping`, `.colorSpace =`, `.magFilter =`, `.minFilter =` | `textures/texture-classes` |
| `new TextureLoader` | `textures/texture-factory` |
| `uv.setXY()`, `getAttribute('uv')` | `sprite-features/atlas-frame` |
| `new InstancedBufferGeometry` | `sprites/feature-sprites` |
| `new Raycaster` | `sprites/sprite-picking` |
| `.setSize(0, 0)`, or a size of `0` behind a condition — a sprite hidden by its size | `sprite-features/visibility` |
| `Math.min()` of a container's width and height over the art's — a `contain` fit — unless it goes into `pixelZoom` | `stages/projections` |

The delta time and the hidden sprite came out of the 72 runs of the check ablation, where they hit 19
lines, each of them written by hand.

A pattern is a hint, not a verdict: `devicePixelRatio` in an app that drives its own renderer is
fine. The check therefore never fails a build, and a pattern that fires mostly where nothing was
hand-rolled is narrowed or removed. A pointer normalised by hand (`/ width * 2 - 1`) has no pattern
for that reason: `SpritePicker#pick()` takes normalized device coordinates, and the library has no
shorter path to them yet ([`shorter-library-paths.md`](shorter-library-paths.md) §3). And no
pattern hits the code of a guide: what a guide recommends — `display.devicePixelRatio`, a
`pixelZoom` set from the window, a `CanvasTexture` for a texture drawn once — is no hand-roll.

## 4. The command

- `twopoint5d` alone or with `-h` or `--help` prints the commands; an unknown command is refused.
- Input of `check`: the paths given, or `src/` and `index.html` of the working directory, whichever
  exist; after `--` an argument is a path even where it starts with a dash. A directory is walked
  for `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.html`, skipping `node_modules/`,
  `dist/` and directories whose name starts with a dot; a file given by path is read whatever its
  extension.
- Output, one line per hit, sorted by file and line, then a summary. The hits of one pattern on
  consecutive lines are one hit, written with its range of lines (`src/main.ts:65-67`):

  ```text
  src/main.ts:42  a fullscreen toggle of your own → Fullscreen (node_modules/@spearwolf/twopoint5d/catalog/display/fullscreen.md)
  twopoint5d check: 1 hint in 1 of 3 files — read each entry, then replace the code or mark the line "twopoint5d check: ignore" with a reason
  ```

  The entry path is the one below the nearest `node_modules/@spearwolf/twopoint5d` in the working
  directory or above it, where that is the very package that runs — behind pnpm's links, too —, so
  the agent reads it at once; otherwise it is absolute.
- Exit code `0`, with or without hits; `2` for a path that does not exist, for nothing to check —
  no `src/` and no `index.html`, or not one file of those kinds in them —, for an unknown option
  and for an unknown command, with one line `twopoint5d check: …` or
  `twopoint5d: …` on stderr.
- A line is passed over when it carries `twopoint5d check: ignore`, or when it is the first line
  of code below a comment that carries it — a comment of one line or of several, `//`, `/* */` or
  `<!-- -->`, with no empty line in between; a marker at the end of a line of code covers that line
  alone. An agent that answered a hint with "not here, because …"
  does not see it again.
- No dependency: Node's built-ins only.

## 5. The skill

`CAPABILITIES.md` names the command below its head. `SKILL.md` has a section after "Before you
write this yourself": run `npx --no twopoint5d check`
beside the type check, read each entry it names, and for each hint either replace the code or leave
the ignore comment with a reason.

## 6. Build and package

- `scripts/agentPackage/writeAgentPackage.mjs` writes `bin/` into `dist/`: the command
  (`scripts/agentPackage/twopoint5d.mjs`), its scanner (`handRolledCheck.mjs`) and
  `hand-rolled.json`, the patterns collected from the catalog without their samples.
- `packages/twopoint5d/package.override.json` names the bin:
  `"bin": {"twopoint5d": "bin/twopoint5d.mjs"}`.
- `scripts/publishNpmPkg/releaseFiles.mjs` refuses a package without the three files, as it
  refuses one without the other agent files.
- `scripts/checkPeerDependenciesOnly.mjs` lets the files below `bin/` import Node's built-ins,
  which npm installs nothing for, and refuses them everywhere else, where the library runs in the
  browser.

## 7. Tests

- The catalog check (`scripts/catalog/`) compiles every `pattern`, refuses an empty `says`, and
  holds each pattern to its `hit` and `miss`.
- `scripts/catalog/handRolledGuides.test.mjs` runs every pattern over the code blocks of the guides
  and requires no hit: a pattern that flags what a guide recommends is narrowed.
- `scripts/agentPackage/handRolledCheck.test.mjs` holds the scanner: the order of hits, the ignore
  marker on a line and in a comment of one or several lines above, the folding of consecutive
  hits, lines of a CRLF file.
- `scripts/agentPackage/twopoint5d.test.mjs` runs the command from a package laid out as in
  `dist/` — behind a link in `node_modules/` as pnpm lays it out, too — and holds its output and
  exit codes.
- `scripts/agentPackage/shippedBinBuiltinsOnly.test.mjs` holds the two shipped modules to Node's
  built-ins and each other.

## 8. Measuring

The check counts as working when the eval, run three times per brief, shows fewer hand-rolled
features in the treatment than without it; one run per brief is below the noise of the judges
(about three items over twelve briefs, `…-treatment-2.md`). The procedure gets one more line for
the treatment: the check is part of the package, nothing else changes. The run needs no release:
the eval packs the built `dist/`.

Measured 2026-12-09 (`docs/briefing-eval/records/2026-12-09-0.25.0-treatment-check.md`): 12, 15 and
15 hand-rolled features in the three runs with the check, against 4 in the treatment without it and
22 in the baseline, judged in one blind pass. The criterion is not met. Two briefs (9 and 11) account
for 6 to 7 per run: there the agent wrote a single `index.html` without looking at the project, so
neither skill nor check came into play. In the other ten briefs the check ran in 26 of 30 runs; it
led to two fixes (the pixel ratio by hand, a fullscreen toggle of its own) and four runs left ignore markers:
one with a sound reason (a `pixelZoom` from the window's ratios), three with a wrong one (texture
options on a `CanvasTexture`, which `TextureFactory#create()` builds too).
What the judges still counted there lies outside the patterns: scroll factors per layer, a hand-set
anchor offset, a flip by a negative width, the pointer mapped by redoing the fit, a delta time of
its own, WASD panning.

The two briefs were no fault of the check: on 2026-12-09 the agent wrote them at once in 19 of 20
runs, with the CLI and package of 2026-12-08 too. A second sentence in the skill's description —
use it before the first line of any canvas, WebGL, game, sprite, animation or visual-effect code in a
project that depends on the library — brought them back
(`docs/briefing-eval/records/2026-12-09-0.25.0-treatment-description.md`): skill in 35 of 36 runs,
check in 33, and in a second blind pass over all eight solution sets 6, 10 and 9 against 9, 14 and 14
for the check alone, 4 for the treatment of 2026-12-08 and 20 for the baseline. Over the ten other
briefs the runs with the check stay at 4 to 10 against 3, a single run from the day before the agent
changed; no run of that day without the check exists to compare with. Over both records, five
hints led to a fix (the pixel ratio, a fullscreen toggle, a frame loop, texture options twice) and
eleven ignore markers were left, nine of them with a wrong reason: the agent took `texture-classes.md`,
the entry the texture-options pattern names, to be for loaded images, while `TextureFactory#create()`
takes a canvas.

The comparison the day lacked ran on 2026-12-09 with the package of 45f26fcb
(`docs/briefing-eval/records/2026-12-09-0.25.0-check-ablation.md`): three runs per brief with the
check and three without it, the same morning, one blind pass. With the check 9, 7 and 10, without it
9, 10 and 14, the baseline 23 — about two features fewer per run, inside the judges' noise, and the
same direction as the check's own count over the final code (2 hints against 7). Of the 59 items
the judges counted, the agent had opened the entry that covers it in 9.

The recipe for a character in a level and the two patterns that came out of that reading — a delta
time of its own, `setSize(0, 0)` — ran on 2026-12-09 with the package of 85193c93
(`docs/briefing-eval/records/2026-12-09-0.25.0-character-recipe.md`): 2, 4 and 5 against 9, 8 and 10
for the ablation's runs with the check, in one blind pass, the baseline 21. The anchor offsets, delta
times, CPU walk cycles and negative widths the recipe shows are gone; the check reports 2 hints over
the final code of the three runs. A size of zero behind a condition (`setSize(on ? s : 0, …)`) passed
the pattern; a second one reads it.

The recipe for menus and screens ran on 2026-12-09 with the package of e5176d32
(`docs/briefing-eval/records/2026-12-09-0.25.0-menus-recipe.md`): 3, 5 and 3 against 4, 6 and 4 for
the character recipe's runs in one blind pass, the baseline 23. In the menu brief all three runs hold
their labels in a `DynamicAtlas`, pick through a `SpritePicker` and toggle `display.fullscreen`; the
six items the character recipe's runs had there are gone. The check ran in 24 of 36 runs, against 34
the pass before.

## 9. Left out

- An analysis of the syntax tree: regular expressions over lines are enough for the patterns the
  eval found, and they cost no dependency.
- Rewriting the code: the check names the entry; the agent writes the change.
- An MCP server: possible over the same `hand-rolled.json` once a user asks for one.
- An option that fails on a hit: nobody has asked for the check in a CI.

## 10. Open questions

- None for the build; the measuring of §8 is open.
