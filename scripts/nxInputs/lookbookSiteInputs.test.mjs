// The site in `apps/lookbook` renders the guides of `packages/twopoint5d/docs/` under /docs/ and
// the feature catalog of `packages/twopoint5d/catalog/` under /atlas/, both read at build time
// from outside the app. Nx replays a cached build and type check as long as their inputs hash
// the same, so this spec holds those inputs to every file git tracks in the two directories
// (the proposals left out, which the site does not render): a changed guide or entry builds the
// site again.

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import path from 'node:path';
import {it} from 'node:test';

const repoRoot = path.resolve(import.meta.dirname, '../..');
// resolves through the `./bin/*.js` export of nx to its CLI; started with this node, it
// needs no shell and no pnpm shim on any platform
const nxBin = createRequire(path.join(repoRoot, 'package.json')).resolve('nx/bin/nx.js');

const tracked = execFileSync(
  'git',
  ['ls-files', '-z', '--', 'packages/twopoint5d/docs', 'packages/twopoint5d/catalog', ':!packages/twopoint5d/docs/proposals'],
  {cwd: repoRoot, encoding: 'utf8'},
)
  .split('\0')
  .filter(Boolean);

for (const target of ['build', 'typecheck']) {
  it(`every tracked file of the guides and the catalog is an input of lookbook:${target}`, () => {
    const {files} = JSON.parse(
      execFileSync(process.execPath, [nxBin, 'show', 'target', 'inputs', `lookbook:${target}`, '--json'], {
        cwd: repoRoot,
        encoding: 'utf8',
        // a spec starts no background daemon
        env: {...process.env, NX_DAEMON: 'false'},
      }),
    );
    const inputs = new Set(files);
    assert.deepEqual(
      tracked.filter((file) => !inputs.has(file)),
      [],
      `these files are read by the site but are no input of lookbook:${target}, so a change to them leaves an old site in the Nx cache; widen the inputs of the target in apps/lookbook/project.json`,
    );
  });
}
