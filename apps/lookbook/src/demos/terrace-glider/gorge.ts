import {noise, slope} from './noise';

/** how far apart the gorges run, in metres */
const APART = 1500;

/** What {@link gorge} found out, kept in one place: it is asked for every height of the land. */
export const at = {
  /** the way to the middle of the gorge, in metres; below 0 on its other side */
  off: 0,
  /** the direction the gorge runs in at the place, of length 1 */
  x: 1,
  z: 0,
};

/**
 * The gorges all three lands share: the line on which a slow noise changes its sign, which has no end and never
 * crosses itself. The slope of the noise turns its value into metres, so a gorge is as wide in one place as in another.
 */
export function gorge(x: number, z: number): number {
  let value = noise(x / APART, z / APART, 11);
  let dx = slope.x;
  let dz = slope.z;
  value += 0.16 * noise(x / 430, z / 430, 12);
  dx += (0.16 * APART * slope.x) / 430;
  dz += (0.16 * APART * slope.z) / 430;
  const steep = Math.max(0.55, Math.hypot(dx, dz));
  at.off = (value / steep) * APART;
  at.x = -dz / steep;
  at.z = dx / steep;
  return at.off;
}
