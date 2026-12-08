import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {releaseFiles} from './releaseFiles.mjs';

describe('releaseFiles', () => {
  let dir;
  let ws;
  let project;
  let dist;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'releaseFiles-'));
    ws = path.join(dir, 'workspace');
    project = path.join(dir, 'project');
    dist = path.join(dir, 'dist');
    for (const d of [ws, project, dist]) {
      fs.mkdirSync(d);
    }
    agentFiles();
  });

  afterEach(() => {
    fs.rmSync(dir, {recursive: true, force: true});
  });

  function touch(...segments) {
    fs.writeFileSync(path.join(...segments), '');
  }

  /** Writes the agent files of a complete package root, plus the `guides.json` that lists its guides. */
  function agentFiles(guides = ['display.md', 'sprites.md']) {
    fs.mkdirSync(path.join(project, 'docs'), {recursive: true});
    fs.writeFileSync(path.join(project, 'docs', 'guides.json'), JSON.stringify(guides));
    fs.mkdirSync(path.join(dist, 'catalog'), {recursive: true});
    fs.mkdirSync(path.join(dist, 'docs'), {recursive: true});
    fs.mkdirSync(path.join(dist, 'skills', 'using-twopoint5d'), {recursive: true});
    touch(dist, 'CAPABILITIES.md');
    touch(dist, 'catalog', 'topics.yaml');
    touch(dist, 'skills', 'using-twopoint5d', 'SKILL.md');
    fs.mkdirSync(path.join(dist, 'bin'), {recursive: true});
    for (const file of ['twopoint5d.mjs', 'handRolledCheck.mjs', 'hand-rolled.json']) touch(dist, 'bin', file);
    for (const guide of guides) {
      touch(dist, 'docs', guide);
    }
  }

  function files() {
    return releaseFiles({workspaceRoot: ws, projectRoot: project, packageRoot: dist});
  }

  it('a release carries LICENSE, CHANGELOG.md and README.md', () => {
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    touch(project, 'README.md');
    assert.deepEqual(files(), [
      {src: path.join(ws, 'LICENSE'), dst: path.join(dist, 'LICENSE')},
      {src: path.join(project, 'CHANGELOG.md'), dst: path.join(dist, 'CHANGELOG.md')},
      {src: path.join(project, 'README.md'), dst: path.join(dist, 'README.md')},
    ]);
  });

  it('README-pkg.md ships as README.md when the project has one', () => {
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    touch(project, 'README.md');
    touch(project, 'README-pkg.md');
    assert.deepEqual(files()[2], {src: path.join(project, 'README-pkg.md'), dst: path.join(dist, 'README.md')});
  });

  it('a workspace .npmrc goes along, first', () => {
    touch(ws, '.npmrc');
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    touch(project, 'README.md');
    assert.deepEqual(files(), [
      {src: path.join(ws, '.npmrc'), dst: path.join(dist, '.npmrc')},
      {src: path.join(ws, 'LICENSE'), dst: path.join(dist, 'LICENSE')},
      {src: path.join(project, 'CHANGELOG.md'), dst: path.join(dist, 'CHANGELOG.md')},
      {src: path.join(project, 'README.md'), dst: path.join(dist, 'README.md')},
    ]);
  });

  it('a missing CHANGELOG.md is named', () => {
    touch(ws, 'LICENSE');
    touch(project, 'README.md');
    assert.throws(files, {message: `${path.join(project, 'CHANGELOG.md')} does not exist`});
  });

  it('a missing README is named by the README.md it falls back to', () => {
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    assert.throws(files, {message: `${path.join(project, 'README.md')} does not exist`});
  });

  it('every missing file is named in one message', () => {
    assert.throws(files, {
      message: `${path.join(ws, 'LICENSE')}, ${path.join(project, 'CHANGELOG.md')}, ${path.join(project, 'README.md')} do not exist`,
    });
  });

  it('a package without CAPABILITIES.md is refused', () => {
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    touch(project, 'README.md');
    fs.rmSync(path.join(dist, 'CAPABILITIES.md'));
    assert.throws(files, {message: `${path.join(dist, 'CAPABILITIES.md')} does not exist`});
  });

  it('a package without the patterns of its command is refused', () => {
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    touch(project, 'README.md');
    fs.rmSync(path.join(dist, 'bin', 'hand-rolled.json'));
    assert.throws(files, {message: `${path.join(dist, 'bin', 'hand-rolled.json')} does not exist`});
  });

  it('every missing guide is named', () => {
    touch(ws, 'LICENSE');
    touch(project, 'CHANGELOG.md');
    touch(project, 'README.md');
    fs.rmSync(path.join(dist, 'docs', 'display.md'));
    fs.rmSync(path.join(dist, 'docs', 'sprites.md'));
    assert.throws(files, {
      message: `${path.join(dist, 'docs', 'display.md')}, ${path.join(dist, 'docs', 'sprites.md')} do not exist`,
    });
  });
});
