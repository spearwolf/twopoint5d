import type {Color, ColorRepresentation} from 'three/webgpu';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {readColor} from '../utils/readColor.js';
import {SUMMER_SHADE, SUMMER_SUNLIGHT} from '../utils/summerDay.js';

/** How the grass is lit: what may change while the field stands in the scene, through `GrassField#setLook()`. */
export interface GrassLook {
  /** The light of the sun on the grass; a `Color` may be brighter than white. */
  readonly sunColor: ColorRepresentation;
  /** The light that is left in the shade. */
  readonly shade: ColorRepresentation;
  /** The colour of the seed heads that `ears` sets. */
  readonly earColor: ColorRepresentation;
  /** How much a gust brightens what it bends, 0 not at all: the waves of light that run over a meadow. */
  readonly shine: number;
}

/** A clear summer day, the light of a `Water` by default. */
export const SUMMER_DAY: GrassLook = {
  sunColor: SUMMER_SUNLIGHT,
  shade: SUMMER_SHADE,
  earColor: '#fbf3cf',
  shine: 1,
};

const COLORS = ['sunColor', 'shade', 'earColor'] as const;

/** A look with its colours read. */
export interface ReadGrassLook extends Partial<Record<(typeof COLORS)[number], Color>> {
  shine?: number;
}

/** Reads the parts of a look that are there, or throws in the name of `subject`. */
export function readGrassLook(look: Partial<GrassLook>, subject: string): ReadGrassLook {
  const read: ReadGrassLook = {};
  for (const name of COLORS) if (look[name] !== undefined) read[name] = readColor(look[name], subject, name);
  if (look.shine !== undefined) read.shine = assertFiniteAtLeast(look.shine, subject, 'shine', 0);
  return read;
}
