import {describe, expect, it} from 'vitest';
import {patchBlades, patchGeometry, placeOf} from './grassBlades.js';
import {bladesPerCell, CELL, type GrassRing, grassRings, shareAt} from './grassRings.js';

const FULL = bladesPerCell(100);

/** The cell and the place in it, from the middle of the cell, of the blade `i` of a patch. */
const bladeOf = ({place, look}: ReturnType<typeof patchBlades>, i: number) => {
  const [x, z] = [place.getX(i) / CELL, place.getY(i) / CELL];
  return {
    cell: [Math.round(x), Math.round(z)].join(),
    x: x - Math.round(x),
    z: z - Math.round(z),
    rank: place.getZ(i),
    look: [0, 1, 2, 3].map((j) => look.array[i * 4 + j]).join(),
  };
};

describe('the blades of a grass field', () => {
  it('any first tenths of a cell cover it evenly', () => {
    const places = Array.from({length: FULL}, (_, k) => placeOf(k));
    const across = 4;
    for (let tenth = 1; tenth <= 10; tenth++) {
      const first = places.slice(0, Math.round((FULL * tenth) / 10));
      const fields = new Array<number>(across * across).fill(0);
      for (const [x, z] of first) fields[Math.floor(x * across) + across * Math.floor(z * across)]!++;
      const even = first.length / fields.length;
      expect(Math.min(...fields) / even, `the emptiest of 16 fields at ${tenth} tenths`).toBeGreaterThan(0.95);
      expect(Math.max(...fields) / even, `the fullest of 16 fields at ${tenth} tenths`).toBeLessThan(1.05);
    }
  });

  it('no two blades of a cell share a row or a column, which would show as a comb', () => {
    const places = Array.from({length: 4096}, (_, k) => placeOf(k));
    expect(new Set(places.map(([x]) => Math.floor(x * 4096))).size).toBe(4096);
    expect(new Set(places.map(([, z]) => Math.floor(z * 4096))).size).toBe(4096);
  });

  it('every ring holds the same blades in every cell, as many as it needs, the first of all cells first', () => {
    const [near, middle] = grassRings(300, 100) as [GrassRing, GrassRing];
    const one = patchBlades(near, FULL);
    const nine = patchBlades(middle, FULL);
    expect(one.place.count).toBe(FULL);
    expect(nine.place.count).toBe(9 * middle.ranks);
    for (const k of [0, 1, 77, middle.ranks - 1]) {
      const blade = bladeOf(one, k);
      const copies = Array.from({length: 9}, (_, i) => bladeOf(nine, k * 9 + i));
      expect(new Set(copies.map(({cell}) => cell)).size, `rank ${k} stands once in each cell`).toBe(9);
      for (const copy of copies) {
        expect(copy.x).toBeCloseTo(blade.x, 5);
        expect(copy.z).toBeCloseTo(blade.z, 5);
        expect(copy.rank).toBe(blade.rank);
        expect(copy.look).toBe(blade.look);
      }
    }
  });

  it('a longer seed head begins lower and is slimmer, and the stalk ends at its tip', () => {
    const [near] = grassRings(300, 10) as [GrassRing];
    const jointsOf = (earLength?: number) => {
      const {head} = patchBlades(near, bladesPerCell(10), earLength).strip;
      const joints = Array.from({length: head.count}, (_, i) => [head.getX(i), head.getY(i), head.getZ(i)] as const);
      return {
        foot: joints[0]![0],
        tip: joints.at(-1)![0],
        neck: joints.filter(([, , isHead]) => isHead === 0).at(-1)![0],
        width: Math.max(...joints.map(([, width]) => width)),
      };
    };
    expect(jointsOf()).toEqual(jointsOf(0.2));
    expect(jointsOf(0.2).neck).toBeCloseTo(0.8);
    expect(jointsOf(0.2).width).toBeCloseTo(0.95);
    expect(jointsOf(0.8)).toMatchObject({foot: 0, tip: 1});
    expect(jointsOf(0.8).neck).toBeCloseTo(0.2);
    expect(jointsOf(0.8).width).toBeCloseTo(0.475);
  });

  it('a patch has a geometry of its own over the buffers of its ring', () => {
    const blades = patchBlades(grassRings(300, 10)[2]!, bladesPerCell(10));
    const [a, b] = [patchGeometry(blades), patchGeometry(blades)];
    expect(a).not.toBe(b);
    for (const name of ['position', 'bladePlace', 'bladeLook']) expect(a.getAttribute(name)).toBe(b.getAttribute(name));
    expect(a.index!.count).toBe((3 * 2 - 1) * 3);
  });
});

describe('the rings of a grass field', () => {
  it('begin three times as far from one to the next, and stop where another would save nothing', () => {
    expect(grassRings(300, 420).map(({cells, from}) => [cells, from])).toEqual([
      [1, 0],
      [3, 19],
      [9, 57],
    ]);
    expect(grassRings(30, 420)).toHaveLength(1);
    expect(grassRings(1000, 1)).toHaveLength(4);
  });

  it('hold as many blades as stand at the nearest place they may lie at', () => {
    for (const {from, ranks} of grassRings(1000, 420)) {
      expect(ranks).toBeGreaterThanOrEqual(bladesPerCell(420) * shareAt(from));
      expect(ranks - 1).toBeLessThan(bladesPerCell(420) * shareAt(from));
    }
  });

  it('keep three pieces for a blade with a seed head', () => {
    expect(grassRings(1000, 1).map(({pieces}) => pieces)).toEqual([5, 3, 3, 2]);
    expect(grassRings(1000, 1, true).map(({pieces}) => pieces)).toEqual([5, 3, 3, 3]);
  });
});
