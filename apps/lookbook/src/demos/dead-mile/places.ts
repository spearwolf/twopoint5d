import type {ObjectSquare} from '@spearwolf/twopoint5d';
import {isCrossroad, isHighway, SQUARE} from './highways';

/** What can stand in a square, each with the boxes that stop a car: middle X and Z, half the extent along each. */
export const FOOTPRINTS = {
  sedan: [[0, 0, 0.95, 2.3]],
  pickup: [[0, 0, 0.95, 2.45]],
  bus: [[0, 0, 1.45, 5.2]],
  barrier: [[0, 0, 1.6, 0.32]],
  barrels: [[0.3, 0.1, 1.05, 0.6]],
  drum: [[0, 0, 0.33, 0.33]],
  tyres: [[0.35, 0.25, 0.95, 0.85]],
  crate: [[0, 0, 0.58, 0.58]],
  fuel: [[0, 0, 0.5, 0.5]],
  lamp: [[0, 0, 0.26, 0.26]],
  siren: [[0, 0, 0.75, 0.75]],
  road_sign: [[0, 0, 0.12, 0.12]],
  pole: [[0, 0, 0.2, 0.2]],
  shack: [[0.2, 0, 2.9, 2.1]],
  rock_a: [[0, 0, 1.5, 1.15]],
  rock_b: [[0, 0, 2.9, 2]],
  rock_c: [[0, 0, 0.9, 0.75]],
  billboard: [
    [-4.4, -1.5, 0.25, 1.5],
    [0, -1.5, 0.25, 1.5],
    [4.4, -1.5, 0.25, 1.5],
  ],
  water_tower: [
    [3.25, 3.25, 0.6, 0.6],
    [-3.25, 3.25, 0.6, 0.6],
    [3.25, -3.25, 0.6, 0.6],
    [-3.25, -3.25, 0.6, 0.6],
    [0, 0, 0.4, 0.4],
  ],
  station: [
    [0, -8.4, 6.4, 3.1],
    [-6.2, 3.2, 0.4, 0.4],
    [6.2, 3.2, 0.4, 0.4],
    [-6.2, -3.2, 0.4, 0.4],
    [6.2, -3.2, 0.4, 0.4],
    [-2.6, 0, 0.75, 0.5],
    [2.6, 0, 0.75, 0.5],
    [7.8, 3, 0.7, 0.7],
  ],
  motel: [
    [0, -3, 12.7, 4.3],
    [14.7, 0.3, 2, 0.8],
  ],
  motel_sign: [
    [-1.72, -0.1, 0.36, 0.36],
    [1.72, -0.1, 0.36, 0.36],
  ],
} as const satisfies Record<string, readonly (readonly [number, number, number, number])[]>;

export type Kind = keyof typeof FOOTPRINTS;

/** how much room a thing keeps to the others, in metres around its place */
const ROOM: Partial<Record<Kind, number>> = {
  station: 14,
  motel: 17,
  water_tower: 6,
  bus: 5,
  billboard: 6,
  shack: 4,
  rock_b: 4,
  sedan: 2.7,
  pickup: 2.8,
};

export interface Thing {
  /** the same on every visit: what was taken or broken is remembered by it */
  id: string;
  kind: Kind;
  x: number;
  z: number;
  yaw: number;
  /** rolled onto its side or its roof, in radians */
  roll: number;
  /** which of the six posters hangs on a billboard */
  poster: number;
}

type Scene = 'station' | 'motel' | 'roadblock' | 'pileup' | 'open';

/** How a drive begins, by rows: whatever the seed, the first minute shows a bit of everything. */
const PROLOGUE: Readonly<Record<number, Scene>> = {
  1: 'open',
  0: 'open',
  [-1]: 'station',
  [-2]: 'open',
  [-3]: 'roadblock',
  [-4]: 'motel',
  [-6]: 'pileup',
};

const WRECKS = ['sedan', 'pickup', 'sedan'] as const;
const ROCKS = ['rock_a', 'rock_b', 'rock_c', 'rock_a'] as const;

type Plot = Pick<ObjectSquare, 'col' | 'row' | 'x' | 'z' | 'random'>;

