// The lock of runExclusive.mjs, apart from its command line so a spec can drive it.

import fs from 'node:fs';
import path from 'node:path';

/** @typedef {{pid: number, startedAt: string, command: string}} Owner */

/** @param {number} pid */
export function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process lives, it only belongs to another user
    return /** @type {NodeJS.ErrnoException} */ (error).code === 'EPERM';
  }
}

/**
 * The text of the lock, `undefined` once it is gone.
 *
 * @param {string} file
 * @returns {string | undefined}
 */
function readLockText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * The owner a lock's text names, `null` for a text that names none.
 *
 * @param {string} text
 * @returns {Owner | null}
 */
function parseOwner(text) {
  try {
    const owner = JSON.parse(text);
    if (Number.isInteger(owner?.pid) && owner.pid > 0) return owner;
  } catch {
    // no JSON: no owner either
  }
  return null;
}

/**
 * Drops the lock read as `text`, whose owner is gone. The lock is moved aside first, which
 * only one run can do, and checked there: a lock another run took over since it was read
 * goes back.
 *
 * @param {string} lockPath
 * @param {string} text
 * @param {number} pid
 */
function dropOrphan(lockPath, text, pid) {
  const aside = `${lockPath}.${pid}.stale`;
  try {
    fs.renameSync(lockPath, aside);
  } catch (error) {
    // another run was quicker
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return;
    throw error;
  }
  try {
    // the orphan that was read stays away
    if (fs.readFileSync(aside, 'utf8') === text) return;
    try {
      fs.linkSync(aside, lockPath);
    } catch (error) {
      // a third run linked its own lock in the moment this one was away, and keeps it
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error;
    }
  } finally {
    fs.rmSync(aside, {force: true});
  }
}

/**
 * Takes the lock, or answers the live owner that holds it. The owner is written into a
 * file of its own first and linked to the lock after: link() fails on a lock that exists,
 * and the lock never shows a half-written owner, which a second run would take for none.
 * The lock of a dead owner is moved aside, which only one run can do, and dropped only if
 * it is still the one read; a lock another run took over in between goes back. The one gap
 * left is the moment it is away: a third run that links its own lock then keeps it, beside
 * the run whose lock went back.
 *
 * @param {string} lockPath
 * @param {Owner} owner
 * @param {(pid: number) => boolean} [isAlive]
 * @returns {Owner | null}
 */
export function acquireLock(lockPath, owner, isAlive = isProcessAlive) {
  const draft = `${lockPath}.${owner.pid}`;
  // the lock runs before Nx, which creates .nx only on its first run: a fresh clone or a
  // new worktree has no such directory yet
  fs.mkdirSync(path.dirname(lockPath), {recursive: true});
  fs.writeFileSync(draft, `${JSON.stringify(owner)}\n`);
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fs.linkSync(draft, lockPath);
        return null;
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EEXIST') throw error;
      }
      const text = readLockText(lockPath);
      if (text === undefined) continue;
      const holder = parseOwner(text);
      if (holder != null && isAlive(holder.pid)) return holder;
      // its owner is gone, or the file never named one
      dropOrphan(lockPath, text, owner.pid);
    }
    throw new Error(`runExclusive: cannot take ${lockPath}, it changes hands faster than it can be read`);
  } finally {
    fs.rmSync(draft, {force: true});
  }
}

/**
 * @param {string} lockPath
 * @param {number} pid
 */
export function releaseLock(lockPath, pid) {
  const text = readLockText(lockPath);
  if (text !== undefined && parseOwner(text)?.pid === pid) fs.rmSync(lockPath, {force: true});
}
