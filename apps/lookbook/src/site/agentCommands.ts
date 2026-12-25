// The commands of /agents/, which sets a project up for an agent: those of packages/twopoint5d/README-pkg.md, "For coding agents".

/** `three` in the one minor this release goes with: without it npm refuses a project on a newer one. */
export const INSTALL = 'npm install @spearwolf/twopoint5d three@0.188 @spearwolf/eventize @spearwolf/signalize';

/** Links the skill of the package where Claude Code and Codex look for one, on every system. */
export const SYNC_SKILL = "npx skills sync --include '@spearwolf/twopoint5d' -a claude-code codex -y";

/** The same by hand, for Claude Code on macOS and Linux. */
export const LINK_SKILL = [
  'mkdir -p .claude/skills',
  'ln -s ../../node_modules/@spearwolf/twopoint5d/skills/using-twopoint5d .claude/skills/using-twopoint5d',
].join('\n');
