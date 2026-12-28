import {Box3, Vector3} from 'three/webgpu';
import {assertFinite} from './assertFinite.js';
import {assertPositiveFinite} from './assertPositiveFinite.js';
import {describeValue} from './describeValue.js';
import {isRecord} from './isRecord.js';

/** A rectangle on the ground, its middle and its sides along x and z: what a `Water` or a `GrassField` keeps to. */
export interface GroundArea {
  readonly x: number;
  readonly z: number;
  /** The side along x. */
  readonly width: number;
  /** The side along z. */
  readonly depth: number;
}

/** The area as a box of no height at y = 0, or an error in the name of `subject`. */
export function readGroundArea(area: unknown, subject: string): Box3 {
  if (!isRecord(area)) {
    throw new TypeError(`${subject}: area must be an object {x, z, width, depth}, got ${describeValue(area)}`);
  }
  const x = assertFinite(area['x'], subject, 'area.x');
  const z = assertFinite(area['z'], subject, 'area.z');
  const width = assertPositiveFinite(area['width'], subject, 'area.width');
  const depth = assertPositiveFinite(area['depth'], subject, 'area.depth');
  return new Box3(new Vector3(x - width / 2, 0, z - depth / 2), new Vector3(x + width / 2, 0, z + depth / 2));
}
