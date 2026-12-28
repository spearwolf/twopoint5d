import {float, vec2} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {assertAnswersNode} from './assertAnswersNode.js';
import {assertFinite} from './assertFinite.js';
import {describeValue} from './describeValue.js';

/**
 * The height of a ground for a shader: a `Terrain`, or an object of the page with this one function. A `Water` takes it as
 * its `ground`, and a `GrassField` one that answers `height(x, z)` to the code as well.
 */
export interface GroundHeight {
  /** The height at a place, `xz` the x and z of the world, in the vertex and in the fragment stage. */
  heightNode(xz: Node<'vec2'>): Node<'float'>;
}

/**
 * The function that answers the height of `ground`, a number for level ground or an object with every call of `calls`, by
 * name as a message writes them. Refuses anything else in the name of `subject`.
 */
export function readGroundHeight(
  ground: unknown,
  subject: string,
  calls: Readonly<Record<string, string>> = {heightNode: 'heightNode(xz)'},
): GroundHeight['heightNode'] {
  if (typeof ground === 'number') {
    const level = assertFinite(ground, subject, 'ground');
    return () => float(level) as unknown as Node<'float'>;
  }
  const given = (ground ?? {}) as Record<string, unknown>;
  if (!Object.keys(calls).every((name) => typeof given[name] === 'function')) {
    const written = Object.values(calls).join(' and ');
    throw new TypeError(
      `${subject}: ground must be a height or an object with ${written}, such as a Terrain, got ${describeValue(ground)}`,
    );
  }
  const heightNode: GroundHeight['heightNode'] = (xz) => (ground as GroundHeight).heightNode(xz);
  assertAnswersNode(heightNode, subject, 'ground.heightNode', vec2(0));
  return heightNode;
}
