import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';

const script = fileURLToPath(new URL('../installGitHooks.mjs', import.meta.url));
const hooksDir = fileURLToPath(new URL('../../../.githooks', import.meta.url));

/** @type {string} */
let dir;
/** @type {NodeJS.ProcessEnv} */
let env;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-git-hooks-'));
  // inside a hook Git hands these to its children, and they would point every call at this repo
  const {GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...rest} = process.env;
  // keeps Git from finding a repository around the temporary directory
  env = {...rest, GIT_CEILING_DIRECTORIES: path.dirname(dir)};
});

afterEach(() => {
  fs.rmSync(dir, {recursive: true, force: true});
});

const git = (/** @type {string[]} */ ...args) => {
  const result = spawnSync('git', args, {cwd: dir, env, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

const install = () => spawnSync(process.execPath, [script], {cwd: dir, env, encoding: 'utf8', timeout: 10_000});

const hooksPath = () => git('config', '--local', '--get', 'core.hooksPath');

describe('installGitHooks.mjs', () => {
  it('points a fresh repository at .githooks and says so', () => {
    git('init', '-q');
    const {status, stdout, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.match(stdout, /core\.hooksPath set to \.githooks/);
  });

  it('stays silent where core.hooksPath is .githooks already', () => {
    git('init', '-q');
    git('config', '--local', 'core.hooksPath', '.githooks');
    const {status, stdout, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.equal(stdout, '');
    assert.equal(stderr, '');
  });

  it('leaves another hooks path alone and names it', () => {
    git('init', '-q');
    git('config', '--local', 'core.hooksPath', 'custom-hooks');
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), 'custom-hooks');
    assert.match(stderr, /"custom-hooks"/);
  });

  it('does nothing outside a Git work tree', () => {
    const {status, stdout, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.match(stdout, /not inside a Git work tree/);
    assert.equal(fs.existsSync(path.join(dir, '.git')), false);
  });
});

describe('.githooks/', () => {
  const lfsHooks = ['post-checkout', 'post-commit', 'post-merge', 'pre-push'];

  it('holds the pre-commit hook and the four hooks of Git LFS, all executable', () => {
    for (const name of ['pre-commit', ...lfsHooks]) {
      const file = path.join(hooksDir, name);
      assert.notEqual(fs.statSync(file).mode & 0o111, 0, `${file} is not executable, so Git skips it`);
    }
    assert.match(fs.readFileSync(path.join(hooksDir, 'pre-commit'), 'utf8'), /biome"? check --staged/);
    for (const name of lfsHooks) {
      assert.ok(
        fs.readFileSync(path.join(hooksDir, name), 'utf8').split('\n').includes(`git lfs ${name} "$@"`),
        `.githooks/${name} does not call git lfs ${name}: with core.hooksPath set, .git/hooks is off, and a push would upload no LFS objects`,
      );
    }
  });
});
