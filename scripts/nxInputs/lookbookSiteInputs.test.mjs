// The site in `apps/lookbook` renders the guides of `packages/twopoint5d/docs/` under /docs/, the
// feature catalog of `packages/twopoint5d/catalog/` under /atlas/ and `packages/twopoint5d/CHANGELOG.md`
// at /changelog/, all read at build time from outside the app. Nx replays a cached build and type check as long as their inputs hash
// the same, so this spec holds those inputs to the changelog and to every file git tracks in the two
// directories (the proposals left out, which the site does not render): a changed guide or entry
// builds the site again. It holds the same for the files the modules and pages of the app import, and
// fails on an import of a text of the library from its dist/. The specs of the app read the data
// files of its assets from disk, so the inputs of `test` and `coverage` hold those too.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {it} from 'node:test';
import {targetInputs} from './targetInputs.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');

const tracked = execFileSync(
  'git',
  [
    'ls-files',
    '-z',
    '--',
    'packages/twopoint5d/docs',
    'packages/twopoint5d/catalog',
    'packages/twopoint5d/CHANGELOG.md',
    ':!packages/twopoint5d/docs/proposals',
  ],
  {cwd: repoRoot, encoding: 'utf8'},
)
  .split('\0')
  .filter(Boolean);

for (const target of ['build', 'typecheck']) {
  it(`every tracked file of the guides and the catalog, and the changelog, is an input of lookbook:${target}`, () => {
    const inputs = new Set(targetInputs(`lookbook:${target}`));
    assert.deepEqual(
      tracked.filter((file) => !inputs.has(file)),
      [],
      `these files are read by the site but are no input of lookbook:${target}, so a change to them leaves an old site in the Nx cache; widen the inputs of the target in apps/lookbook/project.json`,
    );
  });
}

// The URL contract of the site (`apps/lookbook/src/site/urlContractIntegration.ts`) reads the
// README and the changelog the library publishes, for the site URLs they link to; the rest of what it reads of the
// library is its dist/, which reaches the build through `dependentTasksOutputFiles`.
it('the README and the changelog the URL contract reads are inputs of lookbook:build', () => {
  const inputs = new Set(targetInputs('lookbook:build'));
  for (const file of ['README-pkg.md', 'CHANGELOG.md']) {
    assert.ok(
      inputs.has(`packages/twopoint5d/${file}`),
      `the URL contract reads packages/twopoint5d/${file}, but it is no input of lookbook:build, so a new link in it leaves an old verdict in the Nx cache; add it to the inputs of the target in apps/lookbook/project.json`,
    );
  }
});

// The modules in `src/site/` and their specs import the guide list, the catalog vocabulary, the README of
// the package and the Markdown fence reader from outside the app. The specs of the app replay from the Nx cache as long as
// their inputs hash the same, so each of these files has to be an input of `test` and `coverage`
// too.
const appDir = path.join(repoRoot, 'apps/lookbook');
const siteDir = path.join(appDir, 'src/site');

// Limit of the resolver: it reads single-quoted `import … from` lines only (biome enforces single quotes).
/**
 * @param {string[]} files absolute paths of modules and pages of the app
 * @returns {string[]} workspace-relative files outside the app that they import
 */
const importedFromOutsideTheApp = (files) => {
  const found = new Set();
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const [, specifier = ''] of source.matchAll(/^\s*import\b[^'"]*?from\s+'(\.{1,2}\/[^']+)'/gm)) {
      const resolved = path.resolve(path.dirname(file), specifier.replace(/\?raw$/, ''));
      if (!resolved.startsWith(appDir + path.sep)) found.add(path.relative(repoRoot, resolved).split(path.sep).join('/'));
    }
  }
  return [...found].sort();
};

/** @param {string} dir @param {RegExp} pattern @param {boolean} [recursive] @returns {string[]} absolute paths */
const filesIn = (dir, pattern, recursive = false) =>
  fs
    .readdirSync(dir, {recursive, encoding: 'utf8'})
    .filter((file) => pattern.test(file))
    .map((file) => path.join(dir, file));

const LIBRARY_DIST = 'packages/twopoint5d/dist/';
const importedByTheSite = importedFromOutsideTheApp(filesIn(path.join(appDir, 'src'), /(?<!\.spec)\.(ts|astro)$/, true));

// The dist/ of the library is as old as its last build, and the dev server builds it only once, as it
// starts: a text read from there is a second copy that lags behind its source. The manifest is the
// exception, because only its built form has the peer ranges resolved. A file read by its path goes
// unseen here, and one module reads the Markdown files of dist/ that way on purpose: the URL contract
// holds the links of the package as it ships.
it('no module or page of the site imports a text of the library from its dist/', () => {
  assert.ok(importedByTheSite.length > 0, 'the import resolver found nothing, so it is broken');
  assert.deepEqual(
    importedByTheSite.filter((file) => file.startsWith(LIBRARY_DIST) && file !== `${LIBRARY_DIST}package.json`),
    [],
    'read these from their source in packages/twopoint5d/',
  );
});

for (const target of ['build', 'typecheck']) {
  it(`every source file the site imports from outside the app is an input of lookbook:${target}`, () => {
    const inputs = new Set(targetInputs(`lookbook:${target}`));
    assert.deepEqual(
      importedByTheSite.filter((file) => !file.startsWith(LIBRARY_DIST) && !inputs.has(file)),
      [],
      `a change to these files leaves an old site in the Nx cache; add them to the inputs of the target in apps/lookbook/project.json`,
    );
  });
}

for (const target of ['test', 'coverage']) {
  it(`every file the site modules import from outside the app is an input of lookbook:${target}`, () => {
    const imported = importedFromOutsideTheApp(filesIn(siteDir, /\.ts$/));
    assert.ok(imported.length > 0, 'the import resolver found nothing, so it is broken');
    const inputs = new Set(targetInputs(`lookbook:${target}`));
    assert.deepEqual(
      imported.filter((file) => !inputs.has(file)),
      [],
      `the specs read these files but they are no input of lookbook:${target}, so a change to them replays an old spec run from the Nx cache; add them to the inputs of the target in apps/lookbook/project.json`,
    );
  });
}

// Specs of the demos and of the landing page read atlases, layouts and bitmap fonts under
// `public/assets/` with `readFileSync()`, which no import names.
const assetData = execFileSync('git', ['ls-files', '-z', '--', 'apps/lookbook/public/assets'], {
  cwd: repoRoot,
  encoding: 'utf8',
})
  .split('\0')
  .filter((file) => /\.(json|fnt)$/.test(file));

for (const target of ['test', 'coverage']) {
  it(`every data file of the assets is an input of lookbook:${target}`, () => {
    assert.ok(assetData.length > 0);
    const inputs = new Set(targetInputs(`lookbook:${target}`));
    assert.deepEqual(
      assetData.filter((file) => !inputs.has(file)),
      [],
      `specs read these files but they are no input of lookbook:${target}, so a change to them replays an old spec run from the Nx cache; widen the inputs of the target in apps/lookbook/project.json`,
    );
  });
}
