import {describe, expect, it} from 'vitest';
import {type IDemo, loadMetadataForDemos} from '~demos/utils/loadMetadataForDemos';
import {assetKinds} from '../site/catalogVocabulary.js';
import {assetChips, lookbookStrip, SHOWCASE_DEMOS, WORLDS} from './landingData.js';

describe('the asset chips of the landing page', () => {
  it('lists the seven asset chips in the order of the page', () => {
    expect(assetChips().map((c) => c.label)).toEqual([
      'grid sheet',
      'Aseprite',
      'TexturePacker',
      'layered art',
      '8 directions',
      'GLB',
      'bitmap font',
    ]);
  });

  it('links every chip to its "I have" view of the atlas', () => {
    for (const chip of assetChips()) expect(chip.href).toMatch(/\/atlas\/#i-have-[a-z0-9-]+$/);
  });

  it('links only kinds the catalog knows, each once', () => {
    const known = new Set(assetKinds.map((kind) => `i-have-${kind.id}`));
    const anchors = assetChips().map((chip) => chip.href.replace(/^.*#/, ''));
    for (const anchor of anchors) expect(known).toContain(anchor);
    expect(new Set(anchors).size).toBe(anchors.length);
  });
});

describe('the lookbook strip of the landing page', () => {
  const demosNamed = (...names: string[]) => names.map((name) => ({id: `_${name}`}) as IDemo);

  it('counts the demos and shows the showcase in its own order', () => {
    const demos = demosNamed(...Array.from({length: 49}, (_, i) => `d${i}`));
    const strip = lookbookStrip(demos, ['d7', 'd3', 'd41', 'd0', 'd12']);
    expect(strip).toMatchObject({count: 49, more: 44});
    expect(strip.shown.map((d) => d.id)).toEqual(['_d7', '_d3', '_d41', '_d0', '_d12']);
  });

  it('refuses a showcase id that is no demo', () => {
    expect(() => lookbookStrip(demosNamed('a', 'b'), ['a', 'gone'])).toThrow(/^lookbookStrip: .*"gone"/);
  });

  it('shows the eight demos of the showcase, all of which the lookbook has', () => {
    const {demos} = loadMetadataForDemos();
    expect(SHOWCASE_DEMOS).toEqual([
      'hacker-wood',
      'boomer-shooter-corridor',
      'palm-grove',
      'stage-masks-heat-haze',
      'platformer',
      'stage-art-machine',
      'instanced-quads',
      'cardboard-parade',
    ]);
    const strip = lookbookStrip(demos);
    expect(strip.shown.map((d) => d.previewImage)).toEqual(SHOWCASE_DEMOS.map((name) => `${name}.webp`));
    expect(strip.more).toBe(demos.length - 8);
  });
});

describe('the worlds of the landing page', () => {
  it('shows a demo of the lookbook for every block, each once and none of them on the wall of posters', () => {
    const names = WORLDS.map(({demo}) => demo);
    expect(lookbookStrip(loadMetadataForDemos().demos, names).shown).toHaveLength(7);
    expect(new Set([...names, ...SHOWCASE_DEMOS]).size).toBe(names.length + SHOWCASE_DEMOS.length);
  });
});
