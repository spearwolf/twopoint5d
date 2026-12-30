// `checkDocSnippets.mjs` reads every tracked `*.md` the working tree holds, `project.json`
// names them by directory, and this spec takes the same list as the script and holds it
// against the inputs: a tracked Markdown file that
// falls outside those globs could turn its `ts check` block red without invalidating
// the typecheck target's cache.

import assert from 'node:assert/strict';
import path from 'node:path';
import {it} from 'node:test';
import {targetInputs} from '../nxInputs/targetInputs.mjs';
import {trackedMarkdownFiles} from './trackedMarkdownFiles.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

it('every tracked Markdown file is an input of twopoint5d-testing:typecheck', () => {
  const tracked = trackedMarkdownFiles(repoRoot);
  const inputs = new Set(targetInputs('twopoint5d-testing:typecheck'));
  assert.deepEqual(
    tracked.filter((file) => !inputs.has(file)),
    [],
    'these tracked Markdown files are no input of twopoint5d-testing:typecheck, so a `ts check` block in them could turn red without invalidating the cache; add a glob for them to the typecheck inputs in packages/twopoint5d-testing/project.json',
  );
});
