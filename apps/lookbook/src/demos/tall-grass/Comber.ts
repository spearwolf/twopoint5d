import {MathUtils} from 'three/webgpu';
import type {SeededRandom} from '../utils/seededRandom';
import type {Lane} from './Lane';
import {keepOut} from './plan';

/** Who walks through the grass. */
export interface Prey {
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly speed: number;
  readonly crouched: boolean;
  /** stands where nothing grows: no comber leaves the grass */
  readonly safe: boolean;
  /** pushes the mower, which is heard from afar */
  readonly mowing: boolean;
}

/** Something that broke. */
export interface Noise {
  readonly x: number;
  readonly z: number;
  /** the seconds since */
  age: number;
}

export interface Hunt {
  /** the seconds of the scene */
  readonly time: number;
  readonly prey: Prey;
  readonly lane: Lane;
  readonly noises: readonly Noise[];
  readonly pack: readonly Comber[];
  /** how high the grass grows, 0 to 1 */
  readonly growthAt: (x: number, z: number) => number;
  /** the gust at a place, 0 to 1: where the wind moves the grass nobody sees what else does */
  readonly gustAt: (x: number, z: number) => number;
}

/** `roam` it knows of nobody, `trail` it follows a lane, `stalk` it circles, `rush` it comes, `lured` a noise, `leave` it gives up */
export type Mood = 'roam' | 'trail' | 'stalk' | 'rush' | 'lured' | 'leave';

const PACE: Record<Mood, number> = {roam: 2.7, trail: 4.9, stalk: 5.2, rush: 8.8, lured: 6.6, leave: 6.2};
const TURN: Record<Mood, number> = {roam: 1.7, trail: 3, stalk: 3, rush: 4.2, lured: 3.2, leave: 3};
/** grass lower than this hides nothing, and none of them goes there */
export const COVER = 0.16;
/** the seconds a lane is warm enough to follow */
const WARM = 38;
/** how far off it stays while it circles, from where it jumps, and how near is caught */
const [RING, LEAP, CATCH] = [8.5, 4.6, 1.15];
const LEAP_SECONDS = 0.75;
/** one that is farther off than this has been outrun, and another one of them is met so far ahead */
const [OUTRUN, AHEAD] = [80, 46];
/** the turns it tries when bare ground lies ahead, the smallest first */
const DODGES = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2, 2.7, -2.7, Math.PI];

