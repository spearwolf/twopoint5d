import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';
import {acquireLock} from './lockFile.mjs';

/** @type {string} */
let dir;
/** @type {string} */
let lock;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lock-file-'));
  lock = path.join(dir, 'gate.lock');
});

afterEach(() => {
  fs.rmSync(dir, {recursive: true, force: true});
});

/** the pid of a process that has ended */
const deadPid = () => {
  const {pid} = spawnSync(process.execPath, ['-e', '']);
  assert.ok(pid);
  return pid;
};

describe('acquireLock', () => {
  it('leaves alone a lock another run took over between reading its dead owner and dropping it, and answers that run', () => {
    const dead = {pid: deadPid(), startedAt: '2026-10-24T07:02:46.000Z', command: 'pnpm run ci:gate'};
    fs.writeFileSync(lock, `${JSON.stringify(dead)}\n`);
    // process.ppid lives
    const other = {pid: process.ppid, startedAt: '2026-10-24T07:02:47.000Z', command: 'pnpm run ci:gate'};

    // asked about the dead owner, the stub lets a second run take the lock over first: the
    // moment between reading the lock and dropping it
    const isAlive = (/** @type {number} */ pid) => {
      if (pid !== dead.pid) return pid === other.pid;
      fs.rmSync(lock);
      fs.writeFileSync(lock, `${JSON.stringify(other)}\n`);
      return false;
    };

    const holder = acquireLock(lock, {pid: process.pid, startedAt: '2026-10-24T07:02:48.000Z', command: 'test'}, isAlive);

    assert.deepEqual(holder, other);
    assert.deepEqual(JSON.parse(fs.readFileSync(lock, 'utf8')), other);
    assert.deepEqual(fs.readdirSync(dir), ['gate.lock']);
  });
});
