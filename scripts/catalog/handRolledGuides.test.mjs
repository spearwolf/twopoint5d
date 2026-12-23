// The handRolled patterns of the catalog held to the guides and the skill: code they recommend is no
// hand-roll, so no pattern of the catalog may hit a line of a code block in `packages/twopoint5d/docs/`
// or `packages/twopoint5d/skills/using-twopoint5d/`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {findHandRolled, patternsOf} from '../briefingEval/findHandRolled.mjs';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {markdownLines} from '../shared/markdownFences.mjs';
import {catalogDir, readCatalog} from './readCatalog.mjs';

const packageDir = path.resolve(catalogDir, '..');
const SKILL = 'skills/using-twopoint5d';
const CODE_LANGUAGE = /^(ts|tsx|typescript|js|jsx|javascript|html)\b/;

/** @param {string} markdown @returns {string} the code blocks alone, every other line emptied, so a hit keeps its line */
function codeOnly(markdown) {
  return markdownLines(markdown.split('\n'))
    .map(({text, kind, block}) => (kind === 'code' && CODE_LANGUAGE.test(block?.info.trim() ?? '') ? text : ''))
    .join('\n');
}

it('no hand-rolled pattern of the catalog hits the code the guides and the skill recommend', () => {
  const patterns = patternsOf(readCatalog(catalogDir).entries);
  assert.ok(patterns.length > 0);
  const skillFiles = fs
    .readdirSync(path.join(packageDir, SKILL), {recursive: true, encoding: 'utf8'})
    .filter((name) => name.endsWith('.md'))
    .map((name) => `${SKILL}/${name.split(path.sep).join('/')}`);
  const sources = [...GUIDE_FILES.map((guide) => `docs/${guide}`), ...skillFiles].map((file) => ({
    file,
    text: codeOnly(fs.readFileSync(path.join(packageDir, file), 'utf8')),
  }));
  for (const dir of ['docs/', `${SKILL}/`]) {
    assert.ok(
      sources.some(({file, text}) => file.startsWith(dir) && text.includes('new Display(')),
      `the code blocks of ${dir} were not found`,
    );
  }
  assert.deepEqual(
    findHandRolled(sources, patterns).map(({file, line, entry}) => `${file}:${line} ${entry}`),
    [],
    'narrow the handRolled pattern of the entry, so that it leaves the recommended code alone, or move that code onto the feature',
  );
});
