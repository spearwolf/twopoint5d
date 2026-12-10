import assert from 'node:assert/strict';
import fs from 'node:fs';
import {describe, it} from 'node:test';
import {changelogReleases, githubSlug, markdownAnchors, markdownLinkTargets, markdownReferenceDefinitions} from './markdown.mjs';

describe('githubSlug', () => {
  it('drops punctuation and turns spaces into hyphens', () => {
    assert.equal(githubSlug('Atlases built at run time: `DynamicAtlas`'), 'atlases-built-at-run-time-dynamicatlas');
    assert.equal(githubSlug('Frames out of a table: `tableFrame()`'), 'frames-out-of-a-table-tableframe');
    assert.equal(githubSlug('Segments: ropes, chains, lasers'), 'segments-ropes-chains-lasers');
  });

  it('keeps letters of every script and leaves the gap of a dropped character', () => {
    assert.equal(githubSlug('Größe & Maß'), 'größe--maß');
  });
});

describe('markdownAnchors', () => {
  it('suffixes a repeated slug in document order', () => {
    const anchors = markdownAnchors('## Performance\n\ntext\n\n## Performance\n\n## Performance\n');
    assert.deepEqual([...anchors], ['performance', 'performance-1', 'performance-2']);
  });

  it('ignores headings inside backtick and tilde fences', () => {
    const anchors = markdownAnchors(
      ['# Real', '```md', '## Not a heading', '```', '~~~', '## Not a heading either', '~~~', '## After'].join('\n'),
    );
    assert.deepEqual([...anchors], ['real', 'after']);
  });

  it('closes a fence only with its own character', () => {
    const anchors = markdownAnchors(['```', '~~~', '## Hidden', '```', '## Shown'].join('\n'));
    assert.deepEqual([...anchors], ['shown']);
  });

  it('takes #NoSpace for no heading and strips a closing hash sequence', () => {
    const anchors = markdownAnchors('#NoSpace\n## Closed ##\n#######  seven\n');
    assert.deepEqual([...anchors], ['closed']);
  });

  it('finds the anchors the sprites guide is linked by', () => {
    const anchors = markdownAnchors(
      fs.readFileSync(new URL('../../packages/twopoint5d/docs/sprites.md', import.meta.url), 'utf8'),
    );
    for (const anchor of ['axis-billboards', 'nine-slice-panels', 'palette-swap-and-colour-cycling']) {
      assert.ok(anchors.has(anchor), anchor);
    }
  });
});

describe('changelogReleases', () => {
  const changelog = [
    '# Changelog',
    '',
    '## [Unreleased]',
    '- Added `NewThing`.',
    '',
    '## [0.25.0] - 2026-11-01',
    '- `Display#pixelZoom` and `display.start()`.',
    '',
    '## [0.24.0] - 2026-10-25',
    '```ts',
    'const ignored = `InFence`;',
    '```',
    '- `new Display()`.',
    '',
  ].join('\n');

  it('lists the released versions newest first, without Unreleased', () => {
    assert.deepEqual(changelogReleases(changelog).versions, ['0.25.0', '0.24.0']);
  });

  it('maps an identifier to the oldest section that names it', () => {
    const {firstMention} = changelogReleases(changelog);
    assert.equal(firstMention.get('Display'), '0.24.0');
    assert.equal(firstMention.get('NewThing'), 'unreleased');
    assert.equal(firstMention.get('pixelZoom'), '0.25.0');
    assert.equal(firstMention.has('DisplayEvent'), false);
    assert.equal(firstMention.has('InFence'), false);
  });
});

describe('markdownLinkTargets', () => {
  it('drops a code span that wraps over a line, and keeps the link beside it', () => {
    const markdown = 'Write `[x](\nmissing.md)` to link, and see [y](gone.md).\n';
    assert.deepEqual(markdownLinkTargets(markdown), ['gone.md']);
  });

  it('lets no code span reach across a blank line', () => {
    const markdown = 'A lone ` backtick.\n\nSee [y](gone.md), and another ` one.\n';
    assert.deepEqual(markdownLinkTargets(markdown), ['gone.md']);
  });

  it('reads a fence in a nested list item as CommonMark does: a link inside it is code', () => {
    const markdown = ['- a', '  - b', '', '    ~~~md', '    [inside](../src/a.ts)', '    ~~~', '', '[after](b.md)'].join('\n');
    assert.deepEqual(markdownLinkTargets(markdown), ['b.md']);
  });

  it('ends a fenced block with its list item, so a link after the item counts', () => {
    const markdown = ['- item', '', '  ```sh', '  code', '[after](c.md)'].join('\n');
    assert.deepEqual(markdownLinkTargets(markdown), ['c.md']);
  });
});

describe('markdownReferenceDefinitions', () => {
  it('returns the label of a link reference and of a footnote definition', () => {
    assert.deepEqual(markdownReferenceDefinitions('[a]: x.md'), ['a']);
    assert.deepEqual(markdownReferenceDefinitions('   [b]: https://x'), ['b']);
    assert.deepEqual(markdownReferenceDefinitions('[^1]: note'), ['^1']);
  });

  it('ignores a definition inside a fence or indented as code, and an inline link', () => {
    assert.deepEqual(markdownReferenceDefinitions('```md\n[a]: x.md\n```\n'), []);
    assert.deepEqual(markdownReferenceDefinitions('~~~\n[a]: x.md\n~~~\n'), []);
    assert.deepEqual(markdownReferenceDefinitions('    [a]: x.md'), []);
    assert.deepEqual(markdownReferenceDefinitions('see [a](x.md)'), []);
  });
});
