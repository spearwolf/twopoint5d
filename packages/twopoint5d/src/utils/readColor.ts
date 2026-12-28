import {Color, type ColorRepresentation} from 'three/webgpu';
import {describeValue} from './describeValue.js';
import {isFiniteNumber} from './isFiniteNumber.js';
import {isRecord} from './isRecord.js';

/**
 * Answers `value` as a `Color` of its own, one brighter than white included, and throws a `TypeError` naming subject,
 * property and value for what is no color.
 */
export function readColor(value: unknown, subject: string, name: string): Color {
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
