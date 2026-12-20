import {hashUnit, SALT} from './hash.js';

export interface GroveCell {
  /** The grove cell whose seed point is nearest. */
  cellX: number;
  cellZ: number;
  /** The grove cell across the nearest border. */
  nextX: number;
  nextZ: number;
  /** The distance to the nearest bisector with another of the nine seed points. */
  border: number;
  /** 1 at the seed point, 0 on a border. */
  age: number;
}

const scratch: GroveCell = {cellX: 0, cellZ: 0, nextX: 0, nextZ: 0, border: 0, age: 0};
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
    const dx = px - x;
    const dz = pz - z;
    const distSq = dx * dx + dz * dz;
    if (distSq < nearestSq) {
      nearestSq = distSq;
      nearest = i;
    }
  }
  let border = Infinity;
  let next = 0;
  for (let i = 0; i < 9; i++) {
    if (i === nearest) continue;
    const bx = pointX[i]! - pointX[nearest]!;
    const bz = pointZ[i]! - pointZ[nearest]!;
    const between = Math.sqrt(bx * bx + bz * bz);
    const dx = pointX[i]! - x;
    const dz = pointZ[i]! - z;
    const distSq = dx * dx + dz * dz;
    const toBisector = (distSq - nearestSq) / (2 * between);
    if (toBisector < border) {
      border = toBisector;
      next = i;
    }
  }
  scratch.cellX = cx + (nearest % 3) - 1;
  scratch.cellZ = cz + Math.floor(nearest / 3) - 1;
  scratch.nextX = cx + (next % 3) - 1;
  scratch.nextZ = cz + Math.floor(next / 3) - 1;
  scratch.border = border;
  scratch.age = border / (Math.sqrt(nearestSq) + border);
  return scratch;
}

/** The index a unit draws from cumulative weights; the last cumulative is the total. */
export function drawIndex(cumulative: readonly number[], unit: number): number {
  const target = unit * cumulative[cumulative.length - 1]!;
  let index = 0;
  while (index < cumulative.length - 1 && cumulative[index]! <= target) index++;
  return index;
}

/** The index of the species of a grove cell, drawn by weight from the hash of the cell. */
export function groveSpeciesIndex(
  groves: {readonly cumulative: readonly number[]},
  cellX: number,
  cellZ: number,
  seed: number,
): number {
  return drawIndex(groves.cumulative, hashUnit(cellX, cellZ, seed, SALT.groveSpecies));
}

/** The species of a grove cell, drawn by weight from the hash of the cell. */
export function groveSpecies(
  groves: {readonly names: readonly string[]; readonly cumulative: readonly number[]},
  cellX: number,
  cellZ: number,
  seed: number,
): string {
  return groves.names[groveSpeciesIndex(groves, cellX, cellZ, seed)]!;
}
