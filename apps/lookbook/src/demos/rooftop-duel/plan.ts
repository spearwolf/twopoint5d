/** The place, in metres: x along the fight, y up, z towards the camera. Nothing here draws or moves. */

export interface Roof {
  readonly left: number;
  readonly right: number;
  /** the edge away from the camera, and the one towards it */
  readonly back: number;
  readonly front: number;
  readonly top: number;
}

/** The two roofs of the fight, a street between them. The first jump over it needs a gust behind it. */
export const ROOFS: readonly [Roof, Roof] = [
  {left: -11, right: 3, back: -3.4, front: 1.3, top: 0},
  {left: 6.2, right: 19, back: -3.4, front: 1.3, top: 0},
];

/** as far as the fighters walk */
export const BOUNDS = {left: -7.4, right: 16} as const;

/** The roofs around them, where a gust is seen before it is here. */
export const NEIGHBOURS: readonly Roof[] = [
  {left: -26, right: -12.6, back: -12, front: -5.4, top: 0.55},
  {left: -11.4, right: -2.2, back: -12.4, front: -6.2, top: 0.1},
  {left: 0.2, right: 8.6, back: -12, front: -5.8, top: 0.35},
  {left: 10.4, right: 21, back: -12.6, front: -6, top: -0.1},
  {left: 22.4, right: 36, back: -12, front: -5.4, top: 0.6},

  {left: -34, right: -17, back: -21, front: -14.6, top: 0.9},
  {left: -15, right: -5.5, back: -22, front: -15.2, top: 0.4},
  {left: -3, right: 11, back: -21.4, front: -14.6, top: 0.85},
  {left: 13.4, right: 25, back: -22, front: -15, top: 0.35},
  {left: 27, right: 44, back: -21, front: -14.6, top: 1},

  {left: -46, right: -24, back: -34, front: -25, top: 0.7},
  {left: -21, right: -8, back: -34, front: -25.6, top: 1.2},
  {left: -5, right: 14, back: -35, front: -26, top: 0.8},
  {left: 17, right: 33, back: -34, front: -25, top: 1.25},
  {left: 36, right: 58, back: -34, front: -25, top: 0.8},
];

export type PropName = 'tank' | 'hut' | 'vent' | 'chimneys' | 'fan' | 'billboard' | 'dish' | 'pipes';

export interface Prop {
  readonly what: PropName;
  readonly x: number;
  readonly z: number;
  readonly height: number;
}

/** What stands on the roofs of the fight, and is mirrored in their puddles. */
export const PROPS: readonly Prop[] = [
  {what: 'hut', x: -8.9, z: -2.5, height: 3.5},
  {what: 'fan', x: -3.6, z: -2.9, height: 0.95},
  {what: 'vent', x: 1.4, z: -2.8, height: 1.35},
  {what: 'pipes', x: 7.6, z: -2.9, height: 1.9},
  {what: 'chimneys', x: 11.4, z: -2.9, height: 2.3},
  {what: 'hut', x: 17.4, z: -2.4, height: 3.6},
];

/** What stands on the roofs around them. */
export const FAR_PROPS: readonly Prop[] = [
  {what: 'chimneys', x: -14.6, z: -8, height: 2.4},
  {what: 'tank', x: -9.6, z: -8.6, height: 4.6},
  {what: 'fan', x: -5, z: -7.4, height: 1.1},
  {what: 'billboard', x: 3.2, z: -9.8, height: 3.6},
  {what: 'vent', x: 7.2, z: -7.6, height: 1.6},
  {what: 'tank', x: 13.4, z: -9, height: 4.8},
  {what: 'pipes', x: 18, z: -8, height: 2.2},
  {what: 'hut', x: 25.5, z: -8.6, height: 3.6},

  {what: 'tank', x: -20.5, z: -18, height: 5},
  {what: 'hut', x: -10.8, z: -18.6, height: 3.6},
  {what: 'dish', x: -7, z: -17, height: 2.6},
  {what: 'chimneys', x: 0.4, z: -18, height: 2.9},
  {what: 'tank', x: 8.4, z: -18.8, height: 5.2},
  {what: 'fan', x: 5, z: -16.4, height: 1.3},
  {what: 'billboard', x: 18.6, z: -18.6, height: 4.4},
  {what: 'hut', x: 30, z: -18, height: 3.8},

  {what: 'billboard', x: -30, z: -29, height: 5},
  {what: 'tank', x: -14, z: -30, height: 5.4},
  {what: 'hut', x: 0, z: -30, height: 3.8},
  {what: 'chimneys', x: 9, z: -29, height: 3.4},
  {what: 'tank', x: 25, z: -30, height: 5.6},
  {what: 'dish', x: 40, z: -29, height: 3},
];

