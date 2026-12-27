// Who made what the site shows, and under which license: `data/credits.json`, for the dialog of a demo and
// for the page /credits/. `scripts/lookbook/assetCredits.test.mjs` holds the catalog to the files the site
// ships and to the art the demos load.
import catalog from '../data/credits.json' with {type: 'json'};

export type Origin = 'own' | 'ai' | 'code' | 'other';

export interface License {
  name: string;
  url?: string;
  /** what it allows, in one line */
  text?: string;
}

/** A group of files of one origin, one maker and one license. */
export interface Credit {
  id: string;
  title: string;
  origin: Origin;
  license: string;
  /** who made it; without it the maintainer */
  by?: string;
  tools?: string[];
  /** globs, relative to `apps/lookbook/` */
  files?: string[];
  /** the ids of the demos that load it */
  demos?: string[];
  note?: string;
  links?: {label: string; url: string}[];
  /** a picture of it below `public/`; without it the card of its first demo stands for it */
  image?: string;
  /** the npm packages it comes from */
  packages?: string[];
}

export interface Software {
  name: string;
  by: string;
  license: string;
  url: string;
  packages: string[];
  files?: string[];
}

export const MAINTAINER = 'Wolfger Schramm';

export const credits = catalog.credits as Credit[];
export const software = catalog.software as Software[];

export const ORIGINS: {origin: Origin; label: string; text: string}[] = [
  {origin: 'own', label: 'Made by spearwolf', text: 'Art of the maintainer, some of it older than the library.'},
  {
    origin: 'ai',
    label: 'AI-generated',
    text: 'Image models painted it, prompted and picked by the maintainer. Code often cut it, dyed it or modelled on.',
  },
  {
    origin: 'code',
    label: 'Drawn by code',
    text: 'Scripts paint, model and render it, most of them in Blender. Claude wrote them, directed by the maintainer.',
  },
  {origin: 'other', label: 'Made by others', text: 'Fonts, icons and marks, each under the license of its maker.'},
];

export const originLabel = (origin: Origin): string => ORIGINS.find((entry) => entry.origin === origin)!.label;

export function licenseOf({license}: Pick<Credit, 'license'>): License {
  const found = (catalog.licenses as Record<string, License>)[license];
  if (!found) throw new Error(`credits.json: there is no license "${license}"`);
  return found;
}

/** The line under the title: who made it, and with what. */
export function makerOf({origin, by, tools, license}: Credit): string {
  const maker = by ?? MAINTAINER;
  const made = origin === 'ai' || origin === 'code' ? `directed by ${maker}` : maker;
  const line = license === 'all-rights-reserved' ? `© ${made}` : made;
  return tools ? `${tools.join(', ')}; ${line}` : line;
}

/** @param id the name of the demo page */
export const creditsOfDemo = (id: string): Credit[] => credits.filter(({demos}) => demos?.includes(id));

/** The path of the picture that stands for it, relative to the root of the site; a font has none. */
export const pictureOf = ({image, demos}: Credit): string | undefined =>
  image?.replace(/^public\//, '') ?? (demos?.[0] && `images/demo-preview/${demos[0]}.webp`);
