# Made by agents

What came back when a coding agent got one of the prompts of `/agents/`, "Say it". Each directory is a
project as the agent left it: nobody corrected, formatted or tidied it since, and no check of the repo
reads it (`biome.jsonc` leaves it out). `src/site/sayIt.ts` holds the prompts and what the page says of
each run; the built games are served from `public/made-by-agents/<id>/`, their pictures lie beside them.

## A run

1. `pnpm build:twopoint5d`, then `npm pack packages/twopoint5d/dist` into a directory outside the repo.
2. An empty directory outside the repo and outside `$HOME`: `npm init -y`, the install command of
   `/agents/` with the packed library in place of its name, the link command of `/agents/`.
3. The site served on `localhost`, so that the starter kit can be downloaded before it is online.
4. A fresh agent that knows neither this repo nor an earlier run gets the prompt, `https://twopoint5d.dev`
   replaced by the local origin, and nothing else but the rules of its environment: stay in the
   directory, which port, which browser. Nobody answers it.
5. What it wrote is copied here without `node_modules`, the lock files, `dist`, its screenshots and the art of the
   kit; `npx vite build
   --base=./` of it goes to `public/made-by-agents/<id>/`, a screenshot of 1280 × 800 to
   `public/made-by-agents/<id>.webp`.

A run that fails is a finding about the library, the skill or the prompt: fix that and run again. A
result is never repaired by hand. A prompt that changes needs a new run.

## The runs

The first three on 2026-12-25 on the library as built from `main` (0.28.0 and what `[Unreleased]` held),
`open-world-walk` on 2026-12-29 (0.29.0 and what `[Unreleased]` held). All with Claude Sonnet 5.6, as subagents of
Claude Code, `three` 0.188. The first attempt each at these words; `open-world-walk` had a trial before it, with a
brief of its own and a log to write, whose findings went into the library and its guide.

| | time | lines below `src/` | what the agent wrote by hand |
| --- | --- | --- | --- |
| `street-brawl` | 7:21 | 804 | input by keys and touch, collisions, combat, the bots, camera, backdrop copies, HUD |
| `website-hero` | 4:23 | 257 | backdrop copies, easing of the pointer, the arc of the kick |
| `open-world-walk` | 8:48 | 619 | height noise, sky and haze, the ruins, trees, crates and the walker as geometry, input, camera follow, the push out of a wall, the crates that stay gone |
| `title-screen` | 8:47 | 388 | state of the menu and its input, lettering, movement of the bots, scroll offsets |

No loader, shader or frame loop of their own in any of them. Looked at by hand in Chromium, under WebGPU
and under WebGL 2; not on a phone, not in Safari or Firefox. The menu of `title-screen` is small on a
phone held upright. The street of `title-screen` lies half behind the backdrop.
