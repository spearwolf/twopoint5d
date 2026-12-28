import type {Color} from 'three/webgpu';
import {SIGNS} from './plan';

/** The colours of the eight painted signs, linear, as light. */
export const SIGN_LIGHT = [
  [1, 0, 0.68],
  [1, 0.95, 0],
  [0, 0.95, 1],
  [1, 0.2, 0.75],
  [1, 0.07, 0],
  [0.3, 0.6, 0.95],
  [1, 0.92, 0],
  [0.4, 0.05, 1],
] as const;

/** how far the light of a sign is felt, squared */
const REACH = 420;

/**
 * How strongly each sign lights a point, handed to `each` with its colour and the way to it. A sign is a line of light:
 * the nearest point of it counts.
 */
export function forEachLight(
  x: number,
  y: number,
  z: number,
  each: (color: readonly [number, number, number], strength: number, dx: number, dy: number, dz: number) => void,
): void {
  for (const sign of SIGNS) {
    const nearest = Math.min(sign.y + sign.height * 0.4, Math.max(sign.y - sign.height * 0.4, y));
    const [dx, dy, dz] = [sign.x - x, nearest - y, sign.z - z];
    const away = dx * dx + dy * dy + dz * dz;
    if (away >= REACH) continue;
    const distance = Math.sqrt(away) + 0.01;
    each(
      SIGN_LIGHT[sign.art]!,
      (sign.height * 1.15 * (1 - away / REACH) ** 2) / (away + 5),
      dx / distance,
      dy / distance,
      dz / distance,
    );
  }
}

/** The light of all the signs around a point, for what drifts or drives past them. */
export function neonAround(x: number, y: number, z: number, into: Color): Color {
  into.setRGB(0, 0, 0);
  forEachLight(x, y, z, ([r, g, b], strength) => {
    into.r += r * strength;
    into.g += g * strength;
    into.b += b * strength;
  });
  return into;
}
