import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {checkGuideTables} from './guideTables.mjs';

const docsDir = path.resolve(import.meta.dirname, '../../packages/twopoint5d/docs');

describe('checkGuideTables()', () => {
  it('reports a code span in a table row that holds an unescaped |', () => {
    const a = ['# A', '', '| key | value |', '| --- | --- |', "| `plane` | `'xy|bottom-left'` |"].join('\n');
    assert.deepEqual(checkGuideTables(new Map([['a.md', a]])), [
      "a.md: `'xy|bottom-left'` splits its table cell at the |; write \\| in it",
    ]);
  });

  it("accepts an escaped \\| in a table, a | in a code span outside a table, and a fenced block's rows", () => {
    const a = [
      '# A',
      '',
      '| key | value |',
      '| --- | --- |',
      "| `plane` | `'xy\\|bottom-left'` |",
      '',
      "Outside a table `'xy|top-left'` is a code span like any other.",
      '',
      '```md',
      '| `a|b` |',
      '```',
    ].join('\n');
    assert.deepEqual(checkGuideTables(new Map([['a.md', a]])), []);
  });
});

it('holds the tables of the guides of packages/twopoint5d/docs to their cells', () => {
  const guides = new Map(
    GUIDE_FILES.map((file) => /** @type {[string, string]} */ ([file, fs.readFileSync(path.join(docsDir, file), 'utf8')])),
  );
  assert.deepEqual(
    checkGuideTables(guides),
    [],
    'escape the | as \\| inside the code span; the site and GitHub split the cell otherwise',
  );
});
