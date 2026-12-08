`@spearwolf/twopoint5d`

_a library to create 2.5d realtime graphics and pixelart with three.js_

![twopoint5d preview](https://raw.githubusercontent.com/spearwolf/twopoint5d/refs/heads/main/cover.png)

```sh
npm install @spearwolf/twopoint5d three @spearwolf/eventize @spearwolf/signalize
```

three.js, `@spearwolf/eventize` and `@spearwolf/signalize` are peer dependencies; a
TypeScript project adds `@types/three` as well. The library renders through the
`WebGPURenderer` of three.js (`three/webgpu`), with WebGL 2 as its fallback.
`npm view @spearwolf/twopoint5d peerDependencies` prints the peer ranges of a release; a
first sprite and the docs are under [Usage](https://github.com/spearwolf/twopoint5d#usage).

## For coding agents

The package ships what an agent needs to pick the right feature before it writes one by hand:

- `CAPABILITIES.md` — the capability map: every feature in one line, by topic, with its entry and its
  exports. Read it first.
- `skills/using-twopoint5d/` — a skill for Claude Code and other agents; its `README.md` has the
  install line (`cp -r node_modules/@spearwolf/twopoint5d/skills/using-twopoint5d .claude/skills/`).
- `catalog/` — one file per feature: what it is for and when to reach for it.
- `docs/` — the guides, in the version you installed.
- `npx --no twopoint5d check [paths…]` — names, per line of your code, the catalog entry for what
  it builds by hand; without paths it reads `src/` and `index.html`.

The same map is served at <https://twopoint5d.dev/llms.txt>.

please see :octocat: [spearwolf/twopoint5d](https://github.com/spearwolf/twopoint5d) for
full project details

have fun! :rocket:
