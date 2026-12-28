import type {Vector3} from 'three/webgpu';
import {describeValue} from './describeValue.js';

/**
 * Writes `towardsSun`, the vector to the sun a caller hands in, into `target` with a length of 1. Throws in the name of
 * `subject` for what is no three.js `Vector3` and for one that has no direction; `target` stays as it was then.
 */
export function readTowardsSun(towardsSun: unknown, subject: string, target: Vector3): void {
  if ((towardsSun as {isVector3?: unknown} | null | undefined)?.isVector3 !== true) {
    throw new TypeError(`${subject}: towardsSun must be a three.js Vector3, got ${describeValue(towardsSun)}`);
  }
  const vector = towardsSun as Vector3;
  const length = vector.length();
  if (!(length > 0 && Number.isFinite(length))) {
    throw new RangeError(
      `${subject}: towardsSun must hold finite numbers and have a length above 0, got ${describeValue(vector.toArray())}`,
    );
  }
  target.copy(vector).divideScalar(length);
}
