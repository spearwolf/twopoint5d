import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {Body} from './Body';
import {checkPier, type PierData, PierLevel} from './PierLevel';
import {BREAKABLES, CHECKPOINTS, MACHINE, SQUADS, START} from './pierScript';

const column = (height: number, ...holes: [number, number][]) => ({height, holes});

const SMALL: PierData = {
  tile: 64,
  depth: 256,
  shear: 0.5,
  top: -2,
  cols: 5,
  rows: 3,
  // flat, a stair, a ledge, a hole over the whole depth, planks missing at the front
  columns: [column(0), column(32), column(128), column(128, [0, 256]), column(128, [0, 128])],
  tiles: Array.from({length: 15}, (_, i) => i),
};

const written = checkPier(
  JSON.parse(readFileSync(new URL('../../../public/assets/boardwalk-brawl/pier.json', import.meta.url), 'utf8')),
  '',
);

describe('PierLevel', () => {
  const level = new PierLevel(SMALL);

  it('answers the tile ids of its rows, and 0 beyond every edge', () => {
    expect(level.getTileIdAt(1, -2)).toBe(1);
    expect(level.getTileIdAt(0, -1)).toBe(5);
    expect(level.getTileIdAt(4, 0)).toBe(14);
    for (const [col, row] of [
      [-1, -1],
      [5, -1],
      [1, -3],
      [1, 1],
    ] as const) {
      expect(level.getTileIdAt(col, row)).toBe(0);
    }
  });

  it('answers a rectangle of ids as it answers each of them', () => {
    expect([...level.getTileIdsWithin(3, -2, 3, 2)]).toEqual([3, 4, 0, 8, 9, 0]);
    expect(() => level.getTileIdsWithin(0, 0, 2, 2, new Uint32Array(3))).toThrow(RangeError);
  });

  it('answers the deck at a place, and nothing over a hole', () => {
    expect(level.deckAt(10, 10)).toBe(0);
    expect(level.deckAt(130, 250)).toBe(128);
    expect(level.deckAt(200, 100)).toBeUndefined();
    expect(level.deckAt(300, 100)).toBeUndefined();
    expect(level.deckAt(300, 128)).toBe(128);
    // the last column goes on beyond the end
    expect(level.deckAt(9999, 200)).toBe(128);
  });

  it('slants the depth to the right, there and back', () => {
    expect(level.xOf(100, 60)).toBe(130);
    expect(level.alongOf(130, 60)).toBe(100);
  });

  it('refuses a pier whose tiles do not fill its grid', () => {
    expect(() => checkPier({...SMALL, tiles: [1]}, '')).toThrow('tiles');
    expect(() => checkPier({...SMALL, columns: []}, '')).toThrow('columns');
    expect(() => checkPier(null, '')).toThrow();
  });
});

describe('the pier of the demo', () => {
  const level = new PierLevel(written);

  it('has deck under everybody and everything that stands on it', () => {
    const places = [START, MACHINE, ...BREAKABLES, ...SQUADS.flatMap(({officers}) => officers)];
    for (const {along, deep} of places) expect(level.deckAt(along, deep), `${along}, ${deep}`).toBeDefined();
    for (const along of CHECKPOINTS) expect(level.deckAt(along, START.deep), `checkpoint ${along}`).toBeDefined();
  });

  it('holds the boxer up only where she can stand, with every officer between the two ends', () => {
    for (const {alarm, from, to, officers} of SQUADS) {
      expect(alarm).toBeGreaterThan(from);
      for (const {along} of officers) expect(along > alarm && along < to).toBe(true);
    }
  });

  it('draws a tile wherever a foot can stand', () => {
    for (let along = 32; along < level.length; along += 64) {
      for (const deep of [20, 128, 220]) {
        const deck = level.deckAt(along, deep);
        if (deck === undefined) continue;
        const col = Math.floor(level.xOf(along, deep) / level.tile);
        const row = -1 - Math.floor((deck + deep) / level.tile);
        if (col < level.length / level.tile) expect(level.getTileIdAt(col, row), `${along}, ${deep}`).toBeGreaterThan(0);
      }
    }
  });

  it('can be walked and jumped from the gate to the machine', () => {
    const body = new Body(level);
    body.place(START.along, START.deep);
    for (let i = 0; i < 60 * 90 && body.along < MACHINE.along; i++) {
      body.speedAlong = 330;
      if (body.grounded) {
        const deck = level.deckAt(body.along + 40, body.deep);
        if (deck === undefined || deck > body.height + 36) body.jump(940);
      }
      body.step(1 / 60);
      expect(body.drowned, `drowned at ${body.along}`).toBe(false);
    }
    expect(body.along).toBeGreaterThanOrEqual(MACHINE.along);
  });
});
