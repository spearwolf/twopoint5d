import {gorge} from './gorge';
import {cell, crest, lerp, noise, ramp} from './noise';

/** One of the lands to fly over: all there is to it is two functions. */
export interface Land {
  /** the ground at a place: what `Terrain` draws, what a tree stands on, what the glider crashes into */
  heightAt(x: number, z: number): number;
  /** what the paint of the ground wants to know about a place: three values from 0 to 1, in a layer of the `Terrain`; the fourth is kept for the light */
  face(x: number, z: number, height: number, out: Float32Array): void;
  /** the land without its steps, for what only asks where the hills are: the shadow a ridge throws */
  bulk(x: number, z: number): number;
  /** how low the glider flies over it by itself, in metres */
  low: number;
  /** how far out from the gorge there is something to see, against the terraces */
  wide: number;
}

/** 0 and 1 of an angle: a value that runs round and round, in a form that can be mixed between two cells */
const wind = (turns: number, out: Float32Array): void => {
  out[0] = 0.5 + 0.5 * Math.cos(turns * 2 * Math.PI);
  out[1] = 0.5 + 0.5 * Math.sin(turns * 2 * Math.PI);
};

// ── the terraces ─────────────────────────────────────────────────────────────────────────────────────────────────

/** how high a terrace stands above the next, in metres, and the share of a terrace its wall takes */
export const STOREY = 6;
export const WALL = 0.26;
/** the layers of the bare rock are thicker */
const LEDGE = 17;

const slopes = (x: number, z: number): number => {
  const off = Math.abs(gorge(x, z) + 34 * noise(x / 170, z / 170, 21));
  // the cliff the river has cut, high here and gone there
  const cliff = 96 * ramp(-0.22, 0.26, noise(x / 760, z / 760, 22)) + 7;
  const wall = cliff * ramp(24, 34 + cliff * 0.62, off);
  // above it the slope people have cut their fields into, with spurs and hollows
  const up = Math.max(0, off - 60);
  const hill = 0.38 * up * (1 - up / 2400) + 50 * crest(x / 460, z / 460, 23) * ramp(40, 260, off);
  const peak = 210 * crest(x / 900 + 3.1, z / 900, 24) * ramp(260, 620, off);
  return wall + hill + peak - 7 * ramp(26, 12, off);
};

/** how much of a place is under the plough, 0 bare rock to 1 */
const farmed = (x: number, z: number, height: number): number =>
  ramp(-0.2, -0.08, noise(x / 520, z / 520, 25)) * ramp(7, 12, height) * ramp(330, 280, height);

/** steps out of a slope: a floor, then a wall at the end of it that climbs to the next, rounded so that no edge falls between two samples */
const steps = (height: number, storey: number, wall: number): number => {
  const storeys = height / storey;
  const floor = Math.floor(storeys);
  return storey * (floor + ramp(1 - wall, 1, storeys - floor));
};

const crags = (x: number, z: number, height: number): number => {
  const rough = height + 7 * noise(x / 46, z / 46, 26) + 3 * noise(x / 15, z / 15, 27);
  return lerp(rough, steps(rough, LEDGE, 0.45), 0.72);
};

export const terraces: Land = {
  low: 2,
  wide: 1,
  bulk: slopes,
  heightAt(x, z) {
    const height = slopes(x, z);
    if (height < 6) return height;
    const farm = farmed(x, z, height);
    if (farm >= 1) return steps(height, STOREY, WALL);
    const rock = crags(x, z, height);
    return farm <= 0 ? rock : lerp(rock, steps(height, STOREY, WALL), farm);
  },
  face(x, z, _height, out) {
    const height = slopes(x, z);
    wind(height / STOREY, out);
    out[2] = farmed(x, z, height);
  },
};