/** A line of washing between two points, `sag` lower in its middle. */
export interface Line {
  readonly from: readonly [x: number, y: number, z: number];
  readonly to: readonly [x: number, y: number, z: number];
  readonly sag: number;
  readonly pieces: number;
  /** long banners in place of washing */
  readonly banners?: boolean;
}

export const LINES: readonly Line[] = [
  {from: [-6.4, 4.7, -3.2], to: [4.4, 4.5, -6.1], sag: 0.4, pieces: 6},
  {from: [4.4, 4.5, -6.1], to: [15.6, 4.8, -3.3], sag: 0.45, pieces: 7},
  {from: [-13, 3.7, -7.6], to: [-2.4, 3.2, -8.8], sag: 0.4, pieces: 6, banners: true},
  {from: [0.6, 3.4, -10.6], to: [13.2, 3.9, -8.4], sag: 0.6, pieces: 12},
  {from: [14.2, 3.9, -8], to: [25, 3.6, -9], sag: 0.5, pieces: 6, banners: true},
  {from: [-20, 5, -16.4], to: [-7, 4.2, -17], sag: 0.6, pieces: 12},
  {from: [-6, 4.6, -16], to: [8, 5, -17.6], sag: 0.7, pieces: 8, banners: true},
  {from: [9, 5.2, -17.4], to: [27, 4.4, -16], sag: 0.8, pieces: 14},
  {from: [-24, 6, -27], to: [-3, 5, -27.6], sag: 0.9, pieces: 10, banners: true},
  {from: [-2, 5.2, -27], to: [20, 6, -27.4], sag: 1, pieces: 18},
];

/** A point of the line at `t`, 0 to 1. */
export function pointOnLine({from, to, sag}: Line, t: number): [x: number, y: number, z: number] {
  const at = (i: 0 | 1 | 2) => from[i] + (to[i] - from[i]) * t;
  return [at(0), at(1) - sag * 4 * t * (1 - t), at(2)];
}

export interface Mast {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly kind: 0 | 1 | 2 | 3;
}

/** The masts and antennas: what a storm bends from the foot up. */
export const MASTS: readonly Mast[] = [
  {x: -6.4, z: -3.2, height: 5, kind: 0},
  {x: -5.7, z: -3.25, height: 3.1, kind: 1},
  {x: 2.5, z: -3.2, height: 3.5, kind: 1},
  {x: 8.9, z: -3.2, height: 4, kind: 2},
  {x: 15.6, z: -3.3, height: 5.1, kind: 0},
  {x: 4.4, z: -6.1, height: 4.5, kind: 3},
  {x: -13, z: -7.6, height: 3.6, kind: 0},
  {x: -2.6, z: -8.8, height: 3.4, kind: 2},
  {x: 0.6, z: -10.6, height: 3.5, kind: 0},
  {x: 14.2, z: -8, height: 4.1, kind: 1},
  {x: 20, z: -9.4, height: 4, kind: 2},
  {x: -7, z: -17, height: 4.2, kind: 0},
  {x: 8.6, z: -17.5, height: 4.6, kind: 1},
  {x: 27, z: -16, height: 4, kind: 0},
  {x: -3, z: -27.4, height: 5, kind: 0},
  {x: 20, z: -27.4, height: 5.4, kind: 2},
];

/** The big banners of the fight: where their upper edge hangs, at its middle. */
export const BANNERS = [
  {x: -5.95, y: 4.1, z: -3},
  {x: 9.35, y: 3.7, z: -3},
] as const;

/** The roof under a place, or `undefined` over a street. */
export function roofAt(x: number, z = 0, roofs: readonly Roof[] = ROOFS): Roof | undefined {
  return roofs.find(({left, right, back, front}) => x >= left && x <= right && z >= back && z <= front);
}

/** Whether a street lies between two places of the fight. */
export function streetBetween(a: number, b: number): boolean {
  const [near, far] = ROOFS;
  return Math.min(a, b) <= near.right && Math.max(a, b) >= far.left;
}