const {clamp, damp} = MathUtils;
const {sin, cos, atan2, hypot, PI} = Math;
const turnTo = (from: number, to: number): number => ((((to - from + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI;

/** How far a comber notices `prey` from: a crouched one hardly, a runner across three gardens, and all of them less in a gust. */
export const noticed = (prey: Prey, gust: number): number => {
  const open = prey.mowing
    ? 42
    : prey.crouched
      ? prey.speed > 0.1
        ? 7.5
        : 3.5
      : prey.speed > 3
        ? 36
        : prey.speed > 0.1
          ? 23
          : 16;
  return open * (1 - 0.55 * gust);
};

/** What lives in the grass. It is never told where the prey is: it has to notice it, cross its lane, or hear something break. */
export class Comber {
  x: number;
  z: number;
  yaw: number;
  vx = 0;
  vz = 0;
  mood: Mood = 'roam';
  /** how far its back stands out of the grass, 0 to 1 */
  rise = 0;
  /** the share of a leap it is through, 0 on the ground */
  leap = 0;
  /** the beat of its legs, in turns */
  beat = 0;
  readonly #dice: SeededRandom;
  readonly #hand: number;
  #goalX: number;
  #goalZ: number;
  /** the seconds left of what it is at */
  #patience = 0;
  #point = -1;
  #heard = new WeakSet<Noise>();
  #showing = 0;
  #untilShow: number;
  #time = 0;

  constructor(dice: SeededRandom, x: number, z: number) {
    this.#dice = dice;
    this.x = this.#goalX = x;
    this.z = this.#goalZ = z;
    this.yaw = dice.range(-PI, PI);
    this.#hand = dice.next() < 0.5 ? -1 : 1;
    this.#untilShow = dice.range(1, 6);
  }

  get speed(): number {
    return hypot(this.vx, this.vz);
  }

  /** Puts it somewhere, on its way there. */
  place(x: number, z: number, yaw: number, mood: Mood, patience: number): void {
    Object.assign(this, {x, z, yaw, mood, vx: sin(yaw) * PACE[mood], vz: cos(yaw) * PACE[mood], leap: 0});
    this.#patience = patience;
  }

  /** Lets its back stand out of the grass for so many seconds. */
  surface(seconds: number): void {
    this.#showing = seconds;
    this.#untilShow = seconds + 3;
    this.rise = 1;
  }

  /** One step. Answers whether it has got its prey. */
  update(seconds: number, hunt: Hunt): boolean {
    this.#time += seconds;
    this.#patience -= seconds;
    const {prey} = hunt;
    if (hypot(prey.x - this.x, prey.z - this.z) > OUTRUN) this.#meet(hunt);
    const away = hypot(prey.x - this.x, prey.z - this.z);
    if (this.leap === 0) this.#decide(hunt, away);
    this.#aim(hunt, away);
    this.#run(seconds, hunt);
    this.#show(seconds, away);
    return this.leap > 0.25 && !prey.safe && hypot(prey.x - this.x, prey.z - this.z) < CATCH;
  }

  /** The land has no end, and there is something in every lawn: whoever outruns this one comes towards the next. */
  #meet({prey, growthAt}: Hunt): void {
    const way = (prey.speed > 0.1 ? atan2(prey.vx, prey.vz) : this.yaw) + this.#dice.range(-1, 1);
    const [x, z] = [prey.x + sin(way) * AHEAD, prey.z + cos(way) * AHEAD];
    // not on a street or in a house; it is asked again in the next step
    if (growthAt(x, z) > 0.5) this.place(x, z, way + PI, 'roam', 0);
  }

  #turn(mood: Mood, patience: number): void {
    this.mood = mood;
    this.#patience = patience;
  }

  #decide(hunt: Hunt, away: number): void {
    const {prey, lane, noises, time, pack} = hunt;
    for (const noise of noises) {
      if (this.#heard.has(noise) || hypot(noise.x - this.x, noise.z - this.z) > 34) continue;
      this.#heard.add(noise);
      this.#goalX = noise.x;
      this.#goalZ = noise.z;
      this.#turn('lured', 9);
      return;
    }
    const sees = away < noticed(prey, hunt.gustAt(prey.x, prey.z));
    switch (this.mood) {
      case 'lured':
        if (this.#patience < 0) this.#turn('roam', 0);
        return;
      case 'leave':
        if (this.#patience < 0) this.#turn('roam', 0);
        return;
      case 'rush':
        if (prey.safe || this.#patience < 0) this.#turn('leave', 4);
        else if (away < LEAP) this.leap = 0.001;
        return;
      case 'stalk':
        if (this.#patience > 0) return;
        if (!sees && away > RING * 1.6) this.#turn('roam', 0);
        else if (prey.safe) this.#turn('leave', this.#dice.range(4, 8));
        // one at a time: the others go on around
        else if (pack.some((other) => other.mood === 'rush')) this.#patience = 1.5;
        else this.#turn('rush', 4.5);
        return;
      case 'trail':
      case 'roam':
        if (sees) {
          this.#turn('stalk', this.#dice.range(3.2, 6.5));
          return;
        }
    }
    if (this.mood === 'trail') {
      const next = lane.at(this.#point);
      if (next === undefined) this.#turn('roam', 0);
      else if (hypot(next.x - this.x, next.z - this.z) < 1.6) this.#point++;
      return;
    }
    this.#point = lane.find(this.x, this.z, 2.4, time - WARM);
    if (this.#point >= 0) this.#turn('trail', 0);
  }

  #aim({prey, lane}: Hunt, away: number): void {
    switch (this.mood) {
      case 'roam': {
        if (this.#patience > 0 && hypot(this.#goalX - this.x, this.#goalZ - this.z) > 3) return;
        // it keeps to the gardens around, without knowing why
        const [way, far] = [this.#dice.range(-PI, PI), this.#dice.range(5, 22)];
        this.#goalX = prey.x + sin(way) * far;
        this.#goalZ = prey.z + cos(way) * far;
        this.#patience = this.#dice.range(5, 10);
        return;
      }
      case 'trail': {
        const next = lane.at(this.#point);
        if (next) [this.#goalX, this.#goalZ] = [next.x, next.z];
        return;
      }
      case 'stalk': {
        // a little ahead of itself on the ring around the prey
        const angle = atan2(this.x - prey.x, this.z - prey.z) + this.#hand * 0.55;
        const ring = RING + 1.5 * sin(this.#time * 0.8 + this.#hand);
        this.#goalX = prey.x + sin(angle) * ring;
        this.#goalZ = prey.z + cos(angle) * ring;
        return;
      }
      case 'rush': {
        const lead = clamp(away / 9, 0, 0.6);
        this.#goalX = prey.x + prey.vx * lead;
        this.#goalZ = prey.z + prey.vz * lead;
        return;
      }
      case 'lured': {
        if (hypot(this.#goalX - this.x, this.#goalZ - this.z) > 2.5 || this.#patience < 0) return;
        // around what broke, nearer and nearer
        const angle = this.#time * 1.6 * this.#hand;
        this.#goalX += sin(angle) * 0.12;
        this.#goalZ += cos(angle) * 0.12;
        return;
      }
      case 'leave':
        this.#goalX = this.x + (this.x - prey.x);
        this.#goalZ = this.z + (this.z - prey.z);
    }
  }

  #run(seconds: number, {growthAt, pack}: Hunt): void {
    if (this.leap > 0) {
      this.leap += seconds / LEAP_SECONDS;
      if (this.leap >= 1) {
        this.leap = 0;
        this.#turn('leave', 3.5);
      }
    } else {
      const winds = this.mood === 'rush' ? 0.12 : 0.42;
      let way = atan2(this.#goalX - this.x, this.#goalZ - this.z) + winds * sin(this.#time * 1.9 + this.#hand);
      const dodge = DODGES.find((turn) =>
        [1.3, 2.8].every((far) => growthAt(this.x + sin(way + turn) * far, this.z + cos(way + turn) * far) > COVER),
      );
      way += dodge ?? 0;
      const turn = TURN[this.mood] * (dodge ? 2.2 : 1) * seconds;
      this.yaw += clamp(turnTo(this.yaw, way), -turn, turn);
      const pace = PACE[this.mood] * (dodge === undefined ? 0 : 1) * (0.8 + 0.2 * sin(this.#time * 0.9));
      this.vx = damp(this.vx, sin(this.yaw) * pace, 5, seconds);
      this.vz = damp(this.vz, cos(this.yaw) * pace, 5, seconds);
      for (const other of pack) {
        const [dx, dz] = [this.x - other.x, this.z - other.z];
        const near = hypot(dx, dz);
        if (other === this || near > 3 || near === 0) continue;
        this.vx += (dx / near) * (3 - near) * 6 * seconds;
        this.vz += (dz / near) * (3 - near) * 6 * seconds;
      }
    }
    const [x, z] = [this.x + this.vx * seconds, this.z + this.vz * seconds];
    if (this.leap === 0 && growthAt(x, z) <= COVER && growthAt(this.x, this.z) > COVER) {
      // it stops at the edge of what hides it
      this.vx *= 0.5;
      this.vz *= 0.5;
    } else {
      this.x = x;
      this.z = z;
    }
    keepOut(this, 0.5);
    this.beat += (this.speed * seconds) / 2.6;
  }

  /** Now and then its back breaks the surface for a moment, more often the nearer it is. */
  #show(seconds: number, away: number): void {
    this.#untilShow -= seconds;
    if (this.#untilShow < 0) {
      this.#showing = this.#dice.range(0.7, 1.3);
      this.#untilShow = this.#showing + this.#dice.range(2, 4) + away * 0.12;
    }
    this.#showing -= seconds;
    const out = this.mood === 'rush' ? 0.75 : this.#showing > 0 ? 0.62 : 0;
    this.rise = damp(this.rise, out, 5, seconds);
  }
}
