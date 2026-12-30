// Nx replays a cached type check as long as its inputs hash the same. This spec asks TypeScript for
// the files of every program a `typecheck` target compiles, and holds the inputs of the target to
// those among them that git tracks and to the tsconfig files it names below, not to the ones those
// inherit through `extends`.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {it} from 'node:test';
import ts from '@typescript/typescript6';
import {targetInputs} from './targetInputs.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

// the tsconfig files the script of each `typecheck` target names; `astro check` reads apps/lookbook/tsconfig.json
const PROGRAMS = {
  'twopoint5d:typecheck': ['packages/twopoint5d/tsconfig.typecheck.json'],
  'twopoint5d-testing:typecheck': ['packages/twopoint5d-testing/tsconfig.json', 'packages/twopoint5d-testing/tsconfig.node.json'],
  'lookbook:typecheck': ['apps/lookbook/tsconfig.json', 'apps/lookbook/assets-src/tsconfig.json'],
  'scripts:typecheck': ['scripts/tsconfig.json'],
};

const tracked = new Set(execFileSync('git', ['ls-files', '-z'], {cwd: repoRoot, encoding: 'utf8'}).split('\0').filter(Boolean));

/** @param {string} file @returns {string} */
const relative = (file) => path.relative(repoRoot, file).split(path.sep).join('/');

/** @param {string} tsconfig repo-relative @returns {string[]} the tsconfig and the files of its program */
const programFiles = (tsconfig) => {
  const file = path.join(repoRoot, tsconfig);
  const {config, error} = ts.readConfigFile(file, ts.sys.readFile);
  assert.equal(error, undefined, `${tsconfig} cannot be read`);
  const {fileNames, options} = ts.parseJsonConfigFileContent(config, ts.sys, path.dirname(file), undefined, file);
  assert.ok(fileNames.length > 0, `${tsconfig} names no file`);
  const program = ts.createProgram(fileNames, options);
  return [tsconfig, ...program.getSourceFiles().map((source) => relative(source.fileName))];
};

for (const [target, tsconfigs] of Object.entries(PROGRAMS)) {
  it(`every tracked file of the programs of ${target} is an input of it`, () => {
    const files = [...new Set(tsconfigs.flatMap(programFiles))].filter((file) => tracked.has(file));
    assert.ok(files.length > tsconfigs.length, 'the programs hold no tracked file, so the spec is broken');
    const inputs = new Set(targetInputs(target));
    assert.deepEqual(
      files.filter((file) => !inputs.has(file)).sort(),
      [],
      `${target} type-checks these files but they are no input of it, so a change to them replays an old verdict from the Nx cache; add them to the inputs of the target in its project.json`,
    );
  });
}
