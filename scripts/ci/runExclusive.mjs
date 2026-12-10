// Runs a command as the only one of its kind in this checkout. Two runs of the gate side
// by side break each other: the `clean` of one deletes the `dist/` the browser tests of
// the other are loading, and whoever stops them leaves Nx a failed run beside a passing
// one of the same hash, which it reports as a flaky task. The lock is a file holding the
// pid of this process; a second run refuses while that process lives, and takes the lock
// over once it is gone.
//
//   node scripts/ci/runExclusive.mjs --lock <path> -- <command> [args…]
//
// SIGTERM and SIGHUP go on to the command; SIGINT does not, because a terminal sends it to
// the command as well. A SIGINT to the pid of this process alone therefore stops nothing —
// stop a run by its pid with SIGTERM, which `kill` sends.
//
// Exit: the exit code of <command>, or the signal it died of, raised again; 1 when a live
// process holds <path>, when <command> cannot start, or when an argument is missing.

import {spawn} from 'node:child_process';
import {parseArgs} from 'node:util';
import {acquireLock, releaseLock} from './runExclusive/lockFile.mjs';

const USAGE = 'usage: node scripts/ci/runExclusive.mjs --lock <path> -- <command> [args…]';
const FORWARDED_SIGNALS = /** @type {const} */ (['SIGTERM', 'SIGHUP']);

/** @type {{lock?: string}} */
let values;
/** @type {string[]} */
let positionals;
try {
  ({values, positionals} = parseArgs({options: {lock: {type: 'string'}}, allowPositionals: true}));
} catch (error) {
  // parseArgs names the option it refuses
  console.error(error instanceof Error ? error.message : String(error));
  console.error(USAGE);
  process.exit(1);
}

const [command, ...args] = positionals;
if (!values.lock || command === undefined) {
  console.error(USAGE);
  process.exit(1);
}
const lockPath = values.lock;

const owner = {pid: process.pid, startedAt: new Date().toISOString(), command: positionals.join(' ')};
const holder = acquireLock(lockPath, owner);
if (holder !== null) {
  console.error(
    `runExclusive: ${lockPath} is held by process ${holder.pid} since ${holder.startedAt} (${holder.command}).` +
      ' Two runs in one checkout break each other; wait for that one to end, or run the second in a git worktree.' +
      ` If process ${holder.pid} is no such run, delete ${lockPath}.`,
  );
  process.exit(1);
}

// a crash of this script must not leave a lock behind that names a live process
process.on('exit', () => releaseLock(lockPath, process.pid));

const child = spawn(command, args, {stdio: 'inherit'});

// the lock is released once the command has ended, so a signal goes on to the command,
// and this process waits for it
for (const signal of FORWARDED_SIGNALS) process.on(signal, () => child.kill(signal));
// Ctrl-C in a terminal sends SIGINT to the whole foreground process group, so the command has
// it already, and Nx and pnpm read a second one as "stop at once". The listener only keeps the
// default action of SIGINT from ending this process before the command, which would leave the
// lock behind and the command without a parent that waits for it.
process.on('SIGINT', () => {});

child.on('error', (error) => {
  console.error(`runExclusive: cannot start ${command}: ${error.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  releaseLock(lockPath, process.pid);
  if (signal !== null) {
    // the listener of SIGINT included: a death by SIGINT would otherwise meet its no-op
    for (const handled of ['SIGINT', ...FORWARDED_SIGNALS]) process.removeAllListeners(handled);
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});
