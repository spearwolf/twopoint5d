import type {WaterLook} from '@spearwolf/twopoint5d';
import {Color, Vector3} from 'three/webgpu';

export type AgeName = 'neon' | 'dead' | 'solar';

/** What one age of the district is made of; everything in it is a number or a colour, so two ages blend. */
export interface Age {
  readonly name: AgeName;
  readonly year: number;
  readonly title: string;
  /** The height of the still water. The bed of the street lies at −3.2, the square rises to 1.2. */
  readonly level: number;
  readonly water: Omit<WaterLook, 'sky'>;
  /**
   * How high the camera hangs over the water. The flatter one looks at water, the more it mirrors: low for the signs in
   * the black flood, higher for the bed of the lagoon.
   */
  readonly eye: number;
  /** The wind on the water, 0 to 1. */
  readonly wind: number;
}

/** The low sun of the two ages that have one: ahead, down the avenue, so that its glitter comes towards the boat. */
export const SUN = new Vector3(-0.2, 0.5, -0.84).normalize();

export const AGES: readonly [Age, Age, Age] = [
  {
    name: 'neon',
    year: 2091,
    title: 'neon flood',
    level: 0.95,
    eye: 1.45,
    water: {
      // black, and an oily film on it that mirrors from above as well: the signs stand on their heads in it
      shallow: '#0a0d18',
      deep: '#04050c',
      absorption: [6, 5, 4],
      reflectivity: 0.34,
      swell: 0.55,
      ripples: 0.5,
      foam: 0.7,
      foamColor: '#c3c9ff',
      sunColor: '#c8d4ff',
      shade: '#4a4f92',
    },
    wind: 0.45,
  },
  {
    name: 'dead',
    year: 2296,
    title: 'dead water',
    level: -0.75,
    eye: 1.9,
    water: {
      // it hides its bed within a hand's breadth and mirrors next to nothing
      shallow: '#b4e01a',
      deep: '#456408',
      absorption: [5, 2.2, 7],
      reflectivity: 0.02,
      swell: 0.35,
      ripples: 0.3,
      foam: 2.1,
      foamColor: '#d3e06a',
      sunColor: new Color(1.25, 1.2, 0.75),
      shade: new Color(0.62, 0.72, 0.42),
    },
    wind: 0.2,
  },
  {
    name: 'solar',
    year: 2740,
    title: 'solar lagoon',
    level: -0.4,
    eye: 3.3,
    water: {
      shallow: '#38cdf0',
      deep: '#0b7fc2',
      absorption: [0.42, 0.085, 0.024],
      reflectivity: 0.03,
      swell: 0.8,
      ripples: 0.85,
      foam: 1,
      foamColor: '#fff4e2',
      sunColor: new Color(1.2, 1.22, 1.16),
      shade: new Color(0.4, 0.62, 0.78),
    },
    wind: 0.5,
  },
];

const COLORS = ['shallow', 'deep', 'foamColor', 'sunColor', 'shade'] as const;
const NUMBERS = ['reflectivity', 'swell', 'ripples', 'foam'] as const;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The water between two ages, for `Water#setLook()`. The absorption goes by its logarithm: clear water and sludge are a
 * factor of a hundred apart, and in even steps the sludge would hide the bed for nearly all of the way.
 */
export function waterBetween(from: Age, to: Age, t: number): Omit<WaterLook, 'sky'> {
  const [a, b] = [from.water, to.water];
  const colors = Object.fromEntries(
    COLORS.map((name) => [name, new Color().lerpColors(new Color(a[name]), new Color(b[name]), t)]),
  ) as Pick<WaterLook, (typeof COLORS)[number]>;
  const numbers = Object.fromEntries(NUMBERS.map((name) => [name, lerp(a[name], b[name], t)])) as Pick<
    WaterLook,
    (typeof NUMBERS)[number]
  >;
  const absorption = a.absorption.map((rate, i) => rate ** (1 - t) * b.absorption[i]! ** t) as [number, number, number];
  return {...colors, ...numbers, absorption};
}

export const levelBetween = (from: Age, to: Age, t: number): number => lerp(from.level, to.level, t);
export const eyeBetween = (from: Age, to: Age, t: number): number => lerp(from.eye, to.eye, t);
export const windBetween = (from: Age, to: Age, t: number): number => lerp(from.wind, to.wind, t);
