// The command `twopoint5d` as an agent runs it: the two shipped modules copied into the `bin/`
// of a package laid out as in `dist/`, with a `hand-rolled.json` and a catalog entry beside it,
// and started in a project directory of its own.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, it} from 'node:test';

const here = import.meta.dirname;
const SUMMARY_TAIL = ' — read each entry, then replace the code or mark the line "twopoint5d check: ignore" with a reason';

/** @type {string} */
let tmp;
/** @type {string} */
let pkg;
/** @type {string} */
let project;

/** @param {string} dir @param {Record<string, string>} files */
function writeFiles(dir, files) {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), {recursive: true});
    fs.writeFileSync(path.join(dir, file), text);
  }
}

/** @param {string[]} args @param {{bin?: string, cwd?: string}} [options] */
function run(args, {bin = path.join(pkg, 'bin', 'twopoint5d.mjs'), cwd = project} = {}) {
  const {status, stdout, stderr} = spawnSync(process.execPath, [bin, ...args], {cwd, encoding: 'utf8'});
  return {status, stdout, stderr};
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'twopoint5d-check-'));
  pkg = path.join(tmp, 'pkg');
  project = path.join(tmp, 'project');
  for (const name of ['twopoint5d.mjs', 'handRolledCheck.mjs']) {
    fs.mkdirSync(path.join(pkg, 'bin'), {recursive: true});
    fs.copyFileSync(path.join(here, name), path.join(pkg, 'bin', name));
  }
  writeFiles(pkg, {
    'bin/hand-rolled.json': JSON.stringify([
      {
        entry: 'display/fullscreen.md',
        title: 'Fullscreen',
        pattern: '\\brequestFullscreen\\s*\\(',
        says: 'a fullscreen toggle of your own',
      },
    ]),
    'catalog/display/fullscreen.md': '---\nid: fullscreen\n---\n',
  });
  fs.mkdirSync(project);
});

afterEach(() => {
  fs.rmSync(tmp, {recursive: true, force: true});
});

describe('twopoint5d', () => {
  it('lists the commands for no argument and for --help', () => {
    for (const args of [[], ['--help'], ['-h'], ['check', '--help'], ['check', '-h']]) {
      const {status, stdout, stderr} = run(args);
      assert.equal(status, 0, `${args}: ${stderr}`);
      assert.match(stdout, /^Usage: twopoint5d <command>\n/);
      assert.match(stdout, /\n {2}check \[paths…\] /);
    }
  });

  it('refuses an unknown command', () => {
    const {status, stdout, stderr} = run(['lint']);
    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.equal(stderr, 'twopoint5d: unknown command lint — the commands are: check\n');
  });
});

