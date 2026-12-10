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
/** @type {string} */
let globalConfig;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-git-hooks-'));
  // inside a hook Git hands these to its children, and they would point every call at this repo
  const {GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...rest} = process.env;
  // an empty global config and no system one: what the developer has set there stays out
  globalConfig = path.join(dir, 'global.gitconfig');
  fs.writeFileSync(globalConfig, '');
  // the ceiling keeps Git from finding a repository around the temporary directory
  env = {...rest, GIT_CEILING_DIRECTORIES: path.dirname(dir), GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: '1'};
});

afterEach(() => {
  fs.rmSync(dir, {recursive: true, force: true});
});

const git = (/** @type {string[]} */ ...args) => {
  const result = spawnSync('git', args, {cwd: dir, env, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

const install = (cwd = dir) => spawnSync(process.execPath, [script], {cwd, env, encoding: 'utf8', timeout: 10_000});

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

  it('sets nothing where the current directory is below the top of its work tree, and says so', () => {
    git('init', '-q');
    fs.mkdirSync(path.join(dir, 'sub'));
    const {status, stdout, stderr} = install(path.join(dir, 'sub'));
    assert.equal(status, 0, stderr);
    assert.match(stdout, /is not the top of its Git work tree, no hooks to set up/);
    // status 1: the key is not set
    assert.equal(spawnSync('git', ['config', '--local', '--get', 'core.hooksPath'], {cwd: dir, env, encoding: 'utf8'}).status, 1);
  });

  it("names on stderr a hook of the repository's own in .git/hooks that core.hooksPath switches off", () => {
    git('init', '-q');
    fs.writeFileSync(path.join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 0\n', {mode: 0o755});
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.match(stderr, /pre-commit/);
    assert.match(stderr, /\.git[/\\]hooks/);
  });

  it('names on stderr a hook that .git/hooks links to, which Git runs like a file', () => {
    git('init', '-q');
    fs.writeFileSync(path.join(dir, 'lint.sh'), '#!/bin/sh\nexit 0\n', {mode: 0o755});
    fs.symlinkSync(path.join(dir, 'lint.sh'), path.join(dir, '.git', 'hooks', 'pre-commit'));
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.match(stderr, /pre-commit/);
  });

  it('names on stderr a core.hooksPath of the global config that the local one takes the place of', () => {
    fs.writeFileSync(globalConfig, `[core]\n\thooksPath = ${path.join(dir, 'global-hooks')}\n`);
    git('init', '-q');
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.ok(stderr.includes(JSON.stringify(path.join(dir, 'global-hooks'))), stderr);
  });

  it('says nothing on stderr of the samples, or of a hook .githooks/ holds the same', () => {
    // the template of `git init` puts the *.sample hooks there
    git('init', '-q');
    const hook = '#!/bin/sh\ngit lfs post-checkout "$@"\n';
    fs.mkdirSync(path.join(dir, '.githooks'));
    fs.writeFileSync(path.join(dir, '.githooks', 'post-checkout'), hook, {mode: 0o755});
    fs.writeFileSync(path.join(dir, '.git', 'hooks', 'post-checkout'), hook, {mode: 0o755});
    const {status, stderr} = install();
    assert.equal(status, 0, stderr);
    assert.equal(hooksPath(), '.githooks');
    assert.equal(stderr, '');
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
