import {SeededRandom} from '../utils/seededRandom';
import type {Fighter} from './Fighter';
import {NO_WISHES, reachOfJump, type Wishes} from './moves';
import {roofAt, ROOFS, streetBetween} from './plan';
import type {Storm} from './Storm';

/** Plays a fighter — and reads the wind as a player learns to: it waits for the gust that carries. */
export class Autopilot {
  readonly #random: SeededRandom;
  readonly #nerve: number;
  #decidedAt = -9;
  #patience = 0.2;
  #way = 0;
  #waitsSince = 0;

  /** @param nerve 0 to 1: how fast it decides, and how rarely it steps back */
  constructor(seed: number, nerve: number) {
    this.#random = new SeededRandom(seed);
    this.#nerve = nerve;
  }

  steer(now: number, self: Fighter, foe: Fighter, storm: Storm): Wishes {
    const wishes: Wishes = {...NO_WISHES, way: this.#way};
    const way = foe.x >= self.x ? 1 : -1;
    const apart = Math.abs(foe.x - self.x);
    const tail = storm.pushAt(self.x, 0) * way;
    if (self.isInAir) {
      wishes.way = way;
      wishes.kick = apart < 1.7 && self.speedY < 2 && foe.canBeHit(now);
      return wishes;
    }

    if (streetBetween(self.x, foe.x) && !foe.isLost) {
      // to the edge, and there it waits for a gust from behind
      const [near, far] = ROOFS;
      const edge = way === 1 ? near.right - 0.5 : far.left + 0.5;
      const isAtEdge = (self.x - edge) * way > -0.25;
      wishes.way = isAtEdge ? 0 : way;
      if (!isAtEdge) this.#waitsSince = now;
      const isCarried = reachOfJump(self.traits, tail * 0.8) > far.left - near.right + 0.75;
      // no gust to carry it: after a while it takes a run-up, unless the wind stands against it
      const isRunning = self.playing === 'dash';
      if (isAtEdge && (isCarried || isRunning)) {
        wishes.way = way;
        wishes.jump = true;
      } else if (isAtEdge && now - this.#waitsSince > 2.5 && tail > -0.12) wishes.dash = true;
      return wishes;
    }
    this.#waitsSince = now;

    // a combination that has begun is seen through more often than not
    if (self.playing === 'jab' || self.playing === 'cross') {
      wishes.punch = this.#random.next() < 0.12 + 0.1 * this.#nerve;
      return wishes;
    }
    if (now - this.#decidedAt < this.#patience) return wishes;
    this.#decidedAt = now;
    const random = this.#random;
    this.#patience = random.range(0.1, 0.42 - 0.24 * this.#nerve);
    this.#way = 0;
    if (!foe.canBeHit(now)) {
      this.#way = apart < 1.6 ? -way : 0;
    } else if (apart > 2.4) {
      // against a storm it stands its ground, with it it comes flying
      if (tail > 0.45 && random.next() < 0.6) {
        this.#way = way;
        if (random.next() < 0.55) wishes.jump = true;
        else wishes.dash = true;
      } else this.#way = tail < -0.4 && random.next() < 0.7 ? 0 : way;
    } else if (apart > 1.25) {
      this.#way = way;
      if (random.next() < 0.3 + 0.3 * tail) wishes.kick = true;
    } else {
      const choice = random.next();
      if (choice < 0.26 + 0.35 * Math.max(0, tail)) wishes.kick = true;
      else if (choice < 0.88) wishes.punch = true;
      else this.#way = -way;
    }
    // nobody walks backwards over the edge
    if (this.#way !== 0 && roofAt(self.x + this.#way * 0.9) === undefined) this.#way = 0;
    wishes.way = this.#way;
    return wishes;
  }
}