// ── the badland ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The craters of one size: a bowl, a rim thrown up around it, one at most in a cell. */
function craters(x: number, z: number, size: number, seed: number): number {
  const i = Math.floor(x / size);
  const j = Math.floor(z / size);
  let height = 0;
  for (let a = i - 1; a <= i + 1; a++) {
    for (let b = j - 1; b <= j + 1; b++) {
      const dice = cell(a, b, seed + 2);
      if (dice < 0.3) continue;
      const radius = size * (0.05 + 0.43 * dice);
      const dx = x - (a + cell(a, b, seed)) * size;
      if (Math.abs(dx) > 1.8 * radius) continue;
      const away = Math.hypot(dx, z - (b + cell(a, b, seed + 1)) * size) / radius;
      if (away >= 1.8) continue;
      height += radius * (away < 1 ? 0.5 * away * away - 0.36 : 0.14 * (1 - ramp(1, 1.8, away)));
    }
  }
  return height;
}

const wastes = (x: number, z: number): number => {
  const off = Math.abs(gorge(x, z) + 26 * noise(x / 120, z / 120, 31));
  const mesa = 120 * ramp(0.02, 0.09, noise(x / 820, z / 820, 32));
  const land = 58 + 60 * noise(x / 640, z / 640, 33) + mesa * ramp(90, 170, off);
  return lerp(-4, land, ramp(16, 74, off)) + (craters(x, z, 760, 34) + craters(x, z, 240, 38)) * ramp(60, 150, off);
};

export const badland: Land = {
  low: 2,
  wide: 2.6,
  bulk: wastes,
  heightAt(x, z) {
    const height = wastes(x, z) + craters(x, z, 74, 42) * 0.7;
    const rough = height + 5 * noise(x / 60, z / 60, 45) + 1.6 * noise(x / 13, z / 13, 46);
    return lerp(rough, steps(rough, 13, 0.5), 0.6);
  },
  face(x, z, _height, out) {
    out[0] = 0.5 + 0.7 * noise(x / 210, z / 210, 47);
    out[1] = 0.5 + 0.7 * noise(x / 34, z / 34, 48);
    // cracks: a net of lines where two noises change sign
    out[2] = Math.min(1, 6 * Math.min(Math.abs(noise(x / 52, z / 52, 49)), Math.abs(noise(x / 71, z / 71, 50))));
  },
};

// ── the stepped city ─────────────────────────────────────────────────────────────────────────────────────────────

/** the side of a block with its street, the side of a house and the height of a floor, in metres */
export const BLOCK = 64;
export const LOT = 16;
export const FLOOR = 4;

const quays = (x: number, z: number): number => {
  const off = Math.abs(gorge(x, z));
  const hill = 0.36 * Math.max(0, off - 90) * (1 - off / 3200) + 120 * crest(x / 1100, z / 1100, 61) * ramp(120, 420, off);
  return off < 56 ? -8 : 8 + hill;
};

/** the floors a house stands above its street: low ones, few high ones, and none on a square or a street */
const floors = (i: number, j: number): number => {
  const [u, v] = [i & 3, j & 3];
  if (u === 0 || v === 0) return 0;
  const block = cell(i >> 2, j >> 2, 62);
  if (block < 0.12) return 0;
  const house = cell(i, j, 63);
  return Math.floor(2 + house * 5 + (block > 0.86 ? 14 * house : 0) + (block > 0.6 ? 3 : 0));
};

export const city: Land = {
  low: 5,
  wide: 1,
  bulk: quays,
  heightAt(x, z) {
    // a house is as high in every corner; the last sample before a wall belongs to the street
    const [i, j] = [Math.floor(x / LOT), Math.floor(z / LOT)];
    const middle = quays((Math.floor(i / 4) + 0.6) * BLOCK, (Math.floor(j / 4) + 0.6) * BLOCK);
    if (middle < 0) return -8;
    const ground = FLOOR * 2 * Math.round(middle / (FLOOR * 2));
    return ground + FLOOR * floors(i, j);
  },
  face(x, z, _height, out) {
    const [i, j] = [Math.floor(x / LOT), Math.floor(z / LOT)];
    out[0] = cell(i, j, 64);
    out[1] = floors(i, j) > 0 ? 1 : 0;
    out[2] = cell(i >> 2, j >> 2, 65);
  },
};

export const LANDS = {terraces, badland, city} as const;
export type LandName = keyof typeof LANDS;
