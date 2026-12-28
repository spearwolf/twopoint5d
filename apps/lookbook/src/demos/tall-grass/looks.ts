import type {GrassLook} from '@spearwolf/twopoint5d';
import {Color} from 'three/webgpu';

export type LandName = 'dry' | 'wheat' | 'green' | 'neon';
export const LANDS: readonly LandName[] = ['dry', 'wheat', 'green', 'neon'];

/** One land: what `setLook()` takes, the two colours of a blade, and how the rest of the scene goes along. */
export interface Land {
  readonly title: string;
  /** a line for the screen of the field device */
  readonly note: string;
  /** the light on the blades and their heads, straight into `GrassField#setLook()` */
  readonly look: GrassLook;
  /** a blade at its foot and at its tip */
  readonly foot: Color;
  readonly tip: Color;
  /** the share of the blades with a seed head */
  readonly ears: number;
  /** how hard the wind blows */
  readonly wind: number;
  /** 0 under the storm, 1 on the morning after it */
  readonly morning: number;
  /** 1 a simulation of itself: no sun, no soil, lines of light */
  readonly sim: number;
}

export const LAND: Record<LandName, Land> = {
  dry: {
    title: 'dry lawn',
    note: 'ten years unmown',
    look: {sunColor: new Color(1.78, 1.3, 0.7), shade: new Color(0.34, 0.42, 0.6), earColor: '#cfa35a', shine: 1.05},
    foot: new Color('#3d2510'),
    tip: new Color('#c08a3a'),
    ears: 0.03,
    wind: 0.62,
    morning: 0,
    sim: 0,
  },
  wheat: {
    title: 'wheat',
    note: 'somebody sowed it once',
    look: {sunColor: new Color(1.6, 1.2, 0.66), shade: new Color(0.5, 0.5, 0.56), earColor: '#e8b45e', shine: 0.9},
    foot: new Color('#6b4a1c'),
    tip: new Color('#c79a4c'),
    ears: 0.5,
    wind: 0.45,
    morning: 0.35,
    sim: 0,
  },
  green: {
    title: 'twenty years on',
    note: 'it rained at last',
    look: {sunColor: new Color(1.22, 1.16, 0.78), shade: new Color(0.3, 0.56, 0.66), earColor: '#f4f0c0', shine: 1.1},
    foot: new Color('#174a38'),
    tip: new Color('#7fae3e'),
    ears: 0.012,
    wind: 0.4,
    morning: 1,
    sim: 0,
  },
  neon: {
    title: 'simulation',
    note: 'nobody was ever here',
    look: {sunColor: new Color(1, 1, 1), shade: new Color(0.82, 0.82, 1), earColor: '#ff3d8b', shine: 1.5},
    foot: new Color('#0a0338'),
    tip: new Color(0.02, 0.5, 0.86),
    ears: 0.03,
    wind: 0.55,
    morning: 0,
    sim: 1,
  },
};

const [a, b] = [new Color(), new Color()];

/** The light between two lands, 0 the first to 1 the second. */
export const lookBetween = (from: GrassLook, to: GrassLook, t: number): GrassLook => ({
  sunColor: new Color().lerpColors(a.set(from.sunColor), b.set(to.sunColor), t),
  shade: new Color().lerpColors(a.set(from.shade), b.set(to.shade), t),
  earColor: new Color().lerpColors(a.set(from.earColor), b.set(to.earColor), t),
  shine: from.shine + (to.shine - from.shine) * t,
});
