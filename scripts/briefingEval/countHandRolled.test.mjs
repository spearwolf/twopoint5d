// The count as the eval runs it, over a consumer directory of its own and the repository's catalog.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';

const script = path.join(import.meta.dirname, 'countHandRolled.mjs');

/** @type {string} */
let consumer;

/** @param {string[]} args */
const run = (args) => spawnSync(process.execPath, [script, ...args], {encoding: 'utf8'});

beforeEach(() => {
  consumer = fs.mkdtempSync(path.join(os.tmpdir(), 'count-hand-rolled-'));
  fs.mkdirSync(path.join(consumer, 'src'));
  fs.mkdirSync(path.join(consumer, 'node_modules'));
  fs.writeFileSync(path.join(consumer, 'src/main.ts'), 'const a = 1;\ndocument.documentElement.requestFullscreen();\n');
  fs.writeFileSync(path.join(consumer, 'node_modules/x.js'), 'document.documentElement.requestFullscreen();\n');
  fs.writeFileSync(path.join(consumer, 'index.html'), '<script type="module" src="/src/main.ts"></script>\n');
});

afterEach(() => {
  fs.rmSync(consumer, {recursive: true, force: true});
});

describe('countHandRolled', () => {
  it('names each hit with its entry and counts them over src/ and index.html, node_modules aside', () => {
    const {status, stdout, stderr} = run([consumer]);
    assert.equal(status, 0, stderr);
    assert.match(stdout, new RegExp(`^${consumer}/src/main\\.ts:2  .+ → Fullscreen \\(catalog/display/fullscreen\\.md\\)$`, 'm'));
    assert.match(stdout, new RegExp(`^${consumer}: 1 hint in 1 of 2 files$`, 'm'));
  });

  it('refuses a directory that does not exist, and no directory', () => {
    const missing = path.join(consumer, 'gone');
    assert.deepEqual([run([missing]).status, run([missing]).stderr], [2, `countHandRolled: ${missing} does not exist\n`]);
    assert.equal(run([]).status, 2);
  });
});
