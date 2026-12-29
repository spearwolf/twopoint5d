# CLAUDE.md

[`AGENTS.md`](AGENTS.md) in the repo root is the agent context for this repository.
**Read it before your first edit** — it carries the commands, the project
layout and the rules that are not visible in the code. Gemini reads the same file via
`.gemini/settings.json`; keep repo-wide guidance there rather than here.

Two things hold even if you read nothing else:

- While you work, run only the tests of what you change; `pnpm run ci` is the gate, run by hand
  once when the work is done, before it goes onto `main` ("Which tests, and when" in
  `AGENTS.md`). The `pre-commit` hook checks only lint and format of the staged files.
- Never run `pnpm publishNpmPkg` or `scripts/publishNpmPkg.mjs` without an explicit
  instruction.
