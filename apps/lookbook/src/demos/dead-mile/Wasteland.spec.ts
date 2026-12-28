import {AABB2, PlantingBudget} from '@spearwolf/twopoint5d';
import {Object3D} from 'three/webgpu';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {Autopilot} from './Autopilot';
import {touches} from './crash';
import {Drive} from './Drive';
import type {Horde} from './Horde';
import {ASPHALT, isHighway, offRoad} from './highways';
import {deadOf, FOOTPRINTS, thingsOf} from './places';
import {type Solid, Wasteland} from './Wasteland';

const models: Record<string, Object3D> = Object.fromEntries(
  [...Object.keys(FOOTPRINTS), ...Array.from({length: 6}, (_, i) => `poster_${i}`)].map((name) => [name, new Object3D()]),
);

describe('Wasteland', () => {
  let dead: Set<string>;
  let horde: Horde;
  let gone: Set<string>;

  beforeEach(() => {
    dead = new Set();
    gone = new Set();
    const spawn = vi.fn((id: string) => {
      dead.add(id);
      return () => dead.delete(id);
    });
    horde = {spawn} as unknown as Horde;
  });

  const settle = (seed = 7): Wasteland => new Wasteland({models, budget: new PlantingBudget(1000), seed, gone, horde});
  const go = (world: Wasteland, x: number, z: number): void => {
    world.follow(x, z);
    world.things.budget.update(0);
  };
  const solidsOf = (world: Wasteland): string[] => {
    const found = world.solids.findWithin(new AABB2(-9e4, -9e4, 1e6, 1e6), []);
    return found.map(({thing, x, z}) => `${thing.id} ${thing.kind} ${x.toFixed(3)} ${z.toFixed(3)}`).sort();
  };

  it('sets the same things down on every visit, and keeps nothing of the squares it left', () => {
    const world = settle();
    go(world, 40, 0);
    const [before, count] = [solidsOf(world), world.standing.size];
    expect(before.length).toBeGreaterThan(300);
    go(world, 40, -50_000);
    expect(world.standing.size).toBe(count);
    expect(solidsOf(world).some((solid) => before.includes(solid))).toBe(false);
    go(world, 40, 0);
    expect(solidsOf(world)).toEqual(before);
    world.dispose();
  });

  it('leaves out what was taken, and moves nothing else', () => {
    const world = settle();
    go(world, 40, 0);
    const before = solidsOf(world);
    const crate = world.solids.findWithin(new AABB2(-400, -400, 900, 800), []).find(({thing}) => thing.kind === 'crate')!;
    gone.add(crate.thing.id);
    world.remove(crate);
    expect(crate.model.parent).toBeNull();
    const without = before.filter((solid) => !solid.startsWith(`${crate.thing.id} `));
    expect(solidsOf(world)).toEqual(without);
    go(world, 40, 20_000);
    go(world, 40, 0);
    expect(solidsOf(world)).toEqual(without);
    world.dispose();
  });

  it('is another world under another seed', () => {
    const [one, other] = [settle(7), settle(8)];
    go(one, 40, 4000);
    go(other, 40, 4000);
    expect(solidsOf(one)).not.toEqual(solidsOf(other));
    one.dispose();
    other.dispose();
  });

  it('leaves nothing behind: no solid, no lamp, no siren, nobody', () => {
    const world = settle();
    go(world, 40, 0);
    expect(world.lamps.size).toBeGreaterThan(0);
    expect(world.sirens.size).toBeGreaterThan(0);
    expect(dead.size).toBeGreaterThan(0);
    world.dispose();
    expect(solidsOf(world)).toEqual([]);
    expect([world.lamps.size, world.sirens.size, world.standing.size, dead.size]).toEqual([0, 0, 0, 0]);
  });
});

describe('Autopilot', () => {
  it.each([7, 12, 4711])('finds a way through a minute and a half of world %i, whatever lies on the road', (seed) => {
    const horde = {spawn: () => () => undefined} as unknown as Horde;
    const world = new Wasteland({models, budget: new PlantingBudget(1000), seed, gone: new Set(), horde});
    const [drive, pilot, near, contact] = [new Drive(), new Autopilot(), [] as Solid[], {nx: 0, nz: 0, depth: 0}];
    drive.place(42, 34, Math.PI, 16);
    let stood = 0;
    for (let i = 0; i < 90 * 60; i++) {
      if (i % 30 === 0) {
        world.follow(drive.x, drive.z);
        world.things.budget.update(0);
      }
      drive.update(1 / 60, pilot.steer(drive, world.solids, 1 / 60), true);
      if (Math.abs(drive.speed) < 3) stood++;
      for (const solid of world.solids.findWithin(new AABB2(drive.x - 5, drive.z - 5, 10, 10), near)) {
        if (solid.thing.kind === 'crate' || solid.thing.kind === 'fuel') continue;
        for (const along of [1.55, 0, -1.5]) {
          const [x, z] = [drive.x + Math.sin(drive.yaw) * along, drive.z + Math.cos(drive.yaw) * along];
          if (touches(solid, x, z, 1.02, contact)) drive.bounce(contact, along);
        }
      }
    }
    expect(stood / 60).toBeLessThan(8); // seconds it stood, before something it had to back out of
    expect(-drive.z).toBeGreaterThan(1800);
    expect(offRoad(drive.x, drive.z)).toBeLessThan(30);
    world.dispose();
  });
});

/** the dice of a square, for a look at many squares without a map */
const dice = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

describe('thingsOf()', () => {
  const squares = Array.from({length: 600}, (_, i) => ({
    col: (i % 24) - 12,
    row: Math.floor(i / 24) - 40,
    x: 0,
    z: 0,
    random: dice(i * 7919),
  }));

  it('names each thing once', () => {
    const ids = squares.flatMap((square) => thingsOf(square).map(({id}) => id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('sets no two things into each other', () => {
    for (const square of squares) {
      const things = thingsOf(square);
      things.forEach((thing, i) => {
        for (const other of things.slice(i + 1)) expect(Math.hypot(thing.x - other.x, thing.z - other.z)).toBeGreaterThan(1.5);
      });
    }
  });

  it('builds the big things beside the road', () => {
    for (const {col, row, random} of squares.filter((square) => isHighway(square.col))) {
      const [x, z] = [col * 80, row * 80];
      for (const thing of thingsOf({col, row, x, z, random})) {
        if (thing.kind === 'motel' || thing.kind === 'station' || thing.kind === 'water_tower') {
          expect(offRoad(thing.x, 1e4 + 40)).toBeGreaterThan(ASPHALT + 6);
        }
      }
    }
  });
});

describe('deadOf()', () => {
  it('gathers more of them on the highways than in the open', () => {
    const count = (col: number): number =>
      Array.from({length: 300}, (_, i) => deadOf({col, row: i, x: 0, z: 0, random: dice(i * 104729)}).length).reduce(
        (a, b) => a + b,
      );
    expect(count(0)).toBeGreaterThan(count(1) * 1.5);
  });
});
