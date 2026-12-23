// What the site tells a human to hand to an agent, once: the front page and /agents/ show the same
// words. The commands are those of packages/twopoint5d/README-pkg.md, "For coding agents".

export const INSTALL = 'npm install @spearwolf/twopoint5d three @spearwolf/eventize @spearwolf/signalize';

export const LINK_SKILL = [
  'mkdir -p .claude/skills',
  'ln -s ../../node_modules/@spearwolf/twopoint5d/skills/using-twopoint5d .claude/skills/using-twopoint5d',
].join('\n');

/** @param site the origin of the site */
export const prompt = (site: URL): string =>
  [
    `Read ${new URL('llms.txt', site).href} first.`,
    'Then build me a platformer out of hero.aseprite and level.png with @spearwolf/twopoint5d and three.js.',
    'Before you write a loader, a shader or a frame loop of your own: check whether the library ships it.',
  ].join('\n');
