// Points Git at .githooks/: the pre-commit hook that runs `biome check`, and the four hooks of
// Git LFS, which a core.hooksPath would switch off otherwise. Runs as the `prepare` of the
// workspace root, with every `pnpm install`, in the current directory, and sets nothing unless
// that directory is the top of its Git work tree — an archive unpacked inside another repository
// is not. Where it sets core.hooksPath, it names on stderr the hooks this switches off: those of a
// core.hooksPath of the global or system config, or else the repository's own in .git/hooks,
// the samples and copies of the hooks of .githooks/ left out.
//
//   node scripts/ci/installGitHooks.mjs
//
// Exit: always 0, because a hook is a convenience and no install may fail over it — what went
// wrong is on stderr.

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HOOKS_PATH = '.githooks';

/** @param {string[]} args */
const git = (...args) => execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim();

/** the top of the Git work tree around the current directory, `undefined` outside of any */
function topOfWorkTree() {
  try {
    return path.resolve(git('rev-parse', '--show-toplevel'));
  } catch {
    // no Git installed, or no repository, as in an install from an archive
    return undefined;
  }
}

/**
 * The core.hooksPath of the given scope of the Git config, or the one in effect without a
 * scope; `undefined` when none is set.
 * @param {...string} scope
 */
function hooksPath(...scope) {
  try {
    return git('config', ...scope, '--get', 'core.hooksPath');
  } catch (error) {
    // `git config --get` exits with 1 for a key that is not set
    if (/** @type {{status?: number}} */ (error).status === 1) return undefined;
    throw error;
  }
}

/**
 * The hooks in the repository's own hooks directory that a core.hooksPath switches off: no
 * sample, which runs never, and no copy of a hook of .githooks/, which runs on from there.
 */
function ownHooks() {
  const hooksDir = path.resolve(git('rev-parse', '--git-common-dir'), 'hooks');
  if (!fs.existsSync(hooksDir)) return {hooksDir, names: []};
  const names = fs
    .readdirSync(hooksDir)
    // statSync follows a link, as Git does: a linked hook runs, a link to nothing does not
    .filter((name) => !name.endsWith('.sample') && fs.statSync(path.join(hooksDir, name), {throwIfNoEntry: false})?.isFile())
    .filter((name) => {
      const ours = path.join(HOOKS_PATH, name);
      return !(fs.existsSync(ours) && fs.readFileSync(ours).equals(fs.readFileSync(path.join(hooksDir, name))));
    });
  return {hooksDir, names};
}

const top = topOfWorkTree();
if (top === undefined) {
  console.log('installGitHooks: not inside a Git work tree, no hooks to set up');
} else if (top !== fs.realpathSync(process.cwd())) {
  // an archive unpacked inside another repository: that repository's hooks are not ours to set
  console.log(`installGitHooks: ${process.cwd()} is not the top of its Git work tree, no hooks to set up`);
} else {
  try {
    const current = hooksPath('--local');
    if (current === undefined) {
      // no local value, so one in effect comes from another level of the config
      const other = hooksPath();
      const own = other === undefined ? ownHooks() : undefined;
      git('config', '--local', 'core.hooksPath', HOOKS_PATH);
      console.log(`installGitHooks: core.hooksPath set to ${HOOKS_PATH}`);
      if (other !== undefined) {
        console.error(
          `installGitHooks: the local core.hooksPath takes the place of ${JSON.stringify(other)} from the global or system Git config, so the hooks there stay off in this repository`,
        );
      } else if (own !== undefined && own.names.length > 0) {
        console.error(
          `installGitHooks: core.hooksPath switches off the hooks in ${own.hooksDir}: ${own.names.join(', ')} — move them to ${HOOKS_PATH}/ to keep them`,
        );
      }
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
