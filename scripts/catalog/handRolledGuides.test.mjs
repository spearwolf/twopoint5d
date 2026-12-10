// The handRolled patterns of the catalog held to the guides: code a guide recommends is no hand-roll,
// so no pattern of the catalog may hit a line of a code block in `packages/twopoint5d/docs/`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {findHandRolled, patternsOf} from '../briefingEval/findHandRolled.mjs';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {markdownLines} from '../shared/markdownFences.mjs';
import {catalogDir, readCatalog} from './readCatalog.mjs';

const docsDir = path.resolve(catalogDir, '../docs');
const CODE_LANGUAGE = /^(ts|tsx|typescript|js|jsx|javascript|html)\b/;

/** @param {string} markdown @returns {string} the code blocks alone, every other line emptied, so a hit keeps its line */
function codeOnly(markdown) {
  return markdownLines(markdown.split('\n'))
    .map(({text, kind, block}) => (kind === 'code' && CODE_LANGUAGE.test(block?.info.trim() ?? '') ? text : ''))
    .join('\n');
}

it('no hand-rolled pattern of the catalog hits the code the guides recommend', () => {
  const patterns = patternsOf(readCatalog(catalogDir).entries);
  assert.ok(patterns.length > 0);
  const sources = GUIDE_FILES.map((guide) => ({
    file: `docs/${guide}`,
    text: codeOnly(fs.readFileSync(path.join(docsDir, guide), 'utf8')),
  }));
  assert.ok(
    sources.some(({text}) => text.includes('new Display(')),
    'the code blocks were not found',
  );
  assert.deepEqual(
    findHandRolled(sources, patterns).map(({file, line, entry}) => `${file}:${line} ${entry}`),
    [],
    'narrow the handRolled pattern of the entry, so that it leaves the code the guide recommends alone',
  );
});
