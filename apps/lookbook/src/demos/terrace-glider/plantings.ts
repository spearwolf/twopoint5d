import {Scatter} from '@spearwolf/twopoint5d';
import {gorge} from './gorge';
import {badland, city, type LandName, LOT, STOREY, terraces, WALL} from './lands';
import {cell, noise} from './noise';

/** What is planted in the hundreds and thousands, as models near by and as impostors far off. */
export const SPECIES = ['cypress', 'pine', 'mirror', 'husk'] as const;
export type Species = (typeof SPECIES)[number];

export interface Plant {
  species: Species;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/** the side of a square that is planted at once, in metres */
export const SQUARE = 128;

/** The places of a square on one land; the same ones every time it is asked. */
export type Planting = (col: number, row: number) => Plant[];

const face = new Float32Array(4);
/** Where in its terrace a place lies, 0 its outer edge to 1 the top of the next wall. */
const turnAt = (x: number, z: number): number => {
  const storeys = terraces.bulk(x, z) / STOREY;
  return storeys - Math.floor(storeys);
};
const farmAt = (x: number, z: number): number => {
  terraces.face(x, z, 0, face);
  return face[2]!;
};
/** where the slopes carry mirrors in the place of fields */
export const mirrorsAt = (x: number, z: number): boolean => noise(x / 480 + 4.4, z / 480, 71) > 0.27 && terraces.bulk(x, z) > 60;

/** how steep the hills are at a place, without their steps */
const steepAt = (land: {bulk(x: number, z: number): number}, x: number, z: number): number => {
  const here = land.bulk(x, z);
  return Math.hypot(land.bulk(x + 6, z) - here, land.bulk(x, z + 6) - here) / 6;
};

// cypresses stand in single file along the edges of the terraces, as windbreaks
const windbreaks = new Scatter({
  seed: 81,
  spacing: [9, 30],
  density: {
    fn: (x, z) => {
      const turn = turnAt(x, z);
      if (turn < 0.05 || turn > 0.2 || noise(x / 150, z / 150, 72) < 0.02) return 0;
      return farmAt(x, z) > 0.9 && !mirrorsAt(x, z) ? 1 : 0;
    },
  },
  scale: {range: [0.6, 1.15]},
  species: {cypress: 1},
  heightAt: terraces.heightAt,
});
// pines hold on to the bare rock
const crags = new Scatter({
  seed: 82,
  spacing: [8, 34],
  density: {
    scale: 210,
    clearings: 0.34,
    fn: (x, z, density) => (terraces.bulk(x, z) < 9 || farmAt(x, z) > 0.1 || steepAt(terraces, x, z) > 0.8 ? 0 : density),
  },
  scale: {range: [0.7, 1.5]},
  species: {pine: 5, cypress: 1},
  heightAt: terraces.heightAt,
});

const planted = (places: ReturnType<Scatter['placesOfSquare']>): Plant[] =>
  places.map(({x, y, z, yaw, scale, species}) => ({
    x,
    y,
    z,
    scale,
    species: species as Species,
    // the wind has bent every pine the same way
    yaw: species === 'pine' ? 0.7 + 0.5 * Math.sin(yaw) : yaw,
  }));

const farms: Planting = (col, row) => {
  const plants = [...planted(windbreaks.placesOfSquare(col, row, SQUARE)), ...planted(crags.placesOfSquare(col, row, SQUARE))];
  // heliostats in rows, on the floors of the terraces
  for (let x = col * SQUARE + 5; x < (col + 1) * SQUARE; x += 9.5) {
    for (let z = row * SQUARE + 4; z < (row + 1) * SQUARE; z += 8) {
      if (!mirrorsAt(x, z) || farmAt(x, z) < 0.99) continue;
      const turn = turnAt(x, z);
      if (turn < 0.12 || turn > 1 - WALL - 0.12) continue;
      plants.push({species: 'mirror', x, y: terraces.heightAt(x, z), z, yaw: -1.02, scale: 0.85});
    }
  }
  return plants;
};

const wreckage: Planting = (col, row) => {
  const plants: Plant[] = [];
  for (let i = 0; i < 3; i++) {
    const [a, b, c] = [cell(col, row, 90 + i), cell(col, row, 94 + i), cell(col, row, 98 + i)];
    const [x, z] = [(col + a) * SQUARE, (row + b) * SQUARE];
    if (c > 0.3 || Math.abs(gorge(x, z)) < 90 || steepAt(badland, x, z) > 0.4) continue;
    plants.push({species: 'husk', x, y: badland.heightAt(x, z), z, yaw: c * 40, scale: 0.7 + b * 0.6});
  }
  return plants;
};

const avenues: Planting = (col, row) => {
  const plants: Plant[] = [];
  // a square of planting is four blocks: trees along two sides of their streets, a grove on an empty one
  for (let i = col * (SQUARE / LOT); i < (col + 1) * (SQUARE / LOT); i++) {
    for (let j = row * (SQUARE / LOT); j < (row + 1) * (SQUARE / LOT); j++) {
      const [x, z] = [(i + 0.5) * LOT, (j + 0.5) * LOT];
      const block = cell(i >> 2, j >> 2, 62);
      const street = (i & 3) === 0 || (j & 3) === 0;
      const y = city.heightAt(x, z);
      if (y < 0 || (street ? block < 0.35 || cell(i, j, 73) < 0.3 : block >= 0.12)) continue;
      const count = street ? 1 : 3;
      for (let k = 0; k < count; k++) {
        const [a, b] = [cell(i, j, 74 + k) - 0.5, cell(i, j, 78 + k) - 0.5];
        const species = street || a > 0 ? 'cypress' : 'pine';
        plants.push({species, x: x + a * 9, y, z: z + b * 9, yaw: a * 9, scale: 0.55 + 0.5 * (b + 0.5)});
      }
    }
  }
  return plants;
};

export const PLANTINGS: Record<LandName, Planting> = {terraces: farms, badland: wreckage, city: avenues};
