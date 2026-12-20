import {add, dot, fract, mix, mul, sin, sub, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';

/**
 * The hash of an integer cell corner, in [0, 1): deterministic frame after frame on one device and engine,
 * with no texture to wait for; not the same across browsers and GPUs, since sin() of large arguments is
 * not specified to the bit.
 * @internal
 */
export const cellHash = (corner: Node<'vec3'>): Node<'float'> =>
  fract(mul(sin(dot(corner, vec3(127.1, 311.7, 74.7))), 43758.5453)) as Node<'float'>;

/** A deterministic 3D value noise in [0, 1]: the hash of the eight corners of the cell, blended smoothly. */
export const valueNoise = (point: Node<'vec3'>): Node<'float'> => {
  const cell = point.floor();
  const local = fract(point);
  const t = mul(mul(local, local), sub(3, mul(2, local)));
  const corner = (x: number, y: number, z: number) => cellHash(add(cell, vec3(x, y, z)) as Node<'vec3'>);
  const along = (a: Node<'float'>, b: Node<'float'>, k: Node<'float'>) => mix(a, b, k) as Node<'float'>;
  const plane = (z: number) =>
    along(along(corner(0, 0, z), corner(1, 0, z), t.x), along(corner(0, 1, z), corner(1, 1, z), t.x), t.y);
  return along(plane(0), plane(1), t.z);
};
