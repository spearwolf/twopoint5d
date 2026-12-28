// The sun as the page thinks of it: how high it stands and where, what hour that is, and how long it makes a shadow.
import {MathUtils} from 'three/webgpu';

const DEGREE = MathUtils.DEG2RAD;

/** degrees above the horizon: at the last glow the disc still touches the hills */
export const [LOWEST, HIGHEST] = [5, 74];

export interface SunPlace {
  /** degrees above the horizon */
  height: number;
  /** degrees around the horizon, 0 along +x, 90 along +z */
  way: number;
}

export const TIMES: readonly {readonly key: string; readonly name: string; readonly height: number}[] = [
  {key: '1', name: 'noon', height: 72},
  {key: '2', name: 'afternoon', height: 34},
  {key: '3', name: 'last hour', height: 12},
  {key: '4', name: 'last glow', height: LOWEST},
];

export const clampHeight = (height: number): number => MathUtils.clamp(height, LOWEST, HIGHEST);

/** The direction towards the sun, as `GroundShadowMap#setSun()` takes it. */
export function towards<T extends {set(x: number, y: number, z: number): T}>({height, way}: SunPlace, target: T): T {
  const flat = Math.cos(height * DEGREE);
  return target.set(flat * Math.cos(way * DEGREE), Math.sin(height * DEGREE), flat * Math.sin(way * DEGREE));
}

/** How many metres of shadow one metre of a pole throws on level ground. */
export const shadowOf = (height: number): number => 1 / Math.tan(height * DEGREE);

/** 0 by day to 1 at the last glow. */
export const duskAt = (height: number): number => 1 - MathUtils.smoothstep(height, LOWEST, 30);

/** The clock on a wall that stopped long ago: noon at the top, a quarter past eight where the sun goes down. */
export function hourAt(height: number): string {
  const minutes = Math.round(12 * 60 + ((HIGHEST - height) / (HIGHEST - LOWEST)) * 495);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}
