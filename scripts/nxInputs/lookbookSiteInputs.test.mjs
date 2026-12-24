// The site in `apps/lookbook` renders the guides of `packages/twopoint5d/docs/` under /docs/, the
// feature catalog of `packages/twopoint5d/catalog/` under /atlas/ and `packages/twopoint5d/CHANGELOG.md`
// at /changelog/, all read at build time from outside the app. Nx replays a cached build and type check as long as their inputs hash
// the same, so this spec holds those inputs to the changelog and to every file git tracks in the two
// directories (the proposals left out, which the site does not render): a changed guide or entry
// builds the site again.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {it} from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '../..');
// resolves through the `./bin/*.js` export of nx to its CLI; started with this node, it
// needs no shell and no pnpm shim on any platform
const nxBin = createRequire(path.join(repoRoot, 'package.json')).resolve('nx/bin/nx.js');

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

/** @param {string} target @returns {string[]} the files `nx show target inputs` lists for it */
const targetInputs = (target) =>
  JSON.parse(
    execFileSync(process.execPath, [nxBin, 'show', 'target', 'inputs', target, '--json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      // a spec starts no background daemon
      env: {...process.env, NX_DAEMON: 'false'},
    }),
  ).files;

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

// The modules in `src/site/` import the guide list, the catalog vocabulary and the Markdown
// fence reader from outside the app. The specs of the app replay from the Nx cache as long as
// their inputs hash the same, so each of these files has to be an input of `test` and `coverage`
// too.
const appDir = path.join(repoRoot, 'apps/lookbook');
const siteDir = path.join(appDir, 'src/site');

// Limit of the resolver: it reads single-quoted `import … from` lines in the top-level `src/site/*.ts` only (biome enforces single quotes).
/** @returns {string[]} workspace-relative files outside the app that the modules of src/site/ import */
const importedFromOutsideTheApp = () => {
  const found = new Set();
  for (const name of fs.readdirSync(siteDir).filter((file) => file.endsWith('.ts'))) {
    const source = fs.readFileSync(path.join(siteDir, name), 'utf8');
    for (const [, specifier = ''] of source.matchAll(/^\s*import\b[^'"]*?from\s+'(\.{1,2}\/[^']+)'/gm)) {
      const resolved = path.resolve(siteDir, specifier.replace(/\?raw$/, ''));
      if (!resolved.startsWith(appDir + path.sep)) found.add(path.relative(repoRoot, resolved).split(path.sep).join('/'));
    }
  }
  return [...found].sort();
};

for (const target of ['test', 'coverage']) {
  it(`every file the site modules import from outside the app is an input of lookbook:${target}`, () => {
    const imported = importedFromOutsideTheApp();
    assert.ok(imported.length > 0, 'the import resolver found nothing, so it is broken');
    const inputs = new Set(targetInputs(`lookbook:${target}`));
    assert.deepEqual(
      imported.filter((file) => !inputs.has(file)),
      [],
      `the specs read these files but they are no input of lookbook:${target}, so a change to them replays an old spec run from the Nx cache; add them to the inputs of the target in apps/lookbook/project.json`,
    );
  });
}
