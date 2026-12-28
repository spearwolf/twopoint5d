`@spearwolf/twopoint5d`

_a library to create 2.5d realtime graphics and pixelart with three.js_

![twopoint5d preview](https://raw.githubusercontent.com/spearwolf/twopoint5d/refs/heads/main/cover.png)

```sh
npm install @spearwolf/twopoint5d three@0.188 @spearwolf/eventize @spearwolf/signalize
```

three.js, `@spearwolf/eventize` and `@spearwolf/signalize` are peer dependencies; a
TypeScript project adds `@types/three` as well. This release supports three 0.188 —
`three` and `@types/three` `~0.188.0` —: the library follows the 0.x minors of three.js
one at a time, and a newer `three` is a peer conflict until the release that supports it.
Its `lib` has to know `Float16Array` — `ES2025` or later, or `ESNext.Float16` beside an
older one —, or the declarations of the package fail the type check with `Cannot find name
'Float16Array'`, unless `skipLibCheck` is set. The library renders through the
`WebGPURenderer` of three.js (`three/webgpu`), with WebGL 2 as its fallback.
`npm view @spearwolf/twopoint5d peerDependencies` prints the peer ranges of a release; a
first sprite and the docs are under [Usage](https://github.com/spearwolf/twopoint5d#usage).

Sprites and billboards by the thousand, atlases, bitmap fonts, tile maps, parallax stages, and [open
worlds](https://twopoint5d.dev/docs/open-world/) without an edge: hills, wind, water, shadows, tracks and grass
as blocks of their own. The [lookbook](https://twopoint5d.dev/lookbook/) shows all of it running.

## For coding agents

The package ships what an agent needs to pick the right feature before it writes one by hand:

- `CAPABILITIES.md` — the capability map: every feature in one line, by topic, with its entry and its
  exports, then by the art you have and by what you build. Read it first.
- `skills/using-twopoint5d/` — a skill for Claude Code and other agents, installed as shown
  below.
- `catalog/` — one file per feature: what it is for and when to reach for it.
- `docs/` — the guides, in the version you installed.

The same map is served at <https://twopoint5d.dev/llms.txt>.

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
team works with agents, and keep `node_modules` out of git as usual. A copy (`cp -r` instead of
`ln -s`) works too, but does not follow an upgrade.

please see :octocat: [spearwolf/twopoint5d](https://github.com/spearwolf/twopoint5d) for
full project details

have fun! :rocket:
