// What the landing page computes rather than types: the chips that lead from the art a visitor
// has to its "I have …" view of the atlas, and the cut of the demo list its lookbook strip shows.
import type {IDemo} from '~demos/utils/loadMetadataForDemos';
import {makeUrl} from '~demos/utils/makeUrl';

export interface AssetChip {
  label: string;
  href: string;
}

export interface LookbookStrip {
  /** all demos of the lookbook */
  count: number;
  /** the demos of the showcase, in its order */
  shown: IDemo[];
  /** how many the strip leaves to the lookbook itself */
  more: number;
}

/**
 * The demos the wall of posters shows before its "more" poster, by the name of their demo page (the name of
 * its preview image too), in the order of the wall: the showiest of the lookbook.
 */
export const SHOWCASE_DEMOS: readonly string[] = [
  'hacker-wood',
  'boomer-shooter-corridor',
  'palm-grove',
  'stage-masks-heat-haze',
  'platformer',
  'stage-art-machine',
  'instanced-quads',
  'cardboard-parade',
];

/**
 * The blocks of an open world, each by the word the page has for it, beside the demo that plays it and the part of its
 * preview image that a narrow slice of it shows (`object-position`).
 */
export const WORLDS: readonly {word: string; demo: string; focus: string}[] = [
  {word: 'hills', demo: 'terrace-glider', focus: '26% 50%'},
  {word: 'shade', demo: 'long-shadows', focus: '56% 50%'},
  {word: 'water', demo: 'drowned-district', focus: '50% 50%'},
  {word: 'wrecks', demo: 'dead-mile', focus: '16% 50%'},
  {word: 'wind', demo: 'rooftop-duel', focus: '44% 50%'},
  {word: 'grass', demo: 'tall-grass', focus: '34% 50%'},
  {word: 'tracks', demo: 'ash-drift', focus: '60% 50%'},
];

/**
 * The page's word for each kind of art, in the order of the page, beside the id of that kind in
 * `packages/twopoint5d/catalog/kinds.yaml` — the atlas renders it as the anchor `i-have-<id>`.
 */
const CHIPS: readonly (readonly [label: string, kind: string])[] = [
  ['grid sheet', 'sprite-sheet-grid'],
  ['Aseprite', 'aseprite-export'],
  ['TexturePacker', 'texturepacker-atlas'],
  ['layered art', 'layered-art'],
  ['8 directions', 'eight-direction-renders'],
  ['GLB', 'gltf-model'],
  ['bitmap font', 'bitmap-font'],
];

/** The asset chips of the page, each linked to its "I have …" view of the atlas. */
export const assetChips = (): AssetChip[] => CHIPS.map(([label, kind]) => ({label, href: `${makeUrl('atlas/')}#i-have-${kind}`}));

/**
 * The demos the lookbook strip shows — those of `showcase`, in its order — and how many it leaves
 * to the lookbook. A showcase name that is no demo throws: a renamed demo must not drop out of the
 * strip unnoticed.
 */
export const lookbookStrip = (demos: readonly IDemo[], showcase: readonly string[] = SHOWCASE_DEMOS): LookbookStrip => {
  // the id of a demo is its metadata file's name, `_<name>`
  const byName = new Map(demos.map((demo) => [demo.id.replace(/^_/, ''), demo]));
  const shown = showcase.map((name) => {
    const demo = byName.get(name);
    if (!demo) throw new Error(`lookbookStrip: the showcase names ${JSON.stringify(name)}, which is no demo of the lookbook`);
    return demo;
  });
  return {count: demos.length, shown, more: Math.max(0, demos.length - shown.length)};
};
