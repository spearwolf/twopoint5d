import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, before, describe, it} from 'node:test';
import {readCatalog} from '../catalog/readCatalog.mjs';
import {writeAgentPackage} from './writeAgentPackage.mjs';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const projectRoot = path.join(repoRoot, 'packages/twopoint5d');

describe('writeAgentPackage()', () => {
  /** @type {string} */
  let packageRoot;
  /** @type {string[]} */
  let written;

  before(() => {
    packageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-package-'));
    // a leftover of an earlier build has to go
    fs.mkdirSync(path.join(packageRoot, 'skills'));
    fs.writeFileSync(path.join(packageRoot, 'skills/stale.md'), 'old');
    fs.mkdirSync(path.join(packageRoot, 'bin'));
    fs.writeFileSync(path.join(packageRoot, 'bin/stale.mjs'), 'old');
    written = writeAgentPackage({repoRoot, projectRoot, packageRoot, version: '9.9.9'});
  });

  after(() => fs.rmSync(packageRoot, {recursive: true, force: true}));

  const read = (/** @type {string} */ file) => fs.readFileSync(path.join(packageRoot, file), 'utf8');

  it('writes the capability map, which names the catalog entries', () => {
    assert.match(read('CAPABILITIES.md'), /catalog\/animation\/frame-based-animations\.md/);
  });

  it('rewrites the links of a guide that leave the shipped set', () => {
    // the brief named display.md, which links no source file; sprites.md does
    const sprites = read('docs/sprites.md');
    assert.ok(!sprites.includes('](../src/'));
    assert.ok(sprites.includes('blob/v9.9.9/packages/twopoint5d/src/'));
  });

  it('keeps the links between shipped guides', () => {
    // sprites.md links text.md, display.md links textures.md; the brief named sprites.md for textures.md, which it does not link
    assert.match(read('docs/sprites.md'), /\]\(text\.md\)/);
    assert.match(read('docs/display.md'), /\]\(textures\.md\)/);
  });

  it('copies every file of docs/images', () => {
    const imagesDir = path.join(projectRoot, 'docs/images');
    const expected = fs.readdirSync(imagesDir, {recursive: true, withFileTypes: true}).filter((item) => item.isFile());
    assert.ok(expected.length > 0);
    for (const item of expected) {
      const relative = path.relative(imagesDir, path.join(item.parentPath, item.name));
      assert.ok(fs.existsSync(path.join(packageRoot, 'docs/images', relative)), relative);
    }
  });

  it('copies the catalog and the skill', () => {
    assert.ok(fs.existsSync(path.join(packageRoot, 'catalog/topics.yaml')));
    assert.ok(fs.existsSync(path.join(packageRoot, 'catalog/kinds.yaml')));
    assert.ok(fs.existsSync(path.join(packageRoot, 'skills/using-twopoint5d/SKILL.md')));
  });

  it('removes what an earlier run left in its directories', () => {
    assert.ok(!fs.existsSync(path.join(packageRoot, 'skills/stale.md')));
    assert.ok(!fs.existsSync(path.join(packageRoot, 'bin/stale.mjs')));
  });

  it('writes the command and its two modules into bin/', () => {
    for (const file of ['bin/twopoint5d.mjs', 'bin/handRolledCheck.mjs', 'bin/hand-rolled.json'])
      assert.ok(written.includes(file), file);
    assert.equal(read('bin/twopoint5d.mjs'), fs.readFileSync(path.join(import.meta.dirname, 'twopoint5d.mjs'), 'utf8'));
  });

  it('collects every handRolled pattern of the catalog into bin/hand-rolled.json, without the samples', () => {
    const expected = readCatalog(path.join(projectRoot, 'catalog')).entries.flatMap(({file, data}) => {
      const {title, handRolled = []} = /** @type {{title: string, handRolled?: {pattern: string, says: string}[]}} */ (data);
      return handRolled.map(({pattern, says}) => ({entry: file, title, pattern, says}));
    });
    assert.ok(expected.length > 0);
    assert.deepEqual(JSON.parse(read('bin/hand-rolled.json')), expected);
  });

  it('answers the written files, sorted, without the maintainers docs', () => {
    assert.deepEqual(written, [...written].sort());
    assert.ok(written.includes('CAPABILITIES.md'));
    assert.ok(!written.includes('docs/architecture.md'));
    assert.ok(!fs.existsSync(path.join(packageRoot, 'docs/architecture.md')));
  });
});
