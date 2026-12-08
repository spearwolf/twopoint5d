// The agent package inside the npm package: CAPABILITIES.md, the feature catalog, the guides
// with their images, the skill and the command `twopoint5d` in `bin/`, written next to `lib/`
// into `dist/`.
import fs from 'node:fs';
import path from 'node:path';
import {readCatalog} from '../catalog/readCatalog.mjs';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {capabilityMap} from './capabilityMap.mjs';
import {rewritePackageLinks} from './packageLinks.mjs';

const OWNED = ['CAPABILITIES.md', 'bin', 'catalog', 'docs', 'skills'];

/**
 * @param {unknown} value
 * @returns {import('./capabilityMap.mjs').Kind[]}
 */
function kindList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const {id, title, description} = /** @type {Record<string, unknown>} */ (item ?? {});
    return {id: String(id), title: String(title), description: String(description ?? '')};
  });
}

/**
 * @param {unknown} value
 * @returns {{id: string, title: string}[]}
 */
function topicList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const {id, title} = /** @type {Record<string, unknown>} */ (item ?? {});
    return {id: String(id), title: String(title)};
  });
}

/**
 * @param {string} dir
 * @returns {string[]} every file below `dir`, relative to it, in POSIX form
 */
function listFiles(dir) {
  return fs
    .readdirSync(dir, {recursive: true, withFileTypes: true})
    .filter((item) => item.isFile())
    .map((item) => path.relative(dir, path.join(item.parentPath, item.name)).split(path.sep).join('/'));
}

/**
 * Writes CAPABILITIES.md, bin/, catalog/, docs/ and skills/ into `packageRoot`; removes those first.
 * @param {{repoRoot: string, projectRoot: string, packageRoot: string, version: string}} options
 * @returns {string[]} the written files, relative to `packageRoot`, sorted
 */
export function writeAgentPackage({repoRoot, projectRoot, packageRoot, version}) {
  for (const name of OWNED) fs.rmSync(path.join(packageRoot, name), {recursive: true, force: true});

  /** @type {string[]} */
  const written = [];
  /**
   * @param {string} file relative to `packageRoot`
   * @param {string | Buffer} content
   */
  const write = (file, content) => {
    const target = path.join(packageRoot, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, content);
    written.push(file);
  };
  /**
   * @param {string} from directory below `projectRoot`
   * @param {string} to directory below `packageRoot`
   */
  const copyTree = (from, to) => {
    const sourceDir = path.join(projectRoot, from);
    for (const file of listFiles(sourceDir)) write(`${to}/${file}`, fs.readFileSync(path.join(sourceDir, file)));
  };

  const catalogDir = path.join(projectRoot, 'catalog');
  const {entries, topics, kinds} = readCatalog(catalogDir);
  const {assets, builds} = /** @type {{assets?: unknown, builds?: unknown}} */ (kinds ?? {});
  write(
    'CAPABILITIES.md',
    capabilityMap({entries, topics: topicList(topics), kinds: {assets: kindList(assets), builds: kindList(builds)}, version}),
  );

  for (const entry of entries) write(`catalog/${entry.file}`, fs.readFileSync(path.join(catalogDir, entry.file)));
  for (const name of ['topics.yaml', 'kinds.yaml']) {
    if (fs.existsSync(path.join(catalogDir, name))) write(`catalog/${name}`, fs.readFileSync(path.join(catalogDir, name)));
  }

  // what the package carries: the guides, their images and the catalog
  const projectPath = path.relative(repoRoot, projectRoot).split(path.sep).join('/');
  const guidesDir = `${projectPath}/docs/`;
  const shippedGuides = new Set(GUIDE_FILES.map((guide) => `${guidesDir}${guide}`));
  const shipped = (/** @type {string} */ repoPath) =>
    shippedGuides.has(repoPath) || repoPath.startsWith(`${guidesDir}images/`) || repoPath.startsWith(`${projectPath}/catalog/`);
  for (const guide of GUIDE_FILES) {
    const markdown = fs.readFileSync(path.join(projectRoot, 'docs', guide), 'utf8');
    write(`docs/${guide}`, rewritePackageLinks(markdown, {file: `${guidesDir}${guide}`, shipped, ref: `v${version}`}));
  }
  copyTree('docs/images', 'docs/images');
  copyTree('skills/using-twopoint5d', 'skills/using-twopoint5d');

  // the command and the patterns its check matches, collected from the entries
  /** @type {import('./handRolledCheck.mjs').HandRolledPattern[]} */
  const handRolled = entries.flatMap(({file, data}) => {
    const {title, handRolled = []} = /** @type {{title: string, handRolled?: {pattern: string, says: string}[]}} */ (data);
    return handRolled.map(({pattern, says}) => ({entry: file, title, pattern, says}));
  });
  write('bin/hand-rolled.json', `${JSON.stringify(handRolled, null, 2)}\n`);
  for (const name of ['twopoint5d.mjs', 'handRolledCheck.mjs'])
    write(`bin/${name}`, fs.readFileSync(path.join(import.meta.dirname, name)));

  return written.sort();
}
