import {MathUtils} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';

/** What lies and grows on the lake bed, as functions of the place alone: whoever comes back finds it again. */

/** a barge lies in most squares of this side, in metres */
export const BARGE_SQUARE = 120;
/** half the length and half the width of its deck, and how steep it climbs */
const DECK = {half: 7.45, aside: 2.25, climb: 0.237} as const;
/** the start of the world stays clear */
const CLEAR = 46;

export const REED_SQUARE = 20;

export interface Barge {
  x: number;
  z: number;
  /** the way its deck climbs */
  yaw: number;
}

export interface Reed {
  x: number;
  y: number;
  z: number;
  height: number;
  /** 0 to 1, for the picture and the tone */
  luck: number;
}

const seedOf = (col: number, row: number, salt: number): number =>
  (Math.imul(col, 0x1f123bb5) ^ Math.imul(row, 0x5f356495) ^ Math.imul(salt, 0x27d4eb2f)) >>> 0;

/** The barge of a square, or none. */
export function bargeIn(col: number, row: number): Barge | undefined {
  const random = new SeededRandom(seedOf(col, row, 1));
  random.next();
  const barge = {
    x: (col + random.range(0.25, 0.75)) * BARGE_SQUARE,
    z: (row + random.range(0.25, 0.75)) * BARGE_SQUARE,
    yaw: random.range(-Math.PI, Math.PI),
  };
  return random.next() < 0.85 && Math.hypot(barge.x, barge.z) > CLEAR ? barge : undefined;
}

/** The barges of the squares around a place. */
export function bargesAround(x: number, z: number, reach = 1): Barge[] {
  const [col, row] = [Math.floor(x / BARGE_SQUARE), Math.floor(z / BARGE_SQUARE)];
  const found: Barge[] = [];
  for (let r = row - reach; r <= row + reach; r++) {
    for (let c = col - reach; c <= col + reach; c++) {
      const barge = bargeIn(c, r);
      if (barge) found.push(barge);
    }
  }
  return found;
}

/** How high the deck of one of `barges` lies at a place; 0 beside them. `margin` widens the decks. */
export function deckAt(barges: readonly Barge[], x: number, z: number, margin = 0): number {
  for (const barge of barges) {
    const [dx, dz] = [x - barge.x, z - barge.z];
    if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
    const [sin, cos] = [Math.sin(barge.yaw), Math.cos(barge.yaw)];
    const along = dx * sin + dz * cos;
    if (Math.abs(along) < DECK.half + margin && Math.abs(dx * cos - dz * sin) < DECK.aside + margin)
      return Math.max(0.01, (along + DECK.half) * DECK.climb);
  }
  return 0;
}

/** The middle of a clear rectangle of `2 halfX × 2 halfZ` as near to `(x, z)` as the barges let it lie. */
export function clearing(x: number, z: number, halfX: number, halfZ: number): {x: number; z: number} {
  const free = (cx: number, cz: number) =>
    bargesAround(cx, cz, 2).every((barge) => Math.abs(barge.x - cx) > halfX + 9 || Math.abs(barge.z - cz) > halfZ + 9);
  for (let ring = 0; ring < 24; ring++) {
    const count = ring === 0 ? 1 : ring * 6;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const [cx, cz] = [x + Math.sin(angle) * ring * 14, z + Math.cos(angle) * ring * 14];
      if (free(cx, cz)) return {x: cx, z: cz};
    }
  }
  return {x, z};
}

/** A smooth noise over the ground, 0 to 1, its hills about `size` metres apart. */
function noise(x: number, z: number, size: number, salt: number): number {
  const [u, v] = [x / size, z / size];
  const [col, row] = [Math.floor(u), Math.floor(v)];
  const [s, t] = [MathUtils.smoothstep(u - col, 0, 1), MathUtils.smoothstep(v - row, 0, 1)];
  const at = (c: number, r: number) => {
    const random = new SeededRandom(seedOf(c, r, salt));
    random.next();
    return random.next();
  };
  return MathUtils.lerp(
    MathUtils.lerp(at(col, row), at(col + 1, row), s),
    MathUtils.lerp(at(col, row + 1), at(col + 1, row + 1), s),
    t,
  );
}

/** How thick the reeds stand at a place, 0 none to 1: long belts where the shore of the lake was, year after year. */
export function reedsAt(x: number, z: number): number {
  const shore = noise(x, z * 1.7, 58, 2) * 0.75 + noise(x, z, 17, 3) * 0.25;
  return MathUtils.smoothstep(shore, 0.55, 0.72);
}

/** The reeds of a square of {@link REED_SQUARE}. */
export function reedsOf(col: number, row: number): Reed[] {
  const random = new SeededRandom(seedOf(col, row, 4));
  const barges = bargesAround(col * REED_SQUARE, row * REED_SQUARE);
  const reeds: Reed[] = [];
  for (let i = 0; i < REED_SQUARE * REED_SQUARE * 1.1; i++) {
    const [x, z, luck, size] = [random.next(), random.next(), random.next(), random.next()];
    const place = {x: (col + x) * REED_SQUARE, z: (row + z) * REED_SQUARE};
    const thick = reedsAt(place.x, place.z);
    // a lone clump stands here and there on the open ground as well
    if (random.next() > thick && !(i % 37 === 0 && luck > 0.55)) continue;
    if (deckAt(barges, place.x, place.z, 0.7) > 0) continue;
    reeds.push({...place, y: 0, height: (1.05 + 1.15 * size) * (0.62 + 0.38 * Math.max(thick, 0.3)), luck});
  }
  return reeds;
}
