#!/usr/bin/env node
// The command of the npm package, `twopoint5d <command>`. Shipped as it is into `bin/` beside
// `handRolledCheck.mjs` and `hand-rolled.json`, the patterns the build collects from the
// catalog, so it imports nothing but Node's built-ins and that module.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findHandRolled, IGNORE_MARKER} from './handRolledCheck.mjs';

const USAGE = `Usage: twopoint5d <command>

Commands:
  check [paths…]  names, per line of your code, the catalog entry for what it builds by hand;
                  without paths it reads src/ and index.html of the working directory

Options:
  -h, --help      prints this
`;

const EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.html'];
const SKIPPED_DIRS = new Set(['node_modules', 'dist']);
const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));
const HELP = ['-h', '--help'];

/** @param {string} file @returns {string} relative to the working directory, in POSIX form */
const shown = (file) => path.relative(process.cwd(), file).split(path.sep).join('/');

/** @param {string} dir @param {string[]} files the source files below `dir`, appended */
function walk(dir, files) {
  for (const item of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (!SKIPPED_DIRS.has(item.name) && !item.name.startsWith('.')) walk(full, files);
    } else if (item.isFile() && EXTENSIONS.includes(path.extname(item.name))) files.push(full);
  }
}

/** @param {string[]} paths as given; none for `src/` and `index.html` @returns {string[]} */
function sourceFiles(paths) {
  const roots = paths.length > 0 ? paths : ['src', 'index.html'].filter((name) => fs.existsSync(name));
  if (roots.length === 0) throw new Error('nothing to check — give paths, or run it where src/ or index.html is');
  /** @type {string[]} */
  const files = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) throw new Error(`${root} does not exist`);
    if (fs.statSync(root).isDirectory()) walk(path.resolve(root), files);
    else files.push(path.resolve(root));
  }
  if (files.length === 0) {
    const kinds = `${EXTENSIONS.slice(0, -1).join(', ')} or ${EXTENSIONS.at(-1)}`;
    throw new Error(`nothing to check — no ${kinds} file in ${roots.join(', ')}`);
  }
  return [...new Set(files)];
}

/**
 * @returns {string | undefined} the nearest `node_modules/@spearwolf/twopoint5d` in the working directory or
 *   above it that is this very package — behind pnpm's links, too —, so that its path stays short
 */
function installedRoot() {
  const own = fs.realpathSync(PACKAGE_ROOT);
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', '@spearwolf', 'twopoint5d');
    if (fs.existsSync(candidate) && fs.realpathSync(candidate) === own) return candidate;
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** @param {string[]} args */
function check(args) {
  // what follows `--` is a path, even where it starts with a dash
  const end = args.includes('--') ? args.indexOf('--') : args.length;
  const option = args.slice(0, end).find((arg) => arg.startsWith('-'));
  if (option !== undefined) throw new Error(`unknown option ${option}`);

  const files = sourceFiles([...args.slice(0, end), ...args.slice(end + 1)]);
  /** @type {import('./handRolledCheck.mjs').HandRolledPattern[]} */
  const patterns = JSON.parse(fs.readFileSync(new URL('./hand-rolled.json', import.meta.url), 'utf8'));
  const hits = findHandRolled(
    files.map((file) => ({file: shown(file), text: fs.readFileSync(file, 'utf8')})),
    patterns,
  );

  const root = installedRoot();
  for (const {file, line, endLine, says, title, entry} of hits) {
    const lines = endLine > line ? `${line}-${endLine}` : `${line}`;
    const entryPath = root === undefined ? path.join(PACKAGE_ROOT, 'catalog', entry) : shown(path.join(root, 'catalog', entry));
    console.log(`${file}:${lines}  ${says} → ${title} (${entryPath})`);
  }
  const hitFiles = new Set(hits.map(({file}) => file)).size;
  const counted = `${hits.length} ${hits.length === 1 ? 'hint' : 'hints'} in ${hitFiles} of ${files.length} ${files.length === 1 ? 'file' : 'files'}`;
  const advice =
    hits.length > 0 ? ` — read each entry, then replace the code or mark the line "${IGNORE_MARKER}" with a reason` : '';
  console.log(`twopoint5d check: ${counted}${advice}`);
}

const [command, ...args] = process.argv.slice(2);
const options = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
if (command === undefined || HELP.includes(command) || options.some((arg) => HELP.includes(arg))) {
  process.stdout.write(USAGE);
} else if (command === 'check') {
  try {
    check(args);
  } catch (error) {
    console.error(`twopoint5d check: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  }
} else {
  console.error(`twopoint5d: unknown command ${command} — the commands are: check`);
  process.exit(2);
}
