import {
  cameraPosition,
  cameraProjectionMatrix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  mul,
  normalize,
  select,
  vec3,
  vec4,
} from 'three/tsl';
import type {Node} from 'three/webgpu';

import {matrixColumn} from './matrixColumn.js';

/**
 * The camera position in the local space of the mesh: the camera position lives in world space,
 * and the inverse world matrix of the mesh brings it over. @internal
 */
export const cameraPositionLocal = (): Node<'vec3'> => mul(modelWorldMatrixInverse, vec4(cameraPosition, 1)).xyz;

// row `row` of the model-view rotation, normalized: an axis of the camera, expressed in the
// local space of the mesh. A mesh scaled evenly by s scales the rows by s; the direction is
// exact as long as the mesh is scaled evenly on all axes
const cameraAxisLocal = (row: 'x' | 'y' | 'z'): Node<'vec3'> =>
  normalize(
    vec3(matrixColumn(modelViewMatrix, 0)[row], matrixColumn(modelViewMatrix, 1)[row], matrixColumn(modelViewMatrix, 2)[row]),
  );

/** The right axis of the camera in the local space of the mesh, a unit vector. @internal */
export const cameraRightLocal = (): Node<'vec3'> => cameraAxisLocal('x');

/** The up axis of the camera in the local space of the mesh, a unit vector. @internal */
export const cameraUpLocal = (): Node<'vec3'> => cameraAxisLocal('y');

/** The back axis of the camera — away from where it looks — in the local space of the mesh, a unit vector. @internal */
export const cameraBackLocal = (): Node<'vec3'> => cameraAxisLocal('z');

/**
 * The camera as an eye in the local space of the mesh: its position and a 1, or for an orthographic
 * camera the direction towards it and a 0.
 *
 * @internal
 */
export const cameraEyeLocal = (): Node<'vec4'> =>
  // the last element of a projection matrix is 1 for an orthographic camera and 0 for a perspective one
  select(matrixColumn(cameraProjectionMatrix, 3).w.lessThan(0.5), vec4(cameraPositionLocal(), 1), vec4(cameraBackLocal(), 0));
