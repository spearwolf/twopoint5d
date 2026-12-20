import {hashUnit, SALT} from './hash.js';

export interface GroveCell {
  /** The grove cell whose seed point is nearest. */
  cellX: number;
  cellZ: number;
  /** The distance to the nearest bisector with another of the nine seed points. */
  border: number;
  /** 1 at the seed point, 0 on a border. */
  age: number;
}

const scratch: GroveCell = {cellX: 0, cellZ: 0, border: 0, age: 0};
const pointX = new Float64Array(9);
const pointZ = new Float64Array(9);

/**
 * The grove at a point: the nearest of the jittered seed points of the 3 × 3 grove cells around it.
 * A seed point lies in the middle half of its cell, so the nearest one is among the nine. Answers
 * into one object of the module that the next call overwrites.
 */
export function groveCell(x: number, z: number, size: number, seed: number): GroveCell {
  const cx = Math.floor(x / size);
  const cz = Math.floor(z / size);
  let nearest = 0;
  let nearestSq = Infinity;
  for (let i = 0; i < 9; i++) {
    const ix = cx + (i % 3) - 1;
    const iz = cz + Math.floor(i / 3) - 1;
    const px = (ix + 0.25 + 0.5 * hashUnit(ix, iz, seed, SALT.groveJitterX)) * size;
    const pz = (iz + 0.25 + 0.5 * hashUnit(ix, iz, seed, SALT.groveJitterZ)) * size;
    pointX[i] = px;
    pointZ[i] = pz;
    const distSq = (px - x) ** 2 + (pz - z) ** 2;
    if (distSq < nearestSq) {
      nearestSq = distSq;
      nearest = i;
    }
  }
  let border = Infinity;
  for (let i = 0; i < 9; i++) {
    if (i === nearest) continue;
    const between = Math.hypot(pointX[i]! - pointX[nearest]!, pointZ[i]! - pointZ[nearest]!);
    const distSq = (pointX[i]! - x) ** 2 + (pointZ[i]! - z) ** 2;
    border = Math.min(border, (distSq - nearestSq) / (2 * between));
  }
  scratch.cellX = cx + (nearest % 3) - 1;
  scratch.cellZ = cz + Math.floor(nearest / 3) - 1;
  scratch.border = border;
  scratch.age = border / (Math.sqrt(nearestSq) + border);
  return scratch;
}
