// The build of the library writes the agent package into `dist/` from the catalog, the guides,
// their images and the skill, through `scripts/makeAgentPackage.mjs`. Nx replays a cached build
// as long as the inputs hash the same, so this spec holds the inputs of `twopoint5d:build` to
// every file the package is made of and every script file the build runs.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {it} from 'node:test';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const nxBin = createRequire(path.join(repoRoot, 'package.json')).resolve('nx/bin/nx.js');

/** @param {string[]} pathspecs @returns {string[]} the tracked files */
const tracked = (pathspecs) =>
  execFileSync('git', ['ls-files', '-z', '--', ...pathspecs], {cwd: repoRoot, encoding: 'utf8'})
    .split('\0')
    .filter(Boolean);

const buildInputs = new Set(
  JSON.parse(
    execFileSync(process.execPath, [nxBin, 'show', 'target', 'inputs', 'twopoint5d:build', '--json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      // a spec starts no background daemon
      env: {...process.env, NX_DAEMON: 'false'},
    }),
  ).files,
);

it('every file of the catalog, the skills, the guides and their images is an input of twopoint5d:build', () => {
  const files = [
    ...tracked(['packages/twopoint5d/catalog', 'packages/twopoint5d/skills', 'packages/twopoint5d/docs/images']),
    'packages/twopoint5d/docs/guides.json',
    ...GUIDE_FILES.map((guide) => `packages/twopoint5d/docs/${guide}`),
  ];
  assert.ok(files.length > 0);
  assert.deepEqual(
    files.filter((file) => !buildInputs.has(file)),
    [],
    'the agent package is made of these files but they are no input of twopoint5d:build; widen the named input agentPackage in nx.json',
  );
});

// Limit of the resolver: single-quoted `import … from '<relative>'` and `import '<relative>'` lines.
/** @param {string} entry repo-relative @returns {string[]} the repo files it imports by relative path, transitively, the entry included */
const importedClosure = (entry) => {
  const seen = new Set();
  const visit = (/** @type {string} */ file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    for (const [, specifier = ''] of source.matchAll(/^\s*import\b(?:[^'"]*?from\s+)?'(\.{1,2}\/[^']+)'/gm)) {
      visit(path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier)));
    }
  };
  visit(entry);
  return [...seen].sort();
};

it('every script file scripts/makeAgentPackage.mjs imports is an input of twopoint5d:build', () => {
  const imported = importedClosure('scripts/makeAgentPackage.mjs');
  assert.ok(imported.length > 3, 'the import resolver found too little, so it is broken');
  assert.deepEqual(
    imported.filter((file) => !buildInputs.has(file)),
    [],
    'the build runs these files but they are no input of twopoint5d:build; add them to the named input agentPackage in nx.json',
  );
});
