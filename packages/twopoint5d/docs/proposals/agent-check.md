# Proposal: the hand-rolled patterns of the catalog

Status: **built** — the patterns live in the catalog, held to their samples and to the guides, and
the briefing eval counts over them beside its judges. The package ships no command (§2).

## 1. Goal

A coding agent with the agent package still writes by hand what the library offers: a `contain`
fit worked out again, a frame floored on the CPU, a scroll factor per layer. The catalog names,
per feature, the lines that give such code away, so that a hand-rolled feature can be found in
code without a reader: the briefing eval counts them over every run, beside the judges' count
(`docs/briefing-eval/README.md`).

## 2. Not in the package

The patterns reach no agent as a command. Run by the agents of the eval after writing, a check over
them lowered the judges' count by about two features per run, inside their noise; with the recipes
that show the library's way, its patterns hit nothing in the final code of the 35 runs that used the
skill in the last pass (§8). A command in the package is a contract that outlives such a finding,
and every pattern in it is one more place a new feature has to keep in step. What an agent should
not write by hand it learns from the skill's table "Before you write this yourself" and from the
recipes.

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
must not. The catalog stays the one source: the count, the capability map and the site read the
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
| `.intersectObject()`, `.intersectObjects()` — a raycast against objects of one's own | `sprites/sprite-picking`, `stages/pick-targets` |
| `new LOD` | `sprites/impostor-field` |
| `Math.floor(z / …)`, `Math.floor((z + …) / …)` — patches of the ground keyed by hand | `sprites/sprite-field` |
| `Math.sqrt(Math.random())`, or of a generator of one's own — places over a disc | `sprites/scatter` |
| `.setSize(0, 0)`, or a size of `0` behind a condition — a sprite hidden by its size | `sprite-features/visibility` |
| `Math.min()` of a container's width and height over the art's — a `contain` fit — unless it goes into `pixelZoom` | `stages/projections` |

The delta time and the hidden sprite came out of the 72 runs of the check ablation, where they hit 19
lines, each of them written by hand.

A pattern is a hint, not a verdict: `devicePixelRatio` in an app that drives its own renderer is
fine. The count therefore stands beside the judges', never in their place, and a pattern that
fires mostly where nothing was hand-rolled is narrowed or removed. A pointer normalised by hand (`/ width * 2 - 1`) has no pattern
for that reason: `SpritePicker#pick()` takes normalized device coordinates, and the library has no
shorter path to them yet ([`shorter-library-paths.md`](shorter-library-paths.md) §3). And no
pattern hits the code of a guide: what a guide recommends — `display.devicePixelRatio`, a
`pixelZoom` set from the window, a `CanvasTexture` for a texture drawn once — is no hand-roll.

## 4. The count

`node scripts/briefingEval/countHandRolled.mjs <consumer>…` reads `src/` and `index.html` of each
consumer directory — `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` and `.html`, skipping
`node_modules/`, `dist/` and directories whose name starts with a dot — and prints one line per hit,
sorted by file and line, with the hint and the entry, then the number of hits per consumer. The hits
of one pattern on consecutive lines are one hit, written with their range (`src/main.ts:65-67`). It
reads the patterns from the repository's catalog, so the runs of one comparison are counted with the
same patterns, whatever package they ran with.

## 5. The skill

The skill runs no check. Its table "Before you write this yourself" and the recipes of
`references/recipes.md` show the library's way for what the patterns flag.

## 6. Build and package

The package ships no `bin/`. The entries it carries in `catalog/` keep their `handRolled` field: read
there, it lists what the feature saves an agent from writing.

## 7. Tests

- The catalog check (`scripts/catalog/`) compiles every `pattern`, refuses an empty `says`, and
  holds each pattern to its `hit` and `miss`.
- `scripts/catalog/handRolledGuides.test.mjs` runs every pattern over the code blocks of the guides
  and the skill and requires no hit: a pattern that flags what they recommend is narrowed.
- `scripts/briefingEval/findHandRolled.test.mjs` holds the scanner — the order of hits, the folding
  of consecutive hits, lines of a CRLF file — and the patterns it collects from the entries;
  `countHandRolled.test.mjs` runs the count over a consumer directory of its own.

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
the pass before; over the final code its patterns hit nothing in the 35 runs that used the skill.

## 9. Left out

- An analysis of the syntax tree: regular expressions over lines are enough for the patterns the
  eval found, and they cost no dependency.
- A command or an MCP server for agents: §2.

## 10. Open questions

- None.
