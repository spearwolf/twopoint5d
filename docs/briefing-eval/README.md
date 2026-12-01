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

Brief 5 is the "bought pack". Copy the whole folder `apps/lookbook/public/assets/platformer/`
to `pack/` in the consumer. It is the closest thing to a pack the repository has: a character
atlas in Aseprite format, a second character with a palette, a tile set in TexturePacker format
and three parallax layers (the "platformer" section of `assets-src/README.md`). That README is
not copied: a bought pack does not come with notes about twopoint5d.

### 4. The run

```sh
cd "$EVAL/<run>/<NN>"
claude -p "<brief text from briefs.md>" --model claude-sonnet-5-5
```

The consumer is the working directory; the agent has no path to the repository and is not
told that one exists. Let it finish; do not answer its questions.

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

### 6. The summary table

At the end of each record file, a table of brief × run with the hand-rolled count (the run of
the file in its own column; the other run's column is filled in once both records exist):

| brief | baseline | treatment |
| --- | --- | --- |
| 1 | n | n |
| … | | |

The result is a measurement, not a gate: it is recorded, and it does not hold the launch back.
