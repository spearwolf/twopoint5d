import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {afterEach, describe, it} from 'node:test';
import {readCatalog} from './readCatalog.mjs';

/** @type {string[]} */
const tmpDirs = [];

/**
 * @param {Record<string, string>} files path relative to the catalog -> content
 * @returns {string} the catalog directory
 */
function makeCatalog(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'));
  tmpDirs.push(dir);
  for (const [file, content] of Object.entries(files)) {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), {recursive: true});
    fs.writeFileSync(full, content);
  }
  return dir;
}

const entryText =
  '---\nid: display\ntitle: Display\n---\n\nThe lead paragraph.\n\n## Good for\n\nA.\n\n## Not for\n\nB.\n\n## Saves you from\n\nC.\n';

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, {recursive: true, force: true});
});

describe('readCatalog', () => {
  it('reads an entry with its frontmatter, lead and sections', () => {
    const {entries} = readCatalog(makeCatalog({'display/display.md': entryText}));
    assert.equal(entries.length, 1);
    const [entry] = entries;
    assert.equal(entry?.file, 'display/display.md');
    assert.equal(entry?.dir, 'display');
    assert.deepEqual(entry?.data, {id: 'display', title: 'Display'});
    assert.deepEqual(entry?.sections, ['Good for', 'Not for', 'Saves you from']);
    assert.equal(entry?.lead, 'The lead paragraph.');
    assert.equal(entry?.body.trim(), entryText.slice(entryText.indexOf('The lead')).trim());
  });

  it('skips README.md, the yaml files and Markdown outside a topic directory', () => {
    const {entries} = readCatalog(makeCatalog({'README.md': '# Catalog\n', 'stray.md': entryText, 'topics.yaml': '[]\n'}));
    assert.deepEqual(entries, []);
  });

  it('parses CRLF like LF', () => {
    const lf = readCatalog(makeCatalog({'display/display.md': entryText})).entries[0];
    const crlf = readCatalog(makeCatalog({'display/display.md': entryText.replaceAll('\n', '\r\n')})).entries[0];
    assert.deepEqual(crlf?.data, lf?.data);
    assert.equal(crlf?.lead, lf?.lead);
    assert.deepEqual(crlf?.sections, lf?.sections);
  });

  it('throws with the path for a file without frontmatter', () => {
    const dir = makeCatalog({'display/broken.md': '# No frontmatter\n'});
    assert.throws(() => readCatalog(dir), /readCatalog: .*display\/broken\.md: /);
  });

  it('throws with the path for frontmatter that is not YAML', () => {
    const dir = makeCatalog({'display/broken.md': '---\nid: [unclosed\n---\n\nLead.\n'});
    assert.throws(() => readCatalog(dir), /readCatalog: .*display\/broken\.md: /);
  });

  it('treats missing vocabulary files as empty', () => {
    const catalog = readCatalog(makeCatalog({}));
    assert.deepEqual(catalog.topics, []);
    assert.deepEqual(catalog.kinds, {assets: [], builds: []});
    assert.deepEqual(catalog.plumbing, []);
  });

  it('hands on a vocabulary file of the wrong shape as it is', () => {
    const catalog = readCatalog(makeCatalog({'kinds.yaml': '- single-image\n', 'plumbing.yaml': 'Stray\n'}));
    assert.deepEqual(catalog.kinds, ['single-image']);
    assert.equal(catalog.plumbing, 'Stray');
  });

  it('reads the real vocabulary', () => {
    const {topics, kinds} = /** @type {any} */ (readCatalog());
    assert.equal(topics.length, 15);
    assert.equal(kinds.assets.length, 8);
    assert.equal(kinds.builds.length, 10);
  });
});
