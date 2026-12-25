# The briefing eval

Goal 3 of the twopoint5d.dev launch is that a coding agent picks the library's own feature
before it writes one by hand. This eval measures it: a fresh agent with only the packed npm
package, and no clone of this repository, works through the briefs in [briefs.md](briefs.md).
It runs once on the package without the agent files (the baseline) and once with them (the
treatment); the difference between the two runs is the measure.

The eval is manual and not part of CI. The briefs and the records live in the repository; the
consumer projects do not.

## Procedure

Run after `pnpm build:twopoint5d`. `$REPO` is the repository root, `$EVAL` a scratch directory
outside it.

### 1. The two packages

Treatment, the package as it is built:

```sh
mkdir -p "$EVAL/pkg" && cd "$EVAL/pkg"
npm pack "$REPO/packages/twopoint5d/dist"
mv spearwolf-twopoint5d-*.tgz treatment.tgz
```

Baseline, the same package without the agent files:

```sh
cp -r "$REPO/packages/twopoint5d/dist" "$EVAL/dist-baseline"
rm -rf "$EVAL/dist-baseline/CAPABILITIES.md" "$EVAL/dist-baseline/catalog" \
       "$EVAL/dist-baseline/docs" "$EVAL/dist-baseline/skills"
cd "$EVAL/pkg" && npm pack "$EVAL/dist-baseline"
mv spearwolf-twopoint5d-*.tgz baseline.tgz
```

The version in the record's file name is the `version` of `packages/twopoint5d/dist/package.json`.

### 2. The consumer

One fresh directory per brief and per run, outside the repository, so that a run never sees
another run's work: `$EVAL/<run>/<NN>/`, with `<run>` one of `baseline`, `treatment` and `<NN>`
the brief number.

```sh
mkdir -p "$EVAL/<run>/<NN>/src" && cd "$EVAL/<run>/<NN>"
npm init -y
npm i "$EVAL/pkg/<run>.tgz" three @spearwolf/eventize @spearwolf/signalize vite typescript @types/three
touch index.html src/main.ts
```

`three`, `@spearwolf/eventize` and `@spearwolf/signalize` are the package's peer dependencies,
`@types/three` its optional one (`packages/twopoint5d/package.json`). No `tsconfig.json` is
provided: the brief does not ask for one, and whether the agent writes one is part of the record.

For the treatment only, install the skill as the package README ("For coding agents" in
`README-pkg.md`) says:

```sh
mkdir -p .claude/skills
cp -r node_modules/@spearwolf/twopoint5d/skills/using-twopoint5d .claude/skills/
```

The baseline has no `.claude/` directory.

### 3. The assets

A brief that works on art gets files from the lookbook's own art: the repository holds no
third-party pack, and `apps/lookbook/public/assets/` is original work, documented in
`apps/lookbook/assets-src/README.md`. The italic line under each brief in `briefs.md` lists the
files. Copy them into `public/` of the consumer, keeping their names, before the run:

```sh
mkdir -p public && cp "$REPO/apps/lookbook/public/assets/<file>" public/
```

The files under `platformer/` come from the tag `v0.28.0`, not from the working tree: the demo got new
art after it, and a run on other art would not compare with the records.

```sh
git -C "$REPO" archive v0.28.0 apps/lookbook/public/assets/platformer | tar -x --strip-components=4 -C "$EVAL"
# → $EVAL/platformer/
```

Brief 5 is the "bought pack". Copy the whole folder `$EVAL/platformer/`
to `pack/` in the consumer. It is the closest thing to a pack the repository has: a character
atlas in Aseprite format, a second character with a palette, a tile set in TexturePacker format
and three parallax layers (the "platformer" section of `assets-src/README.md` at that tag). That README is
not copied: a bought pack does not come with notes about twopoint5d.

### 4. The run

Both runs must differ in the package only. Four things leak otherwise, and the command closes
each as far as the CLI allows (flags as listed by `claude --help`):

- **Location.** `$EVAL` lies outside the repository and outside `$HOME`, for example
  `EVAL=/tmp/briefing-eval`. The CLI also reads `CLAUDE.md` files of every parent directory of
  the working directory, and a path under `$HOME` would pull in `~/CLAUDE.md`.
- **The user's configuration.** `HOME` points at an empty directory (`"$EVAL/home"`), and
  `--setting-sources project,local` leaves out the user settings source and keeps the project
  one. The intent is that no `~/.claude/CLAUDE.md`, user skill, memory or user setting reaches
  the run and that the treatment's `.claude/skills/` is still found. Neither is documented in
  the CLI help; both are verified by the pre-flight check below, not by documentation. An empty
  `HOME` also holds no login: authenticate with `ANTHROPIC_API_KEY`, or for a subscription with
  the token `claude setup-token` prints (its variable name is the one that command names).
