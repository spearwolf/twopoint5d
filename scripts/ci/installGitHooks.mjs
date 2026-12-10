// Points Git at .githooks/: the pre-commit hook that runs `biome check`, and the four hooks of
// Git LFS, which a core.hooksPath would switch off otherwise. Runs as the `prepare` of the
// workspace root, with every `pnpm install`, in the current directory, and sets nothing unless
// that directory is the top of its Git work tree — an archive unpacked inside another repository
// is not. A core.hooksPath of the repository's or the worktree's own config stays as it is, named
// on stderr where it is not .githooks; one of the command line that runs the install holds for
// that run alone and counts for nothing. Where it sets core.hooksPath, it names on stderr the
// hooks this switches off: those of a core.hooksPath of the global or system config that is
// neither .githooks nor empty — under an empty one Git runs no hook —, or, where none is set,
// those Git runs in the repository's own .git/hooks — executable, no sample, no copy of a hook of
// .githooks/.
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
 * The core.hooksPath that lasts beyond this run, read as Git reads a path (`~/` expanded), with
 * the scope of the Git config it comes from — `system`, `global`, `local` or `worktree`, as
 * `git config --show-scope` names them; `undefined` where none is set. A value of the command
 * line (`git -c`, GIT_CONFIG_COUNT) comes from the process that runs the install, holds for that
 * process alone, and is left out.
 */
function lastingHooksPath() {
  try {
    // scope and value of every value, each ended by a NUL, in the order Git reads them: the last
    // one wins. A value may be empty, and git() trims no NUL
    const fields = git('config', '--show-scope', '-z', '--type=path', '--get-all', 'core.hooksPath').split('\0');
    let lasting;
    for (let i = 0; i + 1 < fields.length; i += 2) {
      const scope = /** @type {string} */ (fields[i]);
      if (scope !== 'command') lasting = {scope, value: /** @type {string} */ (fields[i + 1])};
    }
    return lasting;
  } catch (error) {
    // `git config --get-all` exits with 1 for a key that is not set
    if (/** @type {{status?: number}} */ (error).status === 1) return undefined;
    throw error;
  }
}

/**
 * Whether `value`, a core.hooksPath, is the .githooks/ of this work tree: Git takes a relative
 * path from the top of the work tree, which is the current directory here.
 * @param {string} value
 */
const isOurs = (value) => path.resolve(value) === path.resolve(HOOKS_PATH);

/**
 * Whether Git runs `file` as a hook: an executable file, or a link to one. Git asks access() for
 * X_OK and passes over a hook that is not executable.
 * @param {string} file
 */
function runsAsHook(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    // no such file, a link to nothing, or a file that is not executable
    return false;
  }
}

/**
 * The hooks in the repository's own hooks directory that a core.hooksPath switches off: those Git
 * runs there — no sample, which runs never, nothing that is not executable — and no copy of a hook
 * of .githooks/, which runs on from there.
 */
function ownHooks() {
  const hooksDir = path.resolve(git('rev-parse', '--git-common-dir'), 'hooks');
  if (!fs.existsSync(hooksDir)) return {hooksDir, names: []};
  const names = fs
    .readdirSync(hooksDir)
    .filter((name) => !name.endsWith('.sample') && runsAsHook(path.join(hooksDir, name)))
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
    const lasting = lastingHooksPath();
    if (lasting === undefined || lasting.scope === 'global' || lasting.scope === 'system') {
      // none of the checkout's own: the local value takes the place of the one set, or of .git/hooks
      const own = lasting === undefined ? ownHooks() : undefined;
      git('config', '--local', 'core.hooksPath', HOOKS_PATH);
      console.log(`installGitHooks: core.hooksPath set to ${HOOKS_PATH}`);
      // an empty value names no hooks: Git runs none under it
      if (lasting?.value && !isOurs(lasting.value)) {
        console.error(
          `installGitHooks: the local core.hooksPath takes the place of ${JSON.stringify(lasting.value)} from the ${lasting.scope} Git config, so the hooks there stay off in this repository`,
        );
      } else if (own !== undefined && own.names.length > 0) {
        console.error(
          `installGitHooks: core.hooksPath switches off the hooks in ${own.hooksDir}: ${own.names.join(', ')} — move them to ${HOOKS_PATH}/ to keep them`,
        );
      }
    } else if (!isOurs(lasting.value)) {
      // the checkout's own value stays, and a local one would not win over one of the worktree
      console.error(
        `installGitHooks: core.hooksPath is ${JSON.stringify(lasting.value)} in the ${lasting.scope} Git config, so the hooks under ${HOOKS_PATH} stay off; ` +
          `run git config --${lasting.scope} core.hooksPath ${HOOKS_PATH} to use them`,
      );
    }
  } catch (error) {
    console.error(`installGitHooks: ${error instanceof Error ? error.message : String(error)}`);
  }
}