describe('twopoint5d check', () => {
  it('prints one line per hit and the summary, exit 0', () => {
    writeFiles(project, {'src/main.ts': 'import x from "x";\n\ndocument.body.requestFullscreen();\n', 'src/clean.ts': 'x();\n'});
    const {status, stdout, stderr} = run(['check']);
    assert.equal(stderr, '');
    assert.equal(status, 0);
    assert.equal(
      stdout,
      `src/main.ts:3  a fullscreen toggle of your own → Fullscreen (${path.join(pkg, 'catalog/display/fullscreen.md')})\n` +
        `twopoint5d check: 1 hint in 1 of 2 files${SUMMARY_TAIL}\n`,
    );
  });

  it('prints one line with the range of lines for a pattern that hits consecutive lines', () => {
    writeFiles(project, {'src/main.ts': 'x();\na.requestFullscreen();\nb.requestFullscreen();\n'});
    const {status, stdout} = run(['check']);
    assert.equal(status, 0);
    assert.match(stdout, /^src\/main\.ts:2-3 {2}a fullscreen toggle of your own → /);
    assert.match(stdout, /\ntwopoint5d check: 1 hint in 1 of 1 file — /);
  });

  it('prints the entry path under the node_modules of a parent directory', () => {
    writeFiles(project, {'src/main.ts': 'x.requestFullscreen();\n'});
    fs.mkdirSync(path.join(project, 'node_modules', '@spearwolf'), {recursive: true});
    fs.symlinkSync(pkg, path.join(project, 'node_modules', '@spearwolf', 'twopoint5d'), 'dir');
    const {status, stdout} = run(['check', '.'], {
      bin: path.join(project, 'node_modules/@spearwolf/twopoint5d/bin/twopoint5d.mjs'),
      cwd: path.join(project, 'src'),
    });
    assert.equal(status, 0);
    assert.match(stdout, /^main\.ts:1 {2}.* \(\.\.\/node_modules\/@spearwolf\/twopoint5d\/catalog\/display\/fullscreen\.md\)\n/);
  });

  it('prints the absolute entry path when node_modules holds another copy of the package', () => {
    writeFiles(project, {
      'src/main.ts': 'x.requestFullscreen();\n',
      'node_modules/@spearwolf/twopoint5d/catalog/display/fullscreen.md': '---\nid: fullscreen\n---\n',
    });
    const {status, stdout} = run(['check']);
    assert.equal(status, 0);
    assert.ok(stdout.includes(`(${path.join(pkg, 'catalog/display/fullscreen.md')})`), stdout);
  });

  it('reads a path after -- even where it starts with a dash', () => {
    writeFiles(project, {'-main.ts': 'x.requestFullscreen();\n'});
    const {status, stdout, stderr} = run(['check', '--', '-main.ts']);
    assert.equal(status, 0, stderr);
    assert.match(stdout, /^-main\.ts:1 {2}/);
  });

  it('prints no hint lines and exit 0 for clean code', () => {
    writeFiles(project, {'src/main.ts': 'fullscreen.toggle();\n', 'index.html': '<canvas></canvas>\n'});
    const {status, stdout} = run(['check']);
    assert.equal(status, 0);
    assert.equal(stdout, 'twopoint5d check: 0 hints in 0 of 2 files\n');
  });

  it('reads the paths it is given instead of src/ and index.html', () => {
    writeFiles(project, {'src/main.ts': 'x.requestFullscreen();\n', 'game/a.ts': 'x.requestFullscreen();\n', 'b.js': 'x();\n'});
    const {status, stdout} = run(['check', 'game', 'b.js']);
    assert.equal(status, 0);
    assert.match(stdout, /^game\/a\.ts:1 {2}/);
    assert.match(stdout, /1 hint in 1 of 2 files/);
  });

  it('prints the entry path under node_modules when it exists', () => {
    writeFiles(project, {'src/main.ts': 'x.requestFullscreen();\n'});
    // as pnpm lays it out: the package is a link into a store outside the project
    fs.mkdirSync(path.join(project, 'node_modules', '@spearwolf'), {recursive: true});
    fs.symlinkSync(pkg, path.join(project, 'node_modules', '@spearwolf', 'twopoint5d'), 'dir');
    const {status, stdout} = run(['check'], {bin: path.join(project, 'node_modules/@spearwolf/twopoint5d/bin/twopoint5d.mjs')});
    assert.equal(status, 0);
    assert.match(stdout, /^src\/main\.ts:1 {2}.* \(node_modules\/@spearwolf\/twopoint5d\/catalog\/display\/fullscreen\.md\)\n/);
  });

  it('skips node_modules, dist and dot directories and other extensions', () => {
    const line = 'x.requestFullscreen();\n';
    writeFiles(project, {
      'src/main.ts': 'x();\n',
      'src/node_modules/a.js': line,
      'src/dist/a.js': line,
      'src/.cache/a.js': line,
      'src/notes.md': line,
    });
    const {status, stdout} = run(['check']);
    assert.equal(status, 0);
    assert.equal(stdout, 'twopoint5d check: 0 hints in 0 of 1 file\n');
  });

  it('refuses a path that does not exist', () => {
    writeFiles(project, {'src/main.ts': 'x();\n'});
    const {status, stdout, stderr} = run(['check', 'src/mian.ts']);
    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.equal(stderr, 'twopoint5d check: src/mian.ts does not exist\n');
  });

  it('refuses to run on nothing', () => {
    const {status, stderr} = run(['check']);
    assert.equal(status, 2);
    assert.equal(stderr, 'twopoint5d check: nothing to check — give paths, or run it where src/ or index.html is\n');
  });

  it('refuses a src/ that holds no source file', () => {
    writeFiles(project, {'src/App.vue': '<template></template>\n'});
    const {status, stdout, stderr} = run(['check']);
    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.equal(stderr, 'twopoint5d check: nothing to check — no .ts, .tsx, .mts, .cts, .js, .jsx, .mjs or .html file in src\n');
  });

  it('reads .jsx, .mts and .cts files', () => {
    const line = 'x.requestFullscreen();\n';
    writeFiles(project, {'src/a.jsx': line, 'src/b.mts': line, 'src/c.cts': line});
    const {status, stdout} = run(['check']);
    assert.equal(status, 0);
    assert.match(stdout, /3 hints in 3 of 3 files/);
  });

  it('refuses an unknown flag', () => {
    writeFiles(project, {'src/main.ts': 'x();\n'});
    const {status, stderr} = run(['check', '--strict']);
    assert.equal(status, 2);
    assert.equal(stderr, 'twopoint5d check: unknown option --strict\n');
  });
});