/**
 * Everything that stands in a square, out of the square's own dice alone. So it is the same list each time the player
 * comes back, and whoever wants to know whether a crate is still there asks for its `id` afterwards.
 */
export function thingsOf({col, row, x, z, random}: Plot): Thing[] {
  const things: Thing[] = [];
  const [middleX, middleZ] = [x + SQUARE / 2, z + SQUARE / 2];
  const between = (min: number, max: number): number => min + (max - min) * random();
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

  /** Sets a thing down, measured from the middle of the square, unless something stands there. */
  const put = (kind: Kind, dx: number, dz: number, yaw: number, more: {roll?: number; poster?: number} = {}): void => {
    const room = ROOM[kind] ?? 1.2;
    const [thingX, thingZ] = [middleX + dx, middleZ + dz];
    if (things.some((other) => Math.hypot(other.x - thingX, other.z - thingZ) < room + (ROOM[other.kind] ?? 1.2))) return;
    const {roll = 0, poster = 0} = more;
    things.push({id: `${col},${row},${things.length}`, kind, x: thingX, z: thingZ, yaw, roll, poster});
  };
  const wreck = (dx: number, dz: number, yaw: number): void => {
    const onItsRoof = random() < 0.13;
    put(pick(WRECKS), dx, dz, yaw, {roll: onItsRoof ? Math.PI : 0});
  };
  const rocks = (count: number, from: number): void => {
    for (let i = 0; i < count; i++)
      put(pick(ROCKS), (random() < 0.5 ? -1 : 1) * between(from, 38), between(-38, 38), between(0, 6.28));
  };

  if (isHighway(col)) {
    const dice = random();
    const drawn: Scene =
      dice < 0.13 ? 'station' : dice < 0.25 ? 'motel' : dice < 0.4 ? 'roadblock' : dice < 0.6 ? 'pileup' : 'open';
    const prologue = col === 0 ? PROLOGUE[row] : undefined;
    const scene = isCrossroad(row) ? 'open' : (prologue ?? drawn);
    const side = prologue === 'station' || prologue === 'motel' ? -1 : random() < 0.5 ? -1 : 1;
    const facing = (side * -Math.PI) / 2; // to the road

    if (scene === 'station') {
      put('station', side * 25, -2, facing);
      put('sedan', side * 13.5, between(-9, -5), between(-0.4, 0.4));
      put('fuel', side * 19, 7, between(0, 6));
      put('fuel', side * 17.6, 8.3, between(0, 6));
      put('crate', side * 15.4, between(12, 14), between(0, 1));
      put('crate', side * 17, between(15, 17), between(0, 1));
      put('tyres', side * 14.5, -15, between(0, 6));
    } else if (scene === 'motel') {
      put('motel', side * 32, 0, facing);
      put('motel_sign', side * 15, 14, side * -0.35);
      for (let i = 0; i < 3; i++) wreck(side * between(21, 23), -9 + i * 7.5, facing + between(-0.25, 0.25));
      put('crate', side * 20, 16, between(0, 1));
      put('fuel', side * 19, -15, between(0, 6));
    } else if (scene === 'roadblock') {
      const gap = random() < 0.5 ? -1 : 1;
      put('bus', -gap * 5.2, 8, -Math.PI / 2 + between(-0.12, 0.12));
      put('bus', gap * 6.4, -13, Math.PI / 2 + between(-0.12, 0.12));
      put('barrier', -gap * 3.4, 13.4, between(-0.2, 0.2));
      put('barrier', -gap * 7.6, 13.9, between(-0.2, 0.2));
      put('barrier', gap * 9.2, 6.6, between(0.6, 1.1));
      put('barrier', gap * 4.4, -18.6, between(-0.2, 0.2));
      put('drum', gap * 7.6, 10.5, 0);
      put('barrels', -gap * 12.4, 9, between(0, 6));
      put('tyres', gap * 13.4, -12, between(0, 6));
      wreck(-gap * 13.5, -3, between(0, 6.28));
      put('crate', -gap * 9.5, -6, between(0, 1));
      put('crate', -gap * 11.5, -9, between(0, 1));
    } else if (scene === 'pileup') {
      const lane = pick([-4.5, 0, 4.5]); // stays free
      for (let i = 0; i < 9; i++) {
        const dx = between(-9.5, 9.5);
        const [dz, yaw] = [-32 + i * 7.6 + between(-1, 1), between(0, 6.28)];
        if (Math.abs(dx - lane) > 4.4) wreck(dx, dz, yaw);
      }
      put('barrels', lane + 6, between(-20, 20), between(0, 6));
      put('crate', lane - 4, between(-30, 30), between(0, 1));
    } else {
      for (let i = 0; i < 3; i++) {
        const [dx, dz, yaw] = [(random() < 0.5 ? -1 : 1) * between(6.5, 13), between(-34, 34), between(0, 6.28)];
        if (random() < 0.5) wreck(dx, dz, yaw);
      }
      put('crate', between(-7, 7), between(-34, 34), between(0, 1));
      if (isCrossroad(row)) {
        put('road_sign', 10, 16, 0);
        put('road_sign', -10, -16, Math.PI);
      }
    }

    // what lines the road, whatever happened on it
    const other = -side;
    if (random() < 0.42 || row === -2) {
      const away = random() < 0.3 && row !== -2;
      put('billboard', other * 20, between(-26, -18), away ? Math.PI + other * 0.3 : other * -0.3, {
        poster: Math.floor(random() * 6),
      });
    }
    if (random() < 0.11 || row === -5) put('siren', other * 14.5, between(4, 14), 0);
    if (random() < 0.14 || row === -2) put('water_tower', side * 25, between(20, 28), between(0, 1.5));
    if (random() < 0.4) {
      put('lamp', -9.3, -20, Math.PI / 2);
      put('lamp', -9.3, 20, Math.PI / 2);
    }
    if (random() < 0.24 || row === 0) put('road_sign', 9.6, between(-10, 0), 0);
    if (random() < 0.35) put('fuel', between(-6, 6), between(-34, 34), between(0, 6));
    rocks(3, 24);
  } else if (isCrossroad(row)) {
    for (let i = 0; i < 2; i++) wreck(between(-34, 34), (random() < 0.5 ? -1 : 1) * between(5, 11), between(0, 6.28));
    put('crate', between(-34, 34), between(-6, 6), between(0, 1));
    if (random() < 0.3) put('billboard', between(-20, 20), -20, between(-0.4, 0.4), {poster: Math.floor(random() * 6)});
    rocks(2, 10);
  } else {
    // nobody built here, and still somebody came by
    const dice = random();
    if (dice < 0.12) {
      put('shack', 0, 0, between(0, 6.28));
      put('drum', 5.5, 4, 0);
      put('crate', 6, -2, between(0, 1));
      put('crate', 4.8, -4, between(0, 1));
      put('fuel', -5, 3, between(0, 6));
      put('tyres', -5.5, -3, between(0, 6));
    } else if (dice < 0.4) {
      wreck(between(-20, 20), between(-20, 20), between(0, 6.28));
      put('crate', between(-20, 20), between(-20, 20), between(0, 1));
    } else if (dice < 0.46) {
      put('water_tower', between(-15, 15), between(-15, 15), between(0, 1.5));
    } else if (dice < 0.5) {
      put('siren', between(-15, 15), between(-15, 15), 0);
    }
    rocks(1 + Math.floor(random() * 4), 4);
  }
  return things;
}

/** Where the dead of a square stand while nobody wakes them. */
export function deadOf({col, x, z, random}: Plot): {x: number; z: number; yaw: number}[] {
  const [seen, count] = [random(), 1 + Math.floor(random() * 5)];
  if (seen > (isHighway(col) ? 0.5 : 0.16)) return [];
  const [middleX, middleZ] = [x + SQUARE * (0.36 + 0.28 * random()), z + SQUARE * (0.15 + 0.7 * random())];
  return Array.from({length: count}, () => ({
    x: middleX + 14 * (random() - 0.5),
    z: middleZ + 14 * (random() - 0.5),
    yaw: 2 * Math.PI * random(),
  }));
}
