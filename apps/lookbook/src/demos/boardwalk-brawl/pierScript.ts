// Who waits where on the pier, and what stands on it. All places are `along` and `deep` on the deck;
// how high the deck stands there, the level answers.

export interface Squad {
  /** the officers stir once the boxer has come this far */
  readonly alarm: number;
  /** until the last of them is down she stays between these two */
  readonly from: number;
  readonly to: number;
  readonly officers: readonly {readonly along: number; readonly deep: number; readonly health: number}[];
}

export const START = {along: 260, deep: 110} as const;

export const SQUADS: readonly Squad[] = [
  {
    alarm: 640,
    from: 220,
    to: 1500,
    officers: [
      {along: 1060, deep: 70, health: 3},
      {along: 1240, deep: 180, health: 3},
    ],
  },
  {
    alarm: 3720,
    from: 3420,
    to: 4500,
    officers: [
      {along: 4090, deep: 60, health: 3},
      {along: 4230, deep: 200, health: 3},
      {along: 4400, deep: 120, health: 4},
    ],
  },
  {
    alarm: 5960,
    from: 5790,
    to: 6690,
    officers: [
      {along: 6330, deep: 50, health: 3},
      {along: 6440, deep: 140, health: 3},
      {along: 6560, deep: 215, health: 4},
    ],
  },
  {
    alarm: 8960,
    from: 8560,
    to: 10100,
    officers: [
      {along: 9460, deep: 60, health: 3},
      {along: 9560, deep: 200, health: 4},
      {along: 9700, deep: 120, health: 5},
      {along: 9900, deep: 40, health: 4},
      {along: 9960, deep: 190, health: 5},
    ],
  },
];

export interface BreakablePlace {
  readonly frame: 'crate' | 'barrel';
  readonly along: number;
  readonly deep: number;
  /** what lies under it */
  readonly snack?: boolean;
}

export const BREAKABLES: readonly BreakablePlace[] = [
  {frame: 'crate', along: 1640, deep: 190},
  {frame: 'barrel', along: 1740, deep: 90, snack: true},
  {frame: 'barrel', along: 3060, deep: 200},
  {frame: 'crate', along: 3600, deep: 215, snack: true},
  {frame: 'crate', along: 5000, deep: 190, snack: true},
  {frame: 'barrel', along: 6850, deep: 70},
  {frame: 'barrel', along: 6930, deep: 190},
  {frame: 'crate', along: 8170, deep: 60, snack: true},
  {frame: 'barrel', along: 8290, deep: 200, snack: true},
  {frame: 'crate', along: 8400, deep: 130},
];

/** The boxing machine at the end of the pier: the goal. */
export const MACHINE = {along: 10620, deep: 170} as const;

/** Where one starts again after a fall into the sea: the last of these she has reached. */
export const CHECKPOINTS: readonly number[] = [260, 2460, 3500, 4660, 5100, 5830, 6900, 7560, 8300, 10200];

/** The monitors of the CCTV, close to the railing. */
export const MONITORS: readonly number[] = [520, 2560, 3560, 5900, 8480];

/** What stands behind the railing: `x` in the world, `z` its depth, `width` on the screen at rest. */
export const FAIRGROUND: readonly {
  readonly frame: string;
  readonly x: number;
  readonly z: number;
  /** the size, in units of the world where it stands */
  readonly height: number;
  /** on which deck it stands */
  readonly deck: number;
}[] = [
  {frame: 'gate', x: 420, z: -300, height: 860, deck: 0},
  {frame: 'booth-b', x: 1120, z: -260, height: 520, deck: 0},
  {frame: 'booth-a', x: 1620, z: -340, height: 560, deck: 0},
  {frame: 'booth-d', x: 2240, z: -280, height: 500, deck: 0},
  {frame: 'booth-c', x: 2900, z: -330, height: 540, deck: 0},
  {frame: 'carousel', x: 3980, z: -380, height: 780, deck: 128},
  {frame: 'booth-b', x: 4560, z: -300, height: 500, deck: 128},
  {frame: 'booth-d', x: 6060, z: -320, height: 520, deck: 256},
  {frame: 'booth-c', x: 6560, z: -270, height: 500, deck: 256},
  {frame: 'booth-a', x: 7120, z: -330, height: 560, deck: 128},
  {frame: 'booth-b', x: 7880, z: -280, height: 520, deck: 64},
  {frame: 'booth-c', x: 8380, z: -320, height: 540, deck: 0},
  // the square before the wheel stays empty
  {frame: 'booth-a', x: 10900, z: -300, height: 560, deck: 0},
];

/** Lamps and posts between the camera and the pier: thin, and gone in a moment. */
export const FOREGROUND: readonly {
  readonly frame: 'lamp' | 'bollard' | 'bunting';
  readonly x: number;
  readonly z: number;
  readonly deck: number;
}[] = [
  {frame: 'bunting', x: 700, z: 210, deck: 0},
  {frame: 'bollard', x: 60, z: 260, deck: 0},
  {frame: 'lamp', x: 1860, z: 170, deck: 0},
  {frame: 'bollard', x: 2150, z: 300, deck: 0},
  {frame: 'bunting', x: 2480, z: 230, deck: 0},
  {frame: 'lamp', x: 3050, z: 200, deck: 0},
  {frame: 'bunting', x: 4000, z: 210, deck: 128},
  {frame: 'lamp', x: 4700, z: 180, deck: 128},
  {frame: 'bollard', x: 5300, z: 290, deck: 256},
  {frame: 'lamp', x: 5560, z: 190, deck: 256},
  {frame: 'bunting', x: 6260, z: 220, deck: 256},
  {frame: 'lamp', x: 7400, z: 170, deck: 128},
  {frame: 'bollard', x: 8100, z: 280, deck: 0},
  {frame: 'bunting', x: 8800, z: 210, deck: 0},
  {frame: 'lamp', x: 8560, z: 190, deck: 0},
  {frame: 'bunting', x: 10300, z: 210, deck: 0},
];

/** The light along the pier: sunset at the gate, night at the wheel. */
export const LIGHTS: readonly {readonly along: number; readonly figures: string; readonly haze: string}[] = [
  {along: 0, figures: '#ffeedd', haze: '#f0936b'},
  {along: 3300, figures: '#ffe2d6', haze: '#d8648a'},
  {along: 5400, figures: '#f0d8ea', haze: '#8d4a9c'},
  {along: 7600, figures: '#d9d2f5', haze: '#4f3f94'},
  {along: 9400, figures: '#e2d4ee', haze: '#3a2f78'},
];
