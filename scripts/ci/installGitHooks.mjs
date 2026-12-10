// Points Git at .githooks/: the pre-commit hook that runs `biome check`, and the four hooks of
// Git LFS, which a core.hooksPath would switch off otherwise. Runs as the `prepare` of the
// workspace root, with every `pnpm install`, in the current directory.
//
//   node scripts/ci/installGitHooks.mjs
//
// Exit: always 0, because a hook is a convenience and no install may fail over it — what went
// wrong is on stderr.

import {execFileSync} from 'node:child_process';

const HOOKS_PATH = '.githooks';

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();

function isInsideWorkTree() {
  try {
    return git('rev-parse', '--is-inside-work-tree') === 'true';
  } catch {
    // no Git installed, or no repository, as in an install from an archive
    return false;
  }
}

/** the local core.hooksPath, `undefined` when none is set */
function localHooksPath() {
  try {
    return git('config', '--local', '--get', 'core.hooksPath');
  } catch (error) {
    // `git config --get` exits with 1 for a key that is not set
    if (/** @type {{status?: number}} */ (error).status === 1) return undefined;
    throw error;
  }
}

if (!isInsideWorkTree()) {
  console.log('installGitHooks: not inside a Git work tree, no hooks to set up');
} else {
  try {
    const current = localHooksPath();
    if (current === undefined) {
      git('config', '--local', 'core.hooksPath', HOOKS_PATH);
      console.log(`installGitHooks: core.hooksPath set to ${HOOKS_PATH}`);
    } else if (current !== HOOKS_PATH) {
      console.error(
        `installGitHooks: core.hooksPath is ${JSON.stringify(current)}, so the hooks under ${HOOKS_PATH} stay off; ` +
          `run git config core.hooksPath ${HOOKS_PATH} to use them`,
      );
    }
  } catch (error) {
    console.error(`installGitHooks: ${error instanceof Error ? error.message : String(error)}`);
  }
}
