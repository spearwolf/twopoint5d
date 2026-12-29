import {beforeAll, describe, expect, it} from 'vitest';
import {SeededRandom} from '../utils/seededRandom';
import {COVER, Comber, type Hunt, type Noise, noticed, type Prey} from './Comber';
import {Lane} from './Lane';
import {Lawn} from './Lawn';
import {Pilot} from './Pilot';
import {doorstep, houseNear, plotAt} from './plan';
import {Walker} from './Walker';

const prey = (over: Partial<Prey> = {}): Prey => ({
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  speed: 0,
  crouched: false,
  safe: false,
  mowing: false,
  ...over,
});
const hunt = (over: Partial<Hunt> = {}): Hunt => ({
  time: 0,
  prey: prey(),
  lane: new Lane(),
  noises: [],
  pack: [],
  growthAt: () => 1,
  gustAt: () => 0,
  ...over,
});
/** Runs one for a while and answers the seconds until `done`, or none. */
const run = (comber: Comber, seconds: number, at: Hunt, done: () => boolean = () => false): number | undefined => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    comber.update(1 / 60, {...at, time: at.time + t});
    if (done()) return t;
  }
  return undefined;
};

describe('noticed()', () => {
  it('sees a runner from farther than a walker, and one who creeps hardly at all', () => {
    const walks = noticed(prey({speed: 2}), 0);
    expect(noticed(prey({speed: 5}), 0)).toBeGreaterThan(walks);
    expect(noticed(prey({speed: 1, crouched: true}), 0)).toBeLessThan(walks / 2);
  });

  it('sees half as far in a gust', () => {
    expect(noticed(prey({speed: 2}), 1)).toBeLessThan(noticed(prey({speed: 2}), 0) / 2);
  });
});

describe('Comber', () => {
  // far from every house and post, whose walls a comber walks around
  const [X, Z] = [0, 200];
  const comber = (dx: number, dz: number) => new Comber(new SeededRandom(5), X + dx, Z + dz);
  const there = (over: Partial<Prey> = {}) => prey({x: X, z: Z, ...over});

  it('circles what it notices, then comes and jumps', () => {
    const one = comber(15, 0);
    const at = hunt({prey: there({speed: 2})});
    expect(run(one, 1, at, () => one.mood === 'stalk')).toBeDefined();
    expect(run(one, 9, at, () => one.mood === 'rush')).toBeGreaterThan(2);
    expect(run(one, 5, at, () => one.leap > 0)).toBeDefined();
  });

  it('gets who stands still in its way, and nobody on bare ground', () => {
    const catches = (safe: boolean) => {
      const one = comber(6, 0);
      one.place(X + 6, Z, -Math.PI / 2, 'rush', 5);
      for (let t = 0; t < 4; t += 1 / 60) if (one.update(1 / 60, hunt({prey: there({safe})}))) return true;
      return false;
    };
    expect(catches(false)).toBe(true);
    expect(catches(true)).toBe(false);
  });

  it('follows a lane it crosses to its end, without having seen anybody', () => {
    const lane = new Lane();
    for (let i = 0; i < 30; i++) lane.tread(X + i, Z, i * 0.4);
    const one = comber(2, 1);
    one.place(X + 2, Z + 1, 0, 'roam', 5);
    const at = hunt({lane, time: 14, prey: there({x: X + 60, crouched: true})});
    expect(run(one, 0.5, at, () => one.mood === 'trail')).toBeDefined();
    expect(run(one, 12, at, () => one.x > X + 26)).toBeDefined();
  });

  it('lets a cold lane be', () => {
    const lane = new Lane();
    for (let i = 0; i < 30; i++) lane.tread(X + i, Z, i * 0.4);
    const one = comber(2, 1);
    one.place(X + 2, Z + 1, 0, 'roam', 5);
    run(one, 0.5, hunt({lane, time: 90, prey: there({x: X + 60, crouched: true})}));
    expect(one.mood).toBe('roam');
  });

  it('goes to what breaks, once, whatever it was at', () => {
    const noise: Noise = {x: X + 30, z: Z, age: 0};
    const one = comber(10, 0);
    one.place(X + 10, Z, 0, 'stalk', 5);
    const at = hunt({noises: [noise], prey: there({speed: 2})});
    run(one, 0.1, at);
    expect(one.mood).toBe('lured');
    expect(run(one, 8, at, () => Math.hypot(one.x - noise.x, one.z - noise.z) < 4)).toBeDefined();
    expect(run(one, 12, at, () => one.mood !== 'lured')).toBeDefined();
  });

  it('is met again farther on by whoever outruns it', () => {
    const one = comber(-300, 0);
    one.update(1 / 60, hunt({prey: there({vz: -4.9, speed: 4.9})}));
    expect(Math.hypot(one.x - X, one.z - Z)).toBeLessThan(50);
    expect(one.z).toBeLessThan(Z);
  });

  it('never leaves the grass', () => {
    // a mown lane between it and its prey
    const growthAt = (x: number) => (Math.abs(x - (X + 5)) < 1 ? 0.05 : 1);
    const one = comber(12, 0);
    const at = hunt({growthAt, prey: there({speed: 2})});
    let bare = 0;
    for (let t = 0; t < 40; t += 1 / 60) {
      one.update(1 / 60, at);
      if (one.leap === 0 && growthAt(one.x) < COVER) bare++;
    }
    expect(bare / (40 * 60)).toBeLessThan(0.02);
  });
});

