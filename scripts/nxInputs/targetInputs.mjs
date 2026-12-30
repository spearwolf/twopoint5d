// The inputs Nx resolves for a target, for the specs that hold them to the files a target reads.

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import os from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '../..');
// resolves through the `./bin/*.js` export of nx to its CLI; started with this node, it
// needs no shell and no pnpm shim on any platform
const nxBin = createRequire(path.join(repoRoot, 'package.json')).resolve('nx/bin/nx.js');

/**
 * What `nx show target inputs` lists for a target: in `files` those of the workspace, in `depOutputs`
 * those other targets have built, a key that is missing as long as there is none. Nx ends its process
 * without waiting for a pipe to drain, and such a list can be longer than a pipe holds: it goes
 * through a file.
 * @param {string} target
 * @returns {{files: string[], depOutputs?: string[]}}
 */
export const resolvedInputs = (target) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-inputs-'));
  const file = path.join(dir, 'inputs.json');
  const out = fs.openSync(file, 'w');
  try {
    execFileSync(process.execPath, [nxBin, 'show', 'target', 'inputs', target, '--json'], {
      cwd: repoRoot,
      stdio: ['ignore', out, 'inherit'],
      // a spec starts no background daemon
      env: {...process.env, NX_DAEMON: 'false'},
    });
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } finally {
    fs.closeSync(out);
    fs.rmSync(dir, {recursive: true, force: true});
  }
};

/** @param {string} target @returns {string[]} the files of the workspace among the inputs of a target */
export const targetInputs = (target) => resolvedInputs(target).files;
