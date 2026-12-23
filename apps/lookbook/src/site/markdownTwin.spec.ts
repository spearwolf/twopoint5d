import {describe, expect, it} from 'vitest';
import {entryMarkdown, twinMarkdown, twinPath} from './markdownTwin.js';

const site = new URL('https://example.org');

describe('twinPath()', () => {
  it('puts .md in place of the last slash, before an anchor', () => {
    expect(twinPath('/docs/sprites/')).toBe('/docs/sprites.md');
    expect(twinPath('/atlas/sprites/impostors/#good-for')).toBe('/atlas/sprites/impostors.md#good-for');
  });
});

describe('twinMarkdown()', () => {
  it('leads a link to a guide or an entry to its twin, absolute', () => {
    expect(twinMarkdown('see [text](text.md#bitmap-fonts)', 'docs/sprites.md', site)).toBe(
      'see [text](https://example.org/docs/text.md#bitmap-fonts)',
    );
    expect(twinMarkdown('[tint](tint.md)', 'catalog/sprite-features/fade.md', site)).toBe(
      '[tint](https://example.org/atlas/sprite-features/tint.md)',
    );
  });

  it('leads a link to any other file to GitHub, and leaves anchors, foreign URLs and code alone', () => {
    expect(twinMarkdown('[s](../src/index.ts)', 'docs/sprites.md', site)).toMatch(
      /^\[s\]\(https:\/\/github\.com\/.*src\/index\.ts\)$/,
    );
    const same = '[a](#here) [b](https://three.org/) `[c](text.md)`\n\n```ts\n// [d](text.md)\n```\n';
    expect(twinMarkdown(same, 'docs/sprites.md', site)).toBe(same);
  });
});

describe('entryMarkdown()', () => {
  it('writes the title, the exports and what the page shows beside the text', () => {
    const text = entryMarkdown(
      {
        id: 'sprites/feature-sprites',
        body: '\nMany sprites, one draw call.\n\n## Good for\n\n- crowds\n',
        data: {
          title: 'FeatureSprites',
          since: '0.20.0',
          exports: ['FeatureSprites'],
          guide: ['sprites.md#featuresprites'],
          combinesWith: [{id: 'tint', why: 'a colour each'}],
        },
      },
      (id) => `sprite-features/${id}`,
      site,
    );
    expect(text).toContain('# FeatureSprites\n\nSince: 0.20.0. Exports: `FeatureSprites`.\n\nMany sprites, one draw call.');
    expect(text).toContain('- [tint](https://example.org/atlas/sprite-features/tint.md): a colour each');
    expect(text).toContain('- [sprites.md#featuresprites](https://example.org/docs/sprites.md#featuresprites)');
    expect(text).not.toContain('## Variants');
  });
});
