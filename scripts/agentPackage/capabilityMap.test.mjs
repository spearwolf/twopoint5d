import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {readCatalog} from '../catalog/readCatalog.mjs';
import {capabilityMap} from './capabilityMap.mjs';

/**
 * @param {{id: string, title: string, topic: string, since: string, exports?: string[], assets?: string[], builds?: string[]}} data
 * @returns {import('../catalog/readCatalog.mjs').CatalogEntry}
 */
function entry(data) {
  return {file: `${data.topic}/${data.id}.md`, dir: String(data.topic), data, lead: '', sections: [], body: ''};
}

const kinds = {
  assets: [
    {id: 'grid', title: 'Grid sprite sheet', description: 'One PNG with frames of equal size in rows and columns'},
    {id: 'font', title: 'Bitmap font', description: 'A font as an atlas of glyph images'},
  ],
  builds: [{id: 'map', title: 'Endless 2D map', description: 'A tile map without an end'}],
};
const topics = [
  {id: 'display', title: 'Display'},
  {id: 'textures', title: 'Textures and atlases'},
];
const tileSetsData = {
  id: 'tile-sets',
  title: 'Tile sets — a grid sheet cut into tiles',
  topic: 'textures',
  since: '0.21.0',
  exports: ['TileSet', 'TileSetOptions'],
  assets: ['grid'],
  builds: ['map'],
};
const tileSets = entry(tileSetsData);
const displayData = {id: 'display', title: 'Display', topic: 'display', since: '0.20.0', exports: ['Display']};
const display = entry(displayData);

/** @param {import('../catalog/readCatalog.mjs').CatalogEntry[]} entries */
const render = (entries) => capabilityMap({entries, topics, kinds, version: '0.26.0'});

const tileSetsLine =
  '- [Tile sets — a grid sheet cut into tiles](https://twopoint5d.dev/atlas/textures/tile-sets/) · `catalog/textures/tile-sets.md` · `TileSet`, `TileSetOptions`';

describe('capabilityMap', () => {
  it('the head names the check to run once the code stands', () => {
    assert.match(
      render([display]),
      /\n`npx --no twopoint5d check` names, per line of your code, the entry for what it builds by hand\.\n/,
    );
  });

  it('a line names the atlas URL, the catalog file and the exports', () => {
    const text = render([tileSets]);
    assert.ok(text.startsWith('# Capabilities of @spearwolf/twopoint5d\n\nVersion 0.26.0.'));
    assert.ok(
      text.includes(`### Grid sprite sheet\n\nOne PNG with frames of equal size in rows and columns\n\n${tileSetsLine}\n`),
    );
  });

  it('an entry with two assets stands under both kinds', () => {
    const two = entry({...tileSetsData, assets: ['grid', 'font']});
    const text = render([two]);
    assert.ok(text.includes('### Grid sprite sheet'));
    assert.ok(text.includes('### Bitmap font'));
    assert.equal(text.split(tileSetsLine).length - 1, 4); // two assets, one build, one topic
  });

  it('an entry without assets and builds stands only by topic', () => {
    const text = render([display]);
    assert.ok(text.includes('## By topic\n\n### Display'));
    assert.equal(text.split('atlas/display/display/').length - 1, 1);
    assert.ok(text.includes('## I have …\n\n## I build …\n\n## By topic'));
  });

  it('an unreleased entry is marked', () => {
    const text = render([entry({...displayData, since: 'unreleased'})]);
    assert.ok(text.includes('· `Display` · *unreleased*\n'));
    assert.ok(!render([display]).includes('*unreleased*\n'));
  });

  it('a kind without entries is left out', () => {
    const text = render([display]);
    assert.ok(!text.includes('### Bitmap font'));
    assert.ok(!text.includes('### Endless 2D map'));
    assert.ok(!text.includes('### Textures and atlases'));
  });

  it('entries are sorted by title inside a group', () => {
    const b = entry({...displayData, id: 'b', title: 'Beta'});
    const a = entry({...displayData, id: 'a', title: 'alpha'});
    const c = entry({...displayData, id: 'c', title: 'Charlie'});
    const text = render([c, b, a]);
    assert.ok(text.indexOf('[alpha]') < text.indexOf('[Beta]'));
    assert.ok(text.indexOf('[Beta]') < text.indexOf('[Charlie]'));
  });

  it('brackets in a title are escaped', () => {
    const text = render([entry({...displayData, title: 'A [b] c'})]);
    assert.ok(text.includes('[A \\[b\\] c](https://twopoint5d.dev/atlas/display/display/)'));
  });

  it('every entry of the catalog stands by topic exactly once', () => {
    const catalog = readCatalog();
    const text = capabilityMap({
      entries: catalog.entries,
      topics: /** @type {{id: string, title: string}[]} */ (catalog.topics),
      kinds: /** @type {{assets: import('./capabilityMap.mjs').Kind[], builds: import('./capabilityMap.mjs').Kind[]}} */ (
        catalog.kinds
      ),
      version: '0.0.0',
    });
    const byTopic = text.slice(text.indexOf('## By topic'));
    for (const {dir, file} of catalog.entries) {
      assert.equal(byTopic.split(`\`catalog/${file}\``).length - 1, 1, `${dir}: ${file}`);
    }
  });
});
