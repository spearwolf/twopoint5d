// The patterns of `twopoint5d check` held to the guides: code a guide recommends is no hand-roll,
// so no pattern of the catalog may hit a line of a code block in `packages/twopoint5d/docs/`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {findHandRolled} from '../agentPackage/handRolledCheck.mjs';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {catalogDir, readCatalog} from './readCatalog.mjs';

const docsDir = path.resolve(catalogDir, '../docs');
const CODE_FENCE = /^\s*```(ts|tsx|typescript|js|jsx|javascript|html)\b/;

/** @param {string} markdown @returns {string} the code blocks alone, every other line emptied, so a hit keeps its line */
function codeOnly(markdown) {
  let inCode = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (inCode && /^\s*```\s*$/.test(line)) inCode = false;
      else if (!inCode && CODE_FENCE.test(line)) inCode = true;
      else if (inCode) return line;
      return '';
    })
    .join('\n');
}

it('no hand-rolled pattern of the catalog hits the code the guides recommend', () => {
  const patterns = readCatalog(catalogDir).entries.flatMap(({file, data}) => {
    const {title, handRolled = []} = /** @type {{title: string, handRolled?: {pattern: string, says: string}[]}} */ (data);
    return handRolled.map(({pattern, says}) => ({entry: file, title, pattern, says}));
  });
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