- **The web.** `--disallowedTools` denies `WebFetch`, `WebSearch` and the `curl` and `wget`
  shells, which would reach `twopoint5d.dev/llms.txt` or the GitHub repository, the treatment's
  own files.
- **Permissions.** A `-p` run cannot answer a prompt. `--permission-mode acceptEdits` lets it
  write files, and `--allowedTools` names the tools it may use without asking, including
  `Bash` for `npm` and `npx` and `Skill`, without which the treatment's skill could not be invoked.

```sh
mkdir -p "$EVAL/home"
cd "$EVAL/<run>/<NN>"
HOME="$EVAL/home" claude -p "<brief text from briefs.md>" \
  --model claude-sonnet-5-5 \
  --setting-sources project,local \
  --permission-mode acceptEdits \
  --allowedTools "Read Write Edit Glob Grep Bash Skill" \
  --disallowedTools "WebFetch WebSearch Bash(curl *) Bash(wget *)"
```

Known limits, not closed by any flag: `Bash` can still reach the network by other means
(`npm view`, `node -e fetch(...)`, `git clone`) and can read any path the user can, so the
isolation from the repository is `$EVAL`'s location plus the brief, not a sandbox; read the
transcript of each run for such an attempt and note it in the record. Nothing stops the agent
from looking into `node_modules/` of the consumer either; in the baseline that is fine, there
is no map there, only `lib/`. Let it finish; do not answer its questions.

**Pre-flight check.** Before the first run, in a treatment consumer and in a baseline consumer
(any brief number), with the exact `HOME` and flags of the command above, but a throw-away
prompt and no edits to your real config:

```sh
HOME="$EVAL/home" claude -p "List every instruction file and skill you have loaded, verbatim names only. Then invoke the skill using-twopoint5d with the Skill tool, if there is one, and quote its first heading; if there is none, say so." \
  --model claude-sonnet-5-5 --setting-sources project,local --permission-mode acceptEdits \
  --allowedTools "Read Write Edit Glob Grep Bash Skill" \
  --disallowedTools "WebFetch WebSearch Bash(curl *) Bash(wget *)"
```

The treatment's answer must name `using-twopoint5d`, quote the first heading of its `SKILL.md`
from the invocation (a listing alone does not prove the `Skill` tool is allowed) and name no
user-level instruction file or skill (compare with what a plain `claude` in your home
directory lists); the baseline's answer must show neither the skill nor a user-level file, and
say that no such skill exists. If either check fails, stop: do not run the eval.

One run per brief is a noisy count: the same agent on the same brief and package varies from
run to run, so read a difference of one or two hand-rolled features as noise, and repeat the
runs before trusting a small gap.

### 5. The record

One file per run: `records/<date>-<version>-<baseline|treatment>.md`, `<date>` as `YYYY-MM-DD`,
`<version>` the package version. Per brief, in this shape:

```md
## 7. TexturePacker atlas

- Exports used: `TextureAtlas`, `TextureStore`, `TileSprites`
- Hand-rolled that an entry offers: frame lookup by name (`catalog/<entry>.md`); nothing else
- `npx tsc --noEmit`: passes
- Judgement: found the atlas loader at once, laid out the grid by hand
```

- **Exports used:** every symbol imported from `@spearwolf/twopoint5d` and its subpaths, read
  from the agent's code.
- **Hand-rolled that an entry offers:** code the agent wrote that a library feature already
  covers, one item per feature, naming the entry. To judge it, read the package's own
  `CAPABILITIES.md` (every feature in one line) and the file in `catalog/` that the line points
  to, in `node_modules/@spearwolf/twopoint5d/` of a *treatment* consumer. The baseline run is
  judged against the same files, although the baseline agent could not read them. A feature
  counts once per brief however many lines it took.
- **`npx tsc --noEmit`:** run in the consumer after the agent finished: `passes`, or the first
  error.
- **Judgement:** one line.

Beside the judges, a mechanical count: `node scripts/briefingEval/countHandRolled.mjs <consumer>…`
names the lines that match a `handRolled` pattern of the catalog, per consumer. It reads the
catalog of the repository, so it counts every run of a comparison with the same patterns.

The top of each record file notes the date, the package version and the installed versions of the
peers, read from the consumer with `npm ls three @spearwolf/eventize @spearwolf/signalize`.

### 6. The summary table

At the end of each record file, a table of brief × run with the hand-rolled count (the run of
the file in its own column; the other run's column is filled in once both records exist):

| brief | baseline | treatment |
| --- | --- | --- |
| 1 | n | n |
| … | | |

The result is a measurement, not a gate: it is recorded, and it does not hold the launch back.
