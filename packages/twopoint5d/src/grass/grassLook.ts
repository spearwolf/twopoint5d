import {Color, type ColorRepresentation} from 'three/webgpu';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isRecord} from '../utils/isRecord.js';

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
  sunColor: new Color(1.16, 1.08, 0.86),
  shade: new Color(0.38, 0.56, 0.72),
  earColor: '#fbf3cf',
  shine: 1,
};

const COLORS = ['sunColor', 'shade', 'earColor'] as const;

/** A look with its colours read. */
export interface ReadGrassLook extends Partial<Record<(typeof COLORS)[number], Color>> {
  shine?: number;
}

function readColor(value: unknown, subject: string, name: string): Color {
  const color = new Color();
  // three.js warns of a name it does not know and leaves the colour as it was
  color.r = Number.NaN;
  if (isFiniteNumber(value) || typeof value === 'string' || (isRecord(value) && value['isColor'] === true)) {
    color.set(value as ColorRepresentation);
  }
  const {r, g, b} = color;
  if (!(r >= 0 && g >= 0 && b >= 0 && r + g + b < Number.POSITIVE_INFINITY)) {
    throw new TypeError(
      `${subject}: ${name} must be a color — a hex number, a CSS color or a three.js Color —, got ${describeValue(value)}`,
    );
  }
  return color;
}

/** Reads the parts of a look that are there, or throws in the name of `subject`. */
export function readGrassLook(look: Partial<GrassLook>, subject: string): ReadGrassLook {
  const read: ReadGrassLook = {};
  for (const name of COLORS) if (look[name] !== undefined) read[name] = readColor(look[name], subject, name);
  if (look.shine !== undefined) read.shine = assertFiniteAtLeast(look.shine, subject, 'shine', 0);
  return read;
}
