// The tests and type checks that run against the built library read no more of it than its compiled
// code, the manifest beside that code and the manifest of `packages/twopoint5d/`, whose `exports` lead
// a workspace package to that code. The rest of its dist/ is the agent package, which only the build
// of the site reads. This spec holds the inputs of these targets to exactly that: a file missing from
// them replays an old verdict from the Nx cache, one too many starts the browser suite for a changed
// guide.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {resolvedInputs} from './targetInputs.mjs';

const LIBRARY = 'packages/twopoint5d';
const DIST = `${LIBRARY}/dist`;
const distDir = path.resolve(import.meta.dirname, '../..', DIST);

// Nx lists the outputs of a build only once they are there
assert.ok(fs.existsSync(distDir), `${DIST}/ is missing, build the library before this spec (pnpm build:twopoint5d)`);

const built = fs
  .readdirSync(distDir, {recursive: true, withFileTypes: true})
  .filter((entry) => entry.isFile())
  .map((entry) => `${DIST}/${path.relative(distDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')}`)
  .sort();
const code = built.filter((file) => file === `${DIST}/package.json` || file.startsWith(`${DIST}/lib/`));

for (const target of [
  'twopoint5d-testing:test',
  'twopoint5d-testing:quick',
  'twopoint5d-testing:typecheck',
  'lookbook:test',
  'lookbook:coverage',
  'lookbook:typecheck',
]) {
  it(`the code and the manifests of the library, and nothing else of its dist/, are inputs of ${target}`, () => {
    assert.ok(code.length > 1 && code.length < built.length, 'dist/ holds no code or no agent package, so the spec is broken');
    const {files, depOutputs = []} = resolvedInputs(target);
    const inputs = new Set([...files, ...depOutputs]);
    assert.deepEqual(
      [`${LIBRARY}/package.json`, ...code].filter((file) => !inputs.has(file)),
      [],
      `${target} runs against these files but they are no input of it, so a change to them replays an old verdict from the Nx cache; widen the named input builtLibrary in nx.json`,
    );
    assert.deepEqual(
      depOutputs.filter((file) => !code.includes(file)),
      [],
      `${target} reads none of these files, so a change to them runs it for nothing; take the library through the named input builtLibrary in nx.json`,
    );
  });
}

// The URL contract of the site reads the Markdown files of the agent package.
it('the whole dist/ of the library is an input of lookbook:build', () => {
  const inputs = new Set(resolvedInputs('lookbook:build').depOutputs);
  assert.deepEqual(
    built.filter((file) => !inputs.has(file)),
    [],
  );
});
