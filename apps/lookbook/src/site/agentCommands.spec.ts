import {describe, expect, it} from 'vitest';
import readme from '../../../../packages/twopoint5d/README-pkg.md?raw';
import repoReadme from '../../../../README.md?raw';
import skill from '../../../../packages/twopoint5d/skills/using-twopoint5d/SKILL.md?raw';
import workspace from '../../../../pnpm-workspace.yaml?raw';
import {INSTALL, LINK_SKILL, SYNC_SKILL} from './agentCommands.js';

describe('agentCommands', () => {
  it.each([
    ['INSTALL', INSTALL],
    ['SYNC_SKILL', SYNC_SKILL],
    ['LINK_SKILL', LINK_SKILL],
  ])('%s is a command block of the README the package ships', (_, command) => {
    expect(readme).toContain(`\`\`\`sh\n${command}\n\`\`\``);
  });

  it('INSTALL stands in the README of the repo and in the skill', () => {
    expect(repoReadme).toContain(INSTALL);
    expect(skill).toContain(INSTALL);
  });

  it('INSTALL names the minor of three.js the library has as its peer', () => {
    const minor = /^ {2}three: ~(0\.\d+)\.\d+$/m.exec(workspace)?.[1];
    expect(minor).toBeDefined();
    expect(INSTALL).toContain(` three@${minor} `);
  });
});
