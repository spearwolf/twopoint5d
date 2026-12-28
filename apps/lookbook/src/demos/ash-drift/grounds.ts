import type {GroundPrintKind, GroundPrintShape} from '@spearwolf/twopoint5d';
import {abs, atan, cos, float, max, smoothstep, vec2} from 'three/tsl';
import type {N} from './light';

export const GROUNDS = ['ash', 'mud', 'snow'] as const;
export type GroundName = (typeof GROUNDS)[number];

/** What leaves a print here: a rolling wheel, a sliding one, the claw of a hunter, a hard landing. */
export type Mark = 'tyre' | 'skid' | 'claw' | 'crater';
/** The name of a kind of print: each ground has its own of every mark. */
export type PrintName = `${GroundName}-${Mark}`;

export interface Ground {
  /** how long, how wide and how deep each mark lasts in it: the `prints` of its `GroundTracks` */
  readonly prints: Readonly<Record<Mark, GroundPrintKind>>;
  /** what the material makes of a depth, colours as they are seen */
  readonly look: {
    /** the green of its picture on average, linear: what its light and dark are measured against */
    readonly mean: number;
    /** multiplies the picture of the ground */
    readonly tint: string;
    /** the bottom of a print */
    readonly floor: string;
    /** a slope that looks away from the city, and one that looks at it */
    readonly shade: string;
    readonly lit: string;
    /** how steep a print reads */
    readonly relief: number;
    /** how high the ground is thrown up beside a print, as a share of its depth */
    readonly rim: number;
    /** how wet it is: 0 dust, 1 a mirror wherever something pressed it down */
    readonly wet: number;
    /** grains that catch the light */
    readonly glint: number;
  };
  /** the tint of its dust; a particle multiplies its picture by it as linear light, so it is seen paler than it is written */
  readonly dust: string;
}

// The outlines, in TSL: p.y runs ahead along the print and p.x to the left, both from −1 to 1.

/** Two shoulders and a softer middle. Drawn out between two prints p.y is 0, so a tread across would be lost. */
const tyre: GroundPrintShape = (p: N) => {
  const across: N = p.length();
  return smoothstep(1, 0.6, across).mul(cos(across.mul(7)).mul(0.1).add(0.9)) as N;
};

/** The broad, raked trough of a wheel that slides. */
const skid: GroundPrintShape = (p: N) => {
  const across: N = p.length();
  const furrows: N = cos((p.x as N).mul(11))
    .mul(0.12)
    .add(0.88);
  return smoothstep(1, 0.66, across).mul(furrows) as N;
};

/** Three toes ahead and a heel, as a drone on spikes stands. */
const claw: GroundPrintShape = (p: N) => {
  const toe = (x: number, y: number, lean: number): N => {
    const at: N = p.sub(vec2(x, y));
    const along: N = at.y.add(at.x.mul(lean));
    return smoothstep(1, 0.7, vec2(at.x.sub(at.y.mul(lean)).mul(6.5), along.mul(2.1)).length());
  };
  const heel: N = smoothstep(1, 0.6, p.sub(vec2(0, -0.45)).mul(vec2(3.2, 3.6)).length());
  return max(max(toe(0, 0.4, 0), max(toe(0.45, 0.2, 0.55), toe(-0.45, 0.2, -0.55))), heel) as N;
};

/** A bowl with a wall, and cracks that run out from it. */
const crater: GroundPrintShape = (p: N) => {
  const out: N = p.length();
  const around: N = atan(p.y, p.x);
  const bowl: N = smoothstep(0.42, 0.3, out).mul(0.75);
  const ring: N = smoothstep(0.09, 0.02, abs(out.sub(0.56))).mul(0.6);
  const crack: N = smoothstep(0.86, 1, abs(cos(around.mul(4.5).add(cos(out.mul(11)).mul(0.35))))).mul(smoothstep(1, 0.4, out));
  return max(max(bowl, ring), crack.mul(float(0.85))) as N;
};

// How much room a kind needs: the seconds a print lasts, times the prints a second. Two wheels leave one every STRIDE units.
export const STRIDE = 0.6;
const room = (life: number, wheels = 2, speed = 34): number => Math.ceil((life * speed * wheels) / STRIDE);

const marks = (life: number, depth: number, wide: number): Record<Mark, GroundPrintKind> => ({
  tyre: {life, capacity: room(life), radius: 0.3 * wide, depth: depth * 0.85, crush: 0.95, push: 0.7, shape: tyre},
  skid: {life: life * 1.15, capacity: room(life), radius: 0.6 * wide, depth, crush: 1, push: 0.9, shape: skid},
  claw: {life: life * 0.7, capacity: 4096, radius: 0.42 * wide, depth: depth * 0.5, crush: 0.45, shape: claw},
  crater: {life, capacity: 48, radius: 3.4, depth, crush: 0.9, shape: crater},
});

/** Three grounds, and all that makes them three: the options of their prints and what the material makes of a depth. */
export const GROUND: Readonly<Record<GroundName, Ground>> = {
  // the wind fills it again
  ash: {
    prints: marks(75, 0.85, 1),
    look: {
      mean: 0.449,
      tint: '#a493aa',
      floor: '#544857',
      shade: '#2c2333',
      lit: '#ff9a94',
      relief: 1,
      rim: 0.55,
      wet: 0,
      glint: 0,
    },
    dust: '#73577a',
  },
  // it closes over whatever trod in it, and water stands in the ruts until it has
  mud: {
    prints: marks(28, 1, 1.1),
    look: {
      mean: 0.0149,
      tint: '#a890a4',
      floor: '#120d17',
      shade: '#08060c',
      lit: '#c4566c',
      relief: 0.8,
      rim: 0.8,
      wet: 1,
      glint: 0,
    },
    dust: '#25121e',
  },
  // nothing falls any more: what is drawn in it stays
  snow: {
    prints: marks(300, 0.95, 1.25),
    look: {
      mean: 0.811,
      tint: '#969fd0',
      floor: '#6d76b4',
      shade: '#3c3f7c',
      lit: '#ffc4c0',
      relief: 1.15,
      rim: 0.7,
      wet: 0,
      glint: 1,
    },
    dust: '#a4b0e0',
  },
};

/** Every kind of print of every ground, for one `GroundTracks`: what was drawn stays when the ground changes. */
export const PRINTS = Object.fromEntries(
  GROUNDS.flatMap((ground) => Object.entries(GROUND[ground].prints).map(([mark, kind]) => [`${ground}-${mark}`, kind])),
) as Record<PrintName, GroundPrintKind>;
