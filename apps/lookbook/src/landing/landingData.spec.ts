import {describe, expect, it} from 'vitest';
import type {IDemo} from '~demos/utils/loadMetadataForDemos';
import {assetKinds} from '../site/catalogVocabulary.js';
import {assetChips, lookbookStrip} from './landingData.js';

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
  it('counts the demos and shows five', () => {
    const demos = Array.from({length: 49}, (_, i) => ({id: `d${i}`, order: 49 - i}) as IDemo);
    const strip = lookbookStrip(demos);
    expect(strip).toMatchObject({count: 49, more: 44});
    expect(strip.shown.map((d) => d.id)).toEqual(['d48', 'd47', 'd46', 'd45', 'd44']);
  });

  it('keeps the order of the list for demos without an order, and leaves the list as it was', () => {
    const demos = [{id: 'b'}, {id: 'a', order: -1}, {id: 'c'}] as IDemo[];
    const strip = lookbookStrip(demos);
    expect(strip.shown.map((d) => d.id)).toEqual(['a', 'b', 'c']);
    expect(strip.more).toBe(0);
    expect(demos.map((d) => d.id)).toEqual(['b', 'a', 'c']);
  });
});
