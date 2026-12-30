// The browser tests load images and atlases from the repo by URL, the lookbook's among them, and Nx
// replays a cached result of `twopoint5d-testing:test` and `:quick` as long as their inputs hash the
// same. This spec holds those inputs to the files the tests name.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {targetInputs} from './targetInputs.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

/** @param {string[]} pathspecs @returns {string[]} the tracked files */
const tracked = (pathspecs) =>
  execFileSync('git', ['ls-files', '-z', '--', ...pathspecs], {cwd: repoRoot, encoding: 'utf8'})
    .split('\0')
    .filter(Boolean);

// Limit of the resolver: it reads single-quoted and template strings of one line, and fills in only
// what the same file declares as `const NAME = <string>`. A URL put together in another way — with `+`,
// from a parameter or from a constant of another module — goes unseen.
/** @param {string} source @returns {string[]} the repo-relative files the strings of a test name */
const assetsNamedIn = (source) => {
  /** @type {Map<string, string>} */
  const constants = new Map();
  /** @param {string} text @returns {string} */
  const fill = (text) => text.replace(/\$\{(\w+)\}/g, (whole, name) => constants.get(name) ?? whole);
  for (const [, name = '', quoted, template] of source.matchAll(/\bconst (\w+) = (?:'([^'\n]*)'|`([^`\n]*)`)/g)) {
    constants.set(name, fill(quoted ?? template ?? ''));
  }
  return [...source.matchAll(/'([^'\n]*)'|`([^`\n]*)`/g)]
    .map(([, quoted, template]) => fill(quoted ?? template ?? ''))
    .filter((url) => /^\/(apps|packages)\/[^$]*\.\w+$/.test(url))
    .map((url) => url.slice(1));
};

const found = [
  ...new Set(
    tracked(['packages/twopoint5d-testing/test'])
      .filter((file) => file.endsWith('.js'))
      .flatMap((file) => assetsNamedIn(fs.readFileSync(path.join(repoRoot, file), 'utf8'))),
  ),
].sort();

it('every file a browser test names is tracked', () => {
  assert.ok(found.length > 0, 'the resolver found nothing, so it is broken');
  const files = new Set(tracked(['apps', 'packages']));
  assert.deepEqual(
    found.filter((file) => !files.has(file)),
    [],
  );
});

for (const target of ['test', 'quick']) {
  it(`every file a browser test names is an input of twopoint5d-testing:${target}`, () => {
    assert.ok(found.length > 0, 'the resolver found nothing, so it is broken');
    const inputs = new Set(targetInputs(`twopoint5d-testing:${target}`));
    assert.deepEqual(
      found.filter((file) => !inputs.has(file)),
      [],
      `the browser tests load these files but they are no input of twopoint5d-testing:${target}, so a change to them replays an old run from the Nx cache; add them to the inputs of the target in packages/twopoint5d-testing/project.json`,
    );
  });
}
