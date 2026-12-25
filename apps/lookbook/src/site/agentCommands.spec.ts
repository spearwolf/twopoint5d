import {describe, expect, it} from 'vitest';
import readme from '../../../../packages/twopoint5d/README-pkg.md?raw';
import {INSTALL, LINK_SKILL} from './agentCommands.js';

describe('agentCommands', () => {
  it.each([
    ['INSTALL', INSTALL],
    ['LINK_SKILL', LINK_SKILL],
  ])('%s is a command block of the README the package ships', (_, command) => {
    expect(readme).toContain(`\`\`\`sh\n${command}\n\`\`\``);
  });
});
