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
  /** the first demos by `order`, the ones the strip shows */
  shown: IDemo[];
  /** how many the strip leaves to the lookbook itself */
  more: number;
}

/** How many demos the strip shows before its "more" tile. */
const SHOWN_DEMOS = 5;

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

/** The demos the lookbook strip shows — the first five by `order` — and how many it leaves out. */
export const lookbookStrip = (demos: readonly IDemo[]): LookbookStrip => {
  // sort() is stable: demos of the same order keep the order of the list
  const shown = [...demos].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).slice(0, SHOWN_DEMOS);
  return {count: demos.length, shown, more: Math.max(0, demos.length - shown.length)};
};
