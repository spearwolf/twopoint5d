// The credits of the site, `apps/lookbook/src/data/credits.json`, beside the files the site ships
// and the art the code of each demo names.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {demosDir} from './lookbookDemos.mjs';

export const lookbookDir = fileURLToPath(new URL('../../apps/lookbook/', import.meta.url));
const srcDir = path.join(lookbookDir, 'src');
const ASSETS = 'public/assets/';

/**
 * @typedef {{
 *   id: string, title: string, origin: string, license: string, by?: string, tools?: string[], files?: string[],
 *   demos?: string[], note?: string, links?: {label: string, url: string}[], image?: string, packages?: string[],
 * }} Credit
 * @typedef {{name: string, by: string, license: string, url: string, packages: string[], files?: string[]}} Software
 * @type {{licenses: Record<string, {name: string, url?: string, text?: string}>, credits: Credit[], software: Software[]}}
 */
export const catalog = JSON.parse(fs.readFileSync(path.join(srcDir, 'data/credits.json'), 'utf8'));

const read = (/** @type {string} */ file) => fs.readFileSync(file, 'utf8');

/** @param {string[]} args @returns {string[]} */
const gitFiles = (args) =>
  execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...args], {
    cwd: lookbookDir,
    encoding: 'utf8',
  })
    .split('\0')
    .filter((file) => file && fs.existsSync(path.join(lookbookDir, file)));

const publicFiles = gitFiles(['public']);

/** @returns {string[]} the files the site ships, relative to `apps/lookbook/`: `public/`, the images a source
 *   imports and the images of the guides */
export function shippedFiles() {
  const sources = gitFiles(['src'])
    .filter((file) => /\.(astro|ts|css)$/.test(file))
    .map((file) => read(path.join(lookbookDir, file)))
    .join('\n');
  const imported = gitFiles(['src/images']).filter((file) => sources.includes(file.slice('src/'.length)));
  // git names them from the directory it runs in, `../../packages/…`
  return [...publicFiles, ...imported, ...gitFiles(['../../packages/twopoint5d/docs/images'])];
}

/** @param {string} file @param {string} [specifier] @returns {string | undefined} the file an import of the app leads to */
function resolveImport(file, specifier = '') {
  const base = specifier.startsWith('~demos/')
    ? path.join(srcDir, 'demos', specifier.slice('~demos/'.length))
    : specifier.startsWith('.')
      ? path.resolve(path.dirname(file), specifier)
      : undefined;
  if (!base) return undefined;
  return [base, `${base}.ts`, base.replace(/\.js$/, '.ts')].find(
    (candidate) => /\.ts$/.test(candidate) && fs.existsSync(candidate),
  );
}

/** @param {string} id @returns {string} the code of a demo page and of all it imports from the app, without comments */
function demoCode(id) {
  /** @type {Set<string>} */
  const files = new Set([path.join(demosDir, `${id}.astro`)]);
  // a set grows while it is walked
  for (const file of files) {
    for (const [, specifier] of read(file).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolveImport(file, specifier);
      if (next) files.add(next);
    }
  }
  return [...files].map((file) => read(file).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')).join('\n');
}

/** @type {{items: Record<string, {imageUrl?: string, atlasUrl?: string}>}} */
const textures = JSON.parse(read(path.join(lookbookDir, ASSETS, 'textures.json')));

const escaped = (/** @type {string} */ text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The art a demo loads, read off its code: an item of `textures.json` by its name, a file at the top of
 * `public/assets/` by its own, and one in a directory by its name beside a path that names the directory —
 * or by its ending, where the code puts the name together, as in `dir/${id}.png`.
 *
 * @param {string} id
 * @returns {string[]} relative to `apps/lookbook/`
 */
export function demoAssets(id) {
  const code = demoCode(id);
  const has = (/** @type {string} */ pattern) => new RegExp(pattern).test(code);
  const fromCatalog = Object.entries(textures.items)
    .filter(([name]) => has(`['"\`]${name}['"\`]`))
    .map(([, {imageUrl, atlasUrl}]) => `${ASSETS}${imageUrl ?? atlasUrl}`);
  const named = publicFiles.filter((file) => {
    if (!file.startsWith(ASSETS) || file === `${ASSETS}textures.json`) return false;
    const rel = file.slice(ASSETS.length);
    const {dir, base, ext} = path.posix.parse(rel);
    const name = `(?<![\\w-])${escaped(base)}(?![\\w-])`;
    if (dir === '') return has(name);
    if (has(`${escaped(dir)}/\\$\\{\\w+\\}${escaped(ext)}`)) return true;
    // the directory in a path, or alone in a constant that the code puts before its names
    return has(`(?<![\\w-])${escaped(dir)}/|= ['"\`]([\\w-]+/)*${escaped(dir)}['"\`]`) && has(name);
  });
  return [...new Set([...fromCatalog, ...named])];
}