describe('the crossing', () => {
  let lawn: Lawn;
  beforeAll(() => {
    lawn = new Lawn();
    return () => lawn.dispose();
  });

  /** Five minutes of the film without its pictures. */
  const film = (seed: number) => {
    const walker = new Walker(0.6, 22);
    const pilot = new Pilot(walker);
    const lane = new Lane();
    const noises: Noise[] = [];
    const pack = [0, 1, 2, 3].map(
      (i) => new Comber(new SeededRandom(seed + i * 13), (i % 2 ? 1 : -1) * (14 + i * 3), -14 - i * 9),
    );
    const gustAt = (x: number, z: number, time: number) => Math.max(0, Math.sin(x / 9 + z / 14 - time * 0.8));
    const growthAt = (x: number, z: number) => lawn.growthAt(x, z);
    const reached = new Set<string>();
    const [step, told] = [1 / 30, {caught: 0, stalked: 0, near: 0, bottles: 0, reached}];
    for (let time = 0; time < 300; time += step) {
      const bottle = pilot.update(walker, pack, gustAt(walker.x, walker.z, time), step);
      if (bottle) {
        noises.push({...bottle, age: 0});
        told.bottles++;
      }
      walker.update(pilot.wish, step);
      lane.tread(walker.x, walker.z, time);
      const {x, z, vx, vz, speed, crouched} = walker;
      const at: Hunt = {
        time,
        prey: {x, z, vx, vz, speed, crouched, safe: growthAt(x, z) < 0.2, mowing: false},
        lane,
        noises,
        pack,
        growthAt,
        gustAt: (gx, gz) => gustAt(gx, gz, time),
      };
      let got = false;
      for (const comber of pack) got = comber.update(step, at) || got;
      if (pack.some(({mood}) => mood === 'stalk' || mood === 'rush')) told.stalked += step;
      if (pack.some((comber) => Math.hypot(comber.x - x, comber.z - z) < 14)) told.near += step;
      for (const noise of noises) noise.age += step;
      while (noises[0] && noises[0].age > 1) noises.shift();
      const house = houseNear(x, z);
      const porch = doorstep(house, 5.9);
      if (Math.hypot(porch.x - x, porch.z - z) < 2.6) reached.add(house.id);
      if (!got) continue;
      told.caught++;
      const home = doorstep(house, 6.4);
      walker.place(home.x, home.z, 0);
      lane.clear();
      for (const comber of pack) comber.place(comber.x, comber.z, comber.yaw, 'leave', 6);
    }
    return told;
  };

  it('is tense for the pilot, and can be done', () => {
    const films = [71, 5, 900].map(film);
    for (const {reached, near} of films) {
      expect(reached.size).toBeGreaterThanOrEqual(5);
      expect(near).toBeGreaterThan(60);
    }
    const sum = (of: 'caught' | 'stalked') => films.reduce((all, one) => all + one[of], 0) / films.length;
    expect(sum('stalked')).toBeGreaterThan(40);
    expect(sum('caught')).toBeLessThan(6);
  });

  it('has bare ground to run to', () => {
    for (const spot of [0, -1, -2, -3].flatMap((row) => [...plotAt(0, row).burnt, ...plotAt(-1, row).burnt]))
      expect(lawn.growthAt(spot.x + 1, spot.z)).toBeLessThan(COVER);
  });
});
