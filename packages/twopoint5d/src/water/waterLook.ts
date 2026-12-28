import {Color, type ColorRepresentation} from 'three/webgpu';
import {assertFiniteAtLeast} from '../utils/assertFiniteAtLeast.js';
import {describeValue} from '../utils/describeValue.js';
import {isFiniteNumber} from '../utils/isFiniteNumber.js';
import {isRecord} from '../utils/isRecord.js';

/** How a `Water` looks: what may change while it lies in the scene, through `Water#setLook()`. */
export interface WaterLook {
  /** The colour of the water where it is shallow: what it puts in place of the light it takes away. */
  readonly shallow: ColorRepresentation;
  /** The colour it sinks into with the depth. */
  readonly deep: ColorRepresentation;
  /**
   * How fast the water takes the light away, per metre and as red, green and blue: small numbers are clear water, 5 and
   * more hide the bed within a hand's breadth.
   */
  readonly absorption: readonly [red: number, green: number, blue: number];
  /** What lies on the water where it mirrors nothing: with `mirror: false`. */
  readonly sky: ColorRepresentation;
  /** How much the water mirrors when one looks straight down, 0 to 1. At a flat glance it mirrors nearly all, whatever this says. */
  readonly reflectivity: number;
  /** A factor on the height of the waves; 0 is a still pond. */
  readonly swell: number;
  /** A factor on the ripples that turn the light; 0 is glass. */
  readonly ripples: number;
  /** How much foam lies along the shore; 0 is none. Above 0 it needs a `groundHeight`. */
  readonly foam: number;
  /** The colour of the foam. */
  readonly foamColor: ColorRepresentation;
  /** The light of the sun on the water and in its sparks; a `Color` may be brighter than white. */
  readonly sunColor: ColorRepresentation;
  /** The light that is left in the shade. */
  readonly shade: ColorRepresentation;
}

/** A clear lake under a summer sky; `foam` is 1 where the ground is known. */
export const CLEAR_LAKE: Omit<WaterLook, 'foam'> = {
  shallow: '#2fa79a',
  deep: '#125a86',
  absorption: [0.4, 0.09, 0.07],
  sky: '#a4cfe6',
  reflectivity: 0.03,
  swell: 1,
  ripples: 1,
  foamColor: '#e4edfd',
  sunColor: new Color(1.16, 1.08, 0.86),
  shade: new Color(0.38, 0.56, 0.72),
};

const COLORS = ['shallow', 'deep', 'sky', 'foamColor', 'sunColor', 'shade'] as const;
const FACTORS = ['swell', 'ripples', 'foam'] as const;

/** A look with its colours read. */
export type ReadLook = {-readonly [K in keyof WaterLook]?: K extends (typeof COLORS)[number] ? Color : WaterLook[K]};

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
export function readLook(look: Partial<WaterLook>, subject: string, knowsGround: boolean): ReadLook {
  const read: ReadLook = {};
  for (const name of COLORS) if (look[name] !== undefined) read[name] = readColor(look[name], subject, name);
  for (const name of FACTORS) if (look[name] !== undefined) read[name] = assertFiniteAtLeast(look[name], subject, name, 0);
  if (read.foam !== undefined && read.foam > 0 && !knowsGround) {
    throw new RangeError(
      `${subject}: foam above 0 needs a groundHeight, which tells the water where its shore is, got ${read.foam}`,
    );
  }
  const {reflectivity, absorption} = look;
  if (reflectivity !== undefined) {
    if (!isFiniteNumber(reflectivity) || reflectivity < 0 || reflectivity > 1) {
      throw new RangeError(`${subject}: reflectivity must be a finite number from 0 to 1, got ${describeValue(reflectivity)}`);
    }
    read.reflectivity = reflectivity;
  }
  if (absorption !== undefined) {
    if (!Array.isArray(absorption) || absorption.length !== 3 || !absorption.every((rate) => isFiniteNumber(rate) && rate >= 0)) {
      throw new RangeError(
        `${subject}: absorption must be three finite numbers of 0 or more, [red, green, blue], got ${describeValue(absorption)}`,
      );
    }
    read.absorption = absorption;
  }
  return read;
}
