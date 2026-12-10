import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rewritePackageLinks} from './packageLinks.mjs';

const file = 'packages/twopoint5d/docs/display.md';
const shipped = (/** @type {string} */ repoPath) => /^packages\/twopoint5d\/docs\/(textures\.md|images\/)/.test(repoPath);
const rewrite = (/** @type {string} */ markdown) => rewritePackageLinks(markdown, {file, shipped, ref: 'v9.9.9'});
const GITHUB = 'https://github.com/spearwolf/twopoint5d/blob/v9.9.9/';

test('a link to src goes to GitHub at the ref', () => {
  assert.equal(rewrite('[x](../src/display/Display.ts)'), `[x](${GITHUB}packages/twopoint5d/src/display/Display.ts)`);
});

test('the hash survives', () => {
  assert.equal(rewrite('[x](../src/a.ts#L3)'), `[x](${GITHUB}packages/twopoint5d/src/a.ts#L3)`);
});

test('a link to a shipped guide or image stays', () => {
  const markdown = '[a](textures.md#the-catalog) ![b](images/display/x.svg)';
  assert.equal(rewrite(markdown), markdown);
});

test('a URL, an anchor and a root path stay', () => {
  const markdown = '[a](https://example.com/x) [b](#here) [c](/docs/x/) [d](mailto:a@b.c)';
  assert.equal(rewrite(markdown), markdown);
});

test('a link in a fenced block or a code span stays', () => {
  const markdown = '```md\n[a](../src/a.ts)\n```\n`[b](../src/b.ts)` and `[c](\n../src/c.ts)`\n[d](../src/d.ts)\n';
  assert.equal(
    rewrite(markdown),
    `\`\`\`md\n[a](../src/a.ts)\n\`\`\`\n\`[b](../src/b.ts)\` and \`[c](\n../src/c.ts)\`\n[d](${GITHUB}packages/twopoint5d/src/d.ts)\n`,
  );
});

test('a link in a fenced block of a nested list item stays', () => {
  const markdown = '- a\n  - b\n\n    ~~~md\n    [x](../src/a.ts)\n    ~~~\n';
  assert.equal(rewrite(markdown), markdown);
});

test('a title survives', () => {
  assert.equal(rewrite('[x](../src/a.ts "The title")'), `[x](${GITHUB}packages/twopoint5d/src/a.ts "The title")`);
});

test('a target outside the repository throws', () => {
  assert.throws(
    () => rewrite('[x](../../../../etc/passwd)'),
    new Error(`rewritePackageLinks: ../../../../etc/passwd in ${file} points outside the repository`),
  );
});
