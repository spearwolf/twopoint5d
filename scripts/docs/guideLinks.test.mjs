import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {checkGuideLinks} from './guideLinks.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const docsDir = path.join(repoRoot, 'packages/twopoint5d/docs');

/** @param {[string, string][]} files @param {string[]} [existing] repo-relative paths that exist */
const check = (files, existing = []) =>
  checkGuideLinks({guides: new Map(files), exists: (/** @type {string} */ file) => existing.includes(file)});

describe('checkGuideLinks()', () => {
  it('refuses a reference-style link', () => {
    assert.deepEqual(check([['a.md', '# A\n\nSee [b][r].\n\n[r]: b.md\n']]), ['a.md: reference-style link [r], write it inline']);
  });

  it("accepts an in-page anchor, a link to another guide's heading, a file under ../src/, an image and an absolute URL", () => {
    const a = [
      '# A',
      '',
      '## Here',
      '',
      'See [here](#here), [b](b.md#there), [b](b.md), [the pool](../src/pool.ts),',
      '[the readme](../src/vertex-objects/README.md#growing-a-pool), ![a figure](images/a/figure.svg)',
      'and [three.js](https://threejs.org/).',
    ].join('\n');
    const b = '# B\n\n## There\n';
    assert.deepEqual(
      check(
        [
          ['a.md', a],
          ['b.md', b],
        ],
        [
          'packages/twopoint5d/src/pool.ts',
          'packages/twopoint5d/src/vertex-objects/README.md',
          'packages/twopoint5d/docs/images/a/figure.svg',
        ],
      ),
      [],
    );
  });

  it('reports an in-page anchor the guide has no heading for', () => {
    assert.deepEqual(check([['a.md', '# A\n\nSee [it](#nowhere).\n']]), ['a.md: #nowhere has no such heading']);
  });

  it('reports a link to a heading another guide does not have', () => {
    assert.deepEqual(
      check([
        ['a.md', '# A\n\nSee [b](b.md#nowhere).\n'],
        ['b.md', '# B\n'],
      ]),
      ['a.md: b.md#nowhere has no such heading'],
    );
  });

  it('reports a relative target that does not exist', () => {
    assert.deepEqual(check([['a.md', '# A\n\nSee [it](../src/gone.ts).\n']]), ['a.md: ../src/gone.ts does not exist']);
  });

  it('reports a Markdown file that is no guide and lies outside ../src/', () => {
    assert.deepEqual(check([['a.md', '# A\n\nSee [it](architecture.md).\n']], ['packages/twopoint5d/docs/architecture.md']), [
      'a.md: architecture.md is no guide; the site renders the guides only',
    ]);
  });

  it('skips links inside code spans and fenced blocks', () => {
    const a = ['# A', '', 'Write `[x](#nowhere)` like this:', '', '```md', '[y](gone.md)', '```'].join('\n');
    assert.deepEqual(check([['a.md', a]]), []);
  });
});

it('holds the guides of packages/twopoint5d/docs to their links', () => {
  const guides = new Map(
    GUIDE_FILES.map((file) => /** @type {[string, string]} */ ([file, fs.readFileSync(path.join(docsDir, file), 'utf8')])),
  );
  const offences = checkGuideLinks({guides, exists: (/** @type {string} */ file) => fs.existsSync(path.join(repoRoot, file))});
  assert.deepEqual(offences, [], 'fix the link in the guide; the site renders these guides at /docs/<guide>/');
});
