// The whole page of an open world stands twice, in the guide and in the recipe of the skill, since the skill is installed as
// a folder of its own and an agent reads it without the guide. A change to one is a change to both.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

/** @param {string} file @param {string} heading the first `ts check` block below it, without its fences */
const pageBelow = (file, heading) => {
  const text = fs.readFileSync(fileURLToPath(new URL(`../../packages/twopoint5d/${file}`, import.meta.url)), 'utf8');
  const [, below] = text.split(`\n${heading}\n`);
  assert.ok(below, `${file} has the heading "${heading}"`);
  const page = /^```ts check\n(.*?)^```$/ms.exec(below)?.[1];
  assert.ok(page, `${file} has a block marked "ts check" below "${heading}"`);
  return page;
};

test('the whole page of an open world is the same in the guide and in the skill', () => {
  const guide = pageBelow('docs/open-world.md', '## A whole page');
  const skill = fs.readFileSync(
    fileURLToPath(new URL('../../packages/twopoint5d/skills/using-twopoint5d/references/recipes.md', import.meta.url)),
    'utf8',
  );
  const copy = [...skill.matchAll(/^```ts check\n(.*?)^```$/gms)]
    .map(([, block]) => block)
    .find((block) => block?.includes('new TerrainMesh('));
  assert.equal(copy, guide);
});
