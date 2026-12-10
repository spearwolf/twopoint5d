// The coverage run holds every module of the library to thresholds of its own
// (packages/twopoint5d/vite.config.ts), so that a module that loses tests does not hide behind
// the others in the global percentage. The list is kept by hand, and this spec holds it to the
// directories under packages/twopoint5d/src/.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {pathToFileURL} from 'node:url';

const libraryRoot = path.resolve(import.meta.dirname, '../../packages/twopoint5d');

// Node strips the types of the .ts config itself
/** @type {{test: {coverage: {thresholds: Record<string, unknown>, exclude: string[]}}}} */
const config = (await import(pathToFileURL(path.join(libraryRoot, 'vite.config.ts')).href)).default;
const {thresholds, exclude} = config.test.coverage;

const modules = fs
  .readdirSync(path.join(libraryRoot, 'src'), {withFileTypes: true})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe('coverage thresholds of the library', () => {
  it('hold every module under src/, or leave it out of the measurement', () => {
    const missing = modules.filter((name) => !(`src/${name}/**` in thresholds) && !exclude.includes(`src/${name}/**`));
    assert.deepEqual(
      missing,
      [],
      `no threshold for: ${missing.join(', ')}. Add one to packages/twopoint5d/vite.config.ts on the level measured, ` +
        'rounded down minus two, as the comment above the list says — or take the directory out of the measurement',
    );
  });

  it('name only directories that exist under src/', () => {
    const orphaned = Object.keys(thresholds).filter((key) => {
      const name = /^src\/([^/*]+)\/\*\*$/.exec(key)?.[1];
      return name !== undefined && !modules.includes(name);
    });
    assert.deepEqual(orphaned, [], `thresholds for directories that are not there: ${orphaned.join(', ')}`);
  });
});
