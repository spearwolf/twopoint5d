// The coverage run of the lookbook measures the modules `coverage.include` names one by one
// (apps/lookbook/vitest.config.ts), so a module left out of the list loses its tests without a red
// gate. This spec holds the list to the specs that stand beside a module of the same name.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {describe, it} from 'node:test';
import {pathToFileURL} from 'node:url';

const lookbookRoot = path.resolve(import.meta.dirname, '../../apps/lookbook');

// Node strips the types of the .ts config itself
/** @type {{test: {coverage: {include: string[]}}}} */
const config = (await import(pathToFileURL(path.join(lookbookRoot, 'vitest.config.ts')).href)).default;
const {include} = config.test.coverage;

// the list of git and not the file system: it tells `leaves.ts` from `Leaves.ts` on every platform
const tracked = new Set(
  execFileSync('git', ['ls-files', '-z', '--', 'src'], {cwd: lookbookRoot, encoding: 'utf8'}).split('\0').filter(Boolean),
);

describe('coverage list of the lookbook', () => {
  it('names every module that has a spec of its own name beside it', () => {
    const modules = [...tracked]
      .filter((file) => file.endsWith('.spec.ts'))
      .map((file) => file.replace(/\.spec\.ts$/, '.ts'))
      .filter((file) => tracked.has(file));
    assert.ok(modules.length > 0, 'no spec beside a module found, so this spec is broken');
    assert.deepEqual(
      modules.filter((file) => !include.includes(file)),
      [],
      'these modules have a spec but are not measured: add them to coverage.include in apps/lookbook/vitest.config.ts',
    );
  });

  it('names only tracked files', () => {
    assert.deepEqual(
      include.filter((file) => !tracked.has(file)),
      [],
      'coverage.include names files that git does not track',
    );
  });
});
