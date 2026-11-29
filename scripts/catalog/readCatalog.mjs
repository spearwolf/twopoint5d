// The feature catalog as the checks see it: one Markdown file per feature at
// `catalog/<topic>/<id>.md` with YAML frontmatter, plus the vocabulary files `topics.yaml`,
// `kinds.yaml` and `plumbing.yaml` at the catalog root. This module only reads; what the
// frontmatter has to hold is the business of the validation.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'yaml';

export const catalogDir = fileURLToPath(new URL('../../packages/twopoint5d/catalog/', import.meta.url));

/**
 * @typedef {{file: string, dir: string, data: unknown, lead: string, sections: string[], body: string}} CatalogEntry
 * `file` is relative to the catalog in POSIX form, `dir` the name of its topic directory,
 * `data` the parsed frontmatter as it is, `lead` the trimmed text before the first `## `
 * heading, `sections` the `## ` headings in order, `body` the text after the frontmatter.
 */

/** @typedef {{id: string, title: string, description: string}} Kind */

/**
 * @param {string} message
 * @param {unknown} [cause]
 */
function fail(message, cause) {
  return new Error(`readCatalog: ${message}`, {cause});
}

/**
 * @param {string} dir
 * @param {string} name
 * @param {unknown} empty what a missing file stands for
 * @returns {any}
 */
function readVocabulary(dir, name, empty) {
  const full = path.join(dir, name);
  if (!fs.existsSync(full)) return empty;
  try {
    return parse(fs.readFileSync(full, 'utf8')) ?? empty;
  } catch (error) {
    throw fail(`${full}: ${error instanceof Error ? error.message : String(error)}`, error);
  }
}

/**
 * @param {string} full absolute path, for the messages
 * @param {string} text
 * @returns {{data: unknown, lead: string, sections: string[], body: string}}
 */
function parseEntry(full, text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== '---') throw fail(`${full}: no frontmatter, the file has to start with a line "---"`);
  const end = lines.indexOf('---', 1);
  if (end < 0) throw fail(`${full}: the frontmatter is not closed by a line "---"`);

  let data;
  try {
    data = parse(lines.slice(1, end).join('\n'));
  } catch (error) {
    throw fail(`${full}: ${error instanceof Error ? error.message : String(error)}`, error);
  }

  const body = lines.slice(end + 1);
  const firstSection = body.findIndex((line) => line.startsWith('## '));
  const leadLines = firstSection < 0 ? body : body.slice(0, firstSection);
  const sections = body.filter((line) => line.startsWith('## ')).map((line) => line.slice(3).trim());
  return {data, lead: leadLines.join('\n').trim(), sections, body: body.join('\n')};
}

/**
 * @param {string} [dir] the catalog directory; a spec hands in one of its own
 * @returns {{
 *   entries: CatalogEntry[],
 *   topics: {id: string, title: string}[],
 *   kinds: {assets: Kind[], builds: Kind[]},
 *   plumbing: {name: string, reason: string}[],
 * }}
 */
export function readCatalog(dir = catalogDir) {
  /** @type {CatalogEntry[]} */
  const entries = [];
  const topicDirs = fs
    .readdirSync(dir, {withFileTypes: true})
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .sort();
  for (const topicDir of topicDirs) {
    const files = fs
      .readdirSync(path.join(dir, topicDir), {withFileTypes: true})
      .filter((item) => item.isFile() && item.name.endsWith('.md'))
      .map((item) => item.name)
      .sort();
    for (const name of files) {
      const full = path.join(dir, topicDir, name);
      entries.push({file: `${topicDir}/${name}`, dir: topicDir, ...parseEntry(full, fs.readFileSync(full, 'utf8'))});
    }
  }

  const kinds = readVocabulary(dir, 'kinds.yaml', {});
  return {
    entries,
    topics: readVocabulary(dir, 'topics.yaml', []),
    kinds: {assets: kinds.assets ?? [], builds: kinds.builds ?? []},
    plumbing: readVocabulary(dir, 'plumbing.yaml', []),
  };
}
