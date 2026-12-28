import {BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry} from 'three/webgpu';
import {hash2, SALT} from '../scatter/hash.js';
import {CELL, type GrassRing} from './grassRings.js';

const UNIT = 1 / 4294967296;

/** The bits of a 32-bit number from the last to the first. */
function reversed(bits: number): number {
  let x = bits >>> 0;
  x = ((x >>> 1) & 0x55555555) | ((x & 0x55555555) << 1);
  x = ((x >>> 2) & 0x33333333) | ((x & 0x33333333) << 2);
  x = ((x >>> 4) & 0x0f0f0f0f) | ((x & 0x0f0f0f0f) << 4);
  x = ((x >>> 8) & 0x00ff00ff) | ((x & 0x00ff00ff) << 8);
  return ((x >>> 16) | (x << 16)) >>> 0;
}

/** The second dimension of the Sobol sequence; the first is `reversed()`. */
function sobol(index: number): number {
  let bits = 0;
  for (let i = index, v = 1 << 31; i !== 0; i >>>= 1, v ^= v >>> 1) if (i & 1) bits ^= v;
  return bits >>> 0;
}

/** Shuffles a number of the sequence so that every part of the unit keeps its share: Owen's scramble by a hash (Laine and Karras 2011). */
function scrambled(bits: number, seed: number): number {
  let x = (reversed(bits) + seed) | 0;
  x ^= Math.imul(x, 0x6c50b47c);
  x ^= Math.imul(x, 0xb82f1e52);
  x ^= Math.imul(x, 0xc7afe638);
  x ^= Math.imul(x, 0x8d22f6e6);
  return reversed(x);
}

/**
 * The place of the blade with the rank `k` in its cell, each number from 0 to 1: a scrambled Sobol sequence, of which the
 * first k places, for every k, lie evenly over the cell and in no pattern. A meadow thinned out by rank gets no holes.
 */
export const placeOf = (k: number): [x: number, z: number] => [
  scrambled(reversed(k), 0x3c6ef372) * UNIT,
  scrambled(sobol(k), 0x1b873593) * UNIT,
];

/**
 * The joints of a stalk with a seed head, by the pieces of the blade: the height, half the width as a share of that of a
 * blade, and whether it is head, 1, or stalk, 0. The head covers as much of the picture with three pieces as with five.
 */
const HEAD_JOINTS: Readonly<Record<number, readonly (readonly [up: number, width: number, head: number])[]>> = {
  5: [
    [0, 0.2, 0],
    [0.45, 0.17, 0],
    [0.8, 0.17, 0],
    [0.84, 0.95, 1],
    [0.965, 0.7, 1],
    [1, 0, 1],
  ],
  3: [
    [0, 0.2, 0],
    [0.79, 0.17, 0],
    [0.88, 1.2, 1],
    [1, 0, 1],
  ],
};

/** The share of the stalk that is head in {@link HEAD_JOINTS}: an ear of wheat. */
export const EAR_LENGTH = 0.2;

/** A joint for a head that takes `length` of the stalk: a longer one is slimmer, up to a blade that is dry from its root on. */
function jointFor(length: number, [up, width, head]: readonly [up: number, width: number, head: number]): number[] {
  const below = 1 - EAR_LENGTH;
  const at = up <= below ? (up * (1 - length)) / below : 1 - ((1 - up) * length) / EAR_LENGTH;
  return [at, head === 1 ? width * Math.sqrt(EAR_LENGTH / length) : width, head];
}

/** The strip of one blade: x from −1 to 1 across it, y from 0 at the root to 1 at the tip, which is a point; `head` is a joint of a stalk with a seed head. */
function bladeStrip(
  pieces: number,
  earLength: number,
): {position: BufferAttribute; head: BufferAttribute; index: BufferAttribute} {
  const position: number[] = [];
  const head: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < pieces; i++) {
    position.push(-1, i / pieces, 0, 1, i / pieces, 0);
    // a ring of blades in 2 pieces has no heads
    const joint = jointFor(earLength, HEAD_JOINTS[pieces]?.[i] ?? [0, 0, 0]);
    head.push(...joint, ...joint);
    const a = i * 2;
    index.push(a, a + 1, a + 2);
    if (i < pieces - 1) index.push(a + 2, a + 1, a + 3);
  }
  position.push(0, 1, 0);
  head.push(1, 0, 1);
  return {
    position: new BufferAttribute(new Float32Array(position), 3),
    head: new BufferAttribute(new Float32Array(head), 3),
    index: new BufferAttribute(new Uint16Array(index), 1),
  };
}

/** What all patches of a ring share: the strip of a blade and where each blade stands. */
export interface PatchBlades {
  readonly strip: ReturnType<typeof bladeStrip>;
  /** x and z from the middle of the patch in blade heights, and the rank as a share of the blades of a full cell. */
  readonly place: InstancedBufferAttribute;
  /** Four numbers of its own from 0 to 1, the same for a rank in every ring. */
  readonly look: InstancedBufferAttribute;
}

/** Deals the blades of a ring out by rank, one to every cell of the patch in turn. `full` is the number of ranks of a full cell, `earLength` the share of a stalk that is seed head. */
export function patchBlades({cells, ranks, pieces}: GrassRing, full: number, earLength = EAR_LENGTH): PatchBlades {
  const count = cells * cells * ranks;
  const place = new Float32Array(count * 3);
  const look = new Uint8Array(count * 4);
  const middle = (cells - 1) / 2;
  // a hair inside the cell: the shader rounds the place to its cell
  const side = CELL * 0.9999;
  let i = 0;
  for (let k = 0; k < ranks; k++) {
    const [x, z] = placeOf(k);
    const bits = hash2(k, 0, 0, SALT.bladeLook);
    for (let row = 0; row < cells; row++) {
      for (let column = 0; column < cells; column++, i++) {
        place[i * 3] = (column - middle) * CELL + (x - 0.5) * side;
        place[i * 3 + 1] = (row - middle) * CELL + (z - 0.5) * side;
        place[i * 3 + 2] = k / full;
        for (let j = 0; j < 4; j++) look[i * 4 + j] = bits >>> (j * 8);
      }
    }
  }
  return {
    strip: bladeStrip(pieces, earLength),
    place: new InstancedBufferAttribute(place, 3),
    look: new InstancedBufferAttribute(look, 4, true),
  };
}

/**
 * The geometry of one patch over the blades its ring shares. Each patch has one of its own for its `instanceCount`: three
 * builds the shader anew for every mesh that says how many it draws by its own `count`.
 */
export function patchGeometry({strip, place, look}: PatchBlades): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(strip.index);
  geometry.setAttribute('position', strip.position);
  geometry.setAttribute('bladeHead', strip.head);
  geometry.setAttribute('bladePlace', place);
  geometry.setAttribute('bladeLook', look);
  return geometry;
}
