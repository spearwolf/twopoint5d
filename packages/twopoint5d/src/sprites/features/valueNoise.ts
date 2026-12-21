import {add, bitXor, float, floatBitsToUint, fract, ivec3, mix, mul, shiftRight, sub, uint, uvec3, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';

import {asUvec3} from '../typedNodes.js';

const MULTIPLIER = uint(1664525);
const INCREMENT = uint(1013904223);

// one pcg3d round of mixing: each component takes the product of the other two, the new x already in the next
const mixed = (v: Node<'uvec3'>): Node<'uvec3'> => {
  const x = v.x.add(v.y.mul(v.z));
  const y = v.y.add(v.z.mul(x));
  const z = v.z.add(x.mul(y));
  return uvec3(x, y, z);
};

/**
 * The hash of an integer cell corner, in [0, 1): `pcg3d` (Jarzynski & Olano 2020) on the corner's integer bits,
 * 24 of them in the answer. Integer arithmetic is exact on every GPU, so the same corner draws the same value on
 * every browser and device, with no texture to wait for.
 * @internal
 */
export const cellHash = (corner: Node<'vec3'>): Node<'float'> => hashOfWords(uvec3(ivec3(corner)));

/**
 * The hash of a position, in [0, 1), taken on the bits of its floats: two positions that differ in any bit —
 * 0.5 apart, or at ±0.8, which `cellHash()` would truncate to one cell — hash apart, with no scale to choose.
 * @internal
 */
export const positionHash = (position: Node<'vec3'>): Node<'float'> => hashOfWords(asUvec3(floatBitsToUint(position)));

const hashOfWords = (words: Node<'uvec3'>): Node<'float'> => {
  const first = mixed(words.mul(MULTIPLIER).add(INCREMENT));
  const folded = (word: Node<'uint'>) => bitXor(word, shiftRight(word, uint(16)));
  const v = mixed(uvec3(folded(first.x), folded(first.y), folded(first.z)));
  return float(shiftRight(v.x, uint(8))).div(16777216);
};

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
