import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../makePackageJson.mjs', import.meta.url));

describe('makePackageJson.mjs', () => {
  /** @type {string[]} */
  const dirs = [];

  after(() => {
    for (const dir of dirs) {
      fs.rmSync(dir, {recursive: true, force: true});
    }
  });

  // runs the script in a throwaway project directory; it reads the workspace root
  // from its own path and the project from the working directory, and writes only
  // to `<dir>/dist/`
  /**
   * @param {Record<string, string> | undefined} peerDependencies
   * @param {{dist?: boolean, packageJsonText?: string, override?: object}} [options]
   */
  function run(peerDependencies, {dist = true, packageJsonText, override} = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'makePackageJson-script-'));
    dirs.push(dir);
    // the script writes the manifest only into an existing `dist/`, which the compiler
    // creates, and stops with a message of its own without it; the cases on specifiers
    // need it to get as far as the write
    if (dist) {
      fs.mkdirSync(path.join(dir, 'dist'));
    }
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      packageJsonText ?? JSON.stringify({name: '@scope/probe', version: '1.0.0', peerDependencies}),
    );
    if (override !== undefined) {
      fs.writeFileSync(path.join(dir, 'package.override.json'), JSON.stringify(override));
    }
    const result = spawnSync(process.execPath, [script], {cwd: dir, encoding: 'utf8'});
    return {...result, dir, manifestPath: path.join(dir, 'dist', 'package.json')};
  }

  it('refuses a specifier npm cannot install: exit code 1, no manifest written', () => {
    const {status, stderr, manifestPath} = run({three: 'catalog:nope'});
    assert.equal(status, 1, stderr);
    assert.equal(fs.existsSync(manifestPath), false);
    assert.match(stderr, /peerDependencies\.three is "catalog:nope"/);
  });

  it('refuses a * nothing resolves: exit code 1, no manifest written', () => {
    const {status, stderr, manifestPath} = run({'@scope/probe-missing': '*'});
    assert.equal(status, 1, stderr);
    assert.equal(fs.existsSync(manifestPath), false);
    assert.match(stderr, /peerDependencies\.@scope\/probe-missing is "\*", which lets in any version/);
  });

  it('writes the manifest when every specifier is a version range', () => {
    const {status, stderr, manifestPath} = run({three: '^0.185.0'});
    assert.equal(status, 0, stderr);
    assert.equal(fs.existsSync(manifestPath), true);
    assert.equal(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).peerDependencies.three, '^0.185.0');
  });

  it('stops with a message when dist/ does not exist: exit code 1, no stack trace, dist/ not created', () => {
    const {status, stderr, dir} = run({three: '^0.185.0'}, {dist: false});
    assert.equal(status, 1, stderr);
    assert.match(stderr, /dist does not exist, compile the package first/);
    assert.doesNotMatch(stderr, /^\s+at /m);
    assert.equal(fs.existsSync(path.join(dir, 'dist')), false);
  });

  it('stops with a message when package.json is not JSON: exit code 1, no stack trace', () => {
    const {status, stderr} = run(undefined, {packageJsonText: '{'});
    assert.equal(status, 1, stderr);
    assert.match(stderr, /cannot read .*package\.json: /);
    assert.doesNotMatch(stderr, /^\s+at /m);
  });

  it('refuses a dependency whose value is not a string: exit code 1, no stack trace, no manifest written', () => {
    const {status, stderr, manifestPath} = run(undefined, {
      packageJsonText: JSON.stringify({name: '@scope/probe', version: '1.0.0', peerDependencies: {three: null}}),
    });
    assert.equal(status, 1, stderr);
    assert.match(stderr, /peerDependencies\.three is null, which resolves to no version range/);
    assert.doesNotMatch(stderr, /^\s+at /m);
    assert.equal(fs.existsSync(manifestPath), false);
  });

  it('rewrites a dist/ path that package.override.json brings in', () => {
    const {status, stderr, manifestPath} = run({three: '^0.185.0'}, {override: {bin: {probe: './dist/cli.js'}}});
    assert.equal(status, 0, stderr);
    assert.equal(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).bin.probe, './cli.js');
  });
});
