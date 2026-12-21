import {describe, expect, it} from 'vitest';
import {FolkSchedule, type FolkTree, type FolkView} from './folkSchedule';

const PEEK = 4;

/** a ring of 40 trees, 12 m around the origin */
const RING: FolkTree[] = Array.from({length: 40}, (_, i) => {
  const angle = (i / 40) * Math.PI * 2;
  return {x: Math.cos(angle) * 12, z: Math.sin(angle) * 12};
});

/** at the origin, looking along +x */
const VIEW: FolkView = {x: 0, z: 0, dirX: 1, dirZ: 0};

const scheduleOf = (seed = 7) => {
  const schedule = new FolkSchedule({seed, peekLength: PEEK});
  schedule.update(0, RING, VIEW);
  return schedule;
};

const sameTree = (a: FolkTree | undefined, b: FolkTree | undefined) =>
  a !== undefined && b !== undefined && a.x === b.x && a.z === b.z;

describe('FolkSchedule', () => {
  it('hides twelve folk, each at a tree of its own', () => {
    const schedule = scheduleOf();
    expect(schedule.folk).toHaveLength(12);
    const trees = new Set(schedule.folk.map(({tree}) => `${tree!.x},${tree!.z}`));
    expect(trees.size).toBe(12);
    for (const {gone} of schedule.folk) expect(gone).toBe(false);
  });

  it('lets each folk peek every 3 to 8 seconds', () => {
    const schedule = scheduleOf();
    const starts: number[] = [];
    for (let time = 0; time < 120; time += 0.05) {
      schedule.update(time, RING, VIEW);
      const {peekAt} = schedule.folk[0]!;
      if (starts.at(-1) !== peekAt) starts.push(peekAt);
    }
    expect(starts.length).toBeGreaterThan(8);
    for (let i = 1; i < starts.length; i++) {
      const pause = starts[i]! - starts[i - 1]! - PEEK;
      expect(pause).toBeGreaterThanOrEqual(3 - 0.06);
      expect(pause).toBeLessThan(8 + 0.06);
    }
  });

  it('keeps a found folk gone for 4 to 8 seconds, then hides it at another tree away from the view', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const schedule = scheduleOf(seed);
      const before = schedule.folk[3]!.tree;
      expect(schedule.find(3, 10)).toBe(true);
      let back = Number.NaN;
      for (let time = 10; time < 20 && Number.isNaN(back); time += 0.05) {
        schedule.update(time, RING, VIEW);
        if (!schedule.folk[3]!.gone) back = time;
      }
      expect(back - 10).toBeGreaterThanOrEqual(4);
      expect(back - 10).toBeLessThan(8 + 0.06);
      const after = schedule.folk[3]!.tree!;
      expect(sameTree(after, before)).toBe(false);
      // no other folk hides there
      expect(schedule.folk.filter(({tree}) => sameTree(tree, after))).toHaveLength(1);
      // away from where the camera looks: outside 60° of its view direction
      expect((after.x * VIEW.dirX + after.z * VIEW.dirZ) / Math.hypot(after.x, after.z)).toBeLessThan(0.5);
    }
  });

  it('counts one per find, and never for a folk already gone', () => {
    const schedule = scheduleOf();
    expect(schedule.found).toBe(0);
    expect(schedule.find(0, 1)).toBe(true);
    expect(schedule.find(0, 1.2)).toBe(false);
    expect(schedule.find(1, 1.3)).toBe(true);
    expect(schedule.found).toBe(2);
    expect(schedule.find(99, 1.4)).toBe(false);
    expect(schedule.found).toBe(2);
  });

  it('moves a folk whose tree left the list at once, ending a peek in the middle', () => {
    const schedule = scheduleOf();
    const tree = schedule.folk[0]!.tree!;
    const without = RING.filter((t) => !sameTree(t, tree));
    // in the middle of its peek its tree leaves: no prism stands there any more, so it dives back now
    const time = schedule.folk[0]!.peekAt + PEEK / 2;
    expect(schedule.isPeeking(0, time)).toBe(true);
    schedule.update(time, without, VIEW);
    expect(without.some((t) => sameTree(t, schedule.folk[0]!.tree))).toBe(true);
    expect(schedule.isPeeking(0, time)).toBe(false);
    expect(schedule.folk[0]!.peekAt - time).toBeGreaterThanOrEqual(3);
  });

  it('takes up the tree the list holds at its place now, so a tree planted again where it stood is the one it follows', () => {
    const schedule = scheduleOf();
    const peekAt = schedule.folk[0]!.peekAt;
    // the same places, new objects: a square freed and planted again from the same scatter
    const again = RING.map(({x, z}) => ({x, z}));
    schedule.update(0.1, again, VIEW);
    for (const {tree} of schedule.folk) expect(again).toContain(tree);
    // it stays where it hides, its peek unchanged
    expect(schedule.folk[0]!.peekAt).toBe(peekAt);
  });

  it('leaves a folk without a tree when its tree left and none is free, as after an uproot', () => {
    const schedule = scheduleOf();
    schedule.update(schedule.folk[0]!.peekAt + PEEK / 2, [], VIEW);
    expect(schedule.folk.every(({tree, gone}) => gone || tree === undefined)).toBe(true);
  });

  it('leaves folk without a tree while there are too few trees, and finds none of them', () => {
    const schedule = new FolkSchedule({seed: 3, peekLength: PEEK});
    schedule.update(0, RING.slice(0, 5), VIEW);
    expect(schedule.folk.filter(({tree}) => tree !== undefined)).toHaveLength(5);
    const homeless = schedule.folk.findIndex(({tree}) => tree === undefined);
    expect(schedule.find(homeless, 1)).toBe(false);
  });

  it('is seeded: the same seed and the same calls give the same folk', () => {
    const run = (seed: number) => {
      const schedule = scheduleOf(seed);
      schedule.find(2, 3);
      for (let time = 0; time < 30; time += 0.1) schedule.update(time, RING, VIEW);
      return JSON.stringify(schedule.folk);
    };
    expect(run(11)).toBe(run(11));
    expect(run(11)).not.toBe(run(12));
  });
});
