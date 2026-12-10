import {describe, expect, it} from 'vitest';
import {llmsTxt} from './llmsTxt.js';

const capabilities = `# Capabilities of @spearwolf/twopoint5d

Version 1.0.0.

## I have …

### Single image

- [A thing](https://twopoint5d.dev/atlas/a/b/) · \`catalog/a/b.md\` · \`B\`
- [A new thing](https://twopoint5d.dev/atlas/a/c/) · \`catalog/a/c.md\` · \`C\` · *unreleased*

## By topic
`;

const output = llmsTxt({
  summary: 'A summary of the library',
  capabilities,
  guides: [
    {id: 'sprites', title: 'Sprites'},
    {id: 'text', title: 'Text'},
  ],
  site: new URL('https://twopoint5d.dev'),
});

describe('llmsTxt()', () => {
  it('starts with the title and the summary', () => {
    const lines = output.split('\n');
    expect(lines[0]).toBe('# twopoint5d');
    expect(lines[2]).toMatch(/^> A summary of the library$/);
    expect(output).toContain('npm install @spearwolf/twopoint5d');
    expect(output).toContain('a feature set for an existing three.js project');
  });

  it('lists every guide with its URL', () => {
    expect(output).toContain(
      '## Docs\n\n- [Sprites](https://twopoint5d.dev/docs/sprites/)\n- [Text](https://twopoint5d.dev/docs/text/)',
    );
    expect(output).toContain('## Atlas\n\n- [The atlas](https://twopoint5d.dev/atlas/)');
  });

  it('drops the H1 of the map and demotes its headings', () => {
    expect(output).not.toContain('# Capabilities of');
    expect(output).toContain('## Capabilities\n');
    expect(output).toContain('\n### I have …\n');
    expect(output).toContain('\n#### Single image\n');
    expect(output).toContain('\n### By topic\n');
  });

  it('keeps the lines of a fenced block in a description as they are, a tilde fence included', () => {
    const text = llmsTxt({
      summary: 'A summary of the library',
      capabilities: `# Capabilities of @spearwolf/twopoint5d

## I have …

### Single image

A description with a block:

~~~sh
# a comment in the block
## not a heading either
~~~

- [A thing](https://twopoint5d.dev/atlas/a/b/) · \`catalog/a/b.md\` · \`B\`
`,
      guides: [],
      site: new URL('https://twopoint5d.dev'),
    });
    expect(text).toContain('\n~~~sh\n# a comment in the block\n## not a heading either\n~~~\n');
    expect(text).toContain('\n#### Single image\n');
  });

  it('keeps the unreleased marks', () => {
    expect(output).toContain('`C` · *unreleased*');
  });
});
