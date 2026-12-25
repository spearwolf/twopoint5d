# using-twopoint5d — Skill

A Claude Code / Claude Agent skill for coding agents in a project that uses
[`@spearwolf/twopoint5d`](https://github.com/spearwolf/twopoint5d). It triggers on an import of the
library, on sprites, billboards, tile maps, bitmap text, pixel art or 2.5D in a three.js project,
and on "I have this asset pack". Its job is to make the agent find what the library already does
before it writes the same thing by hand.

The content is written for LLMs and organised for progressive disclosure: `SKILL.md` stays short,
the references load when a task needs them.

| file | contents |
| --- | --- |
| `SKILL.md` | what the library is, where its depth lives, the table "before you write this yourself, check …", the core combinations, five pitfalls, a first sprite |
| `references/recipes.md` | per kind of build — map, scroller, strategy game, shooter, adventure, demo effect, website visual —, for standing scenery over a wide ground — a forest, a city, ruins, a meadow — and for many copies of 3D models of one's own, the features to combine in order, with code |
| `references/assets.md` | per kind of art — image, grid sheet, Aseprite, TexturePacker, layered art, eight-direction renders, glTF, bitmap font — the reader, the features, the questions to ask |
| `references/pitfalls.md` | ownership and `dispose()`, refused input, the peer range of `three`, `three/webgpu`, GPU contexts, pixel art, unreleased features, rendering surprises |

The skill sits on top of what the npm package ships beside it: `CAPABILITIES.md`, the feature
catalog under `catalog/` and the guides under `docs/`. Its own links are absolute — to
`https://twopoint5d.dev/atlas/…` and `https://twopoint5d.dev/docs/…` — or stay inside this folder,
never `../`, because the folder is installed on its own. Install the whole folder, not just
`SKILL.md`.

## Installation

`npm install` puts the skill into `node_modules`, where no agent looks for skills. Link it into
your project once, from the project root:

```sh
npx skills sync --include '@spearwolf/twopoint5d' -a claude-code codex -y
```

[`skills`](https://github.com/vercel-labs/skills) links the skill of the package into `.agents/skills/`,
where Codex and most other agents look, and from there into `.claude/skills/` for Claude Code. It runs on
Windows, macOS and Linux. By hand, for Claude Code on macOS and Linux:

```sh
mkdir -p .claude/skills
ln -s ../../node_modules/@spearwolf/twopoint5d/skills/using-twopoint5d .claude/skills/using-twopoint5d
```

The links are relative, so they hold in every clone of the project, and they follow every upgrade of
the library: the skill always describes the version you have installed. They work with npm and
with pnpm, whose `node_modules/@spearwolf/twopoint5d` is a link itself. Commit them if your
team works with agents, and keep `node_modules` out of git as usual.

A copy works too (`cp -r` instead of `ln -s`), also into `~/.claude/skills/` for every project of
a user, but it does not follow a new version of the library: copy it again after an upgrade.

## Verifying it loaded

Ask a new session which skills it has; `using-twopoint5d` should be in the list. Asked about a
sprite sheet or a tile map in a three.js project, the agent reads `SKILL.md` and then
`node_modules/@spearwolf/twopoint5d/CAPABILITIES.md`.

## License

Apache-2.0, as the library.
