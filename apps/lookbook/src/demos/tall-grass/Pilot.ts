import type {Comber} from './Comber';
import {doorstep, type House, houseAt, isBlocked, nextStop, SQUARE, streetOf} from './plan';
import type {Walker, Wish} from './Walker';

/** What the pilot wants besides the way: a bottle thrown to a place. */
export interface Throw {
  readonly x: number;
  readonly z: number;
}

const {hypot, sin, cos, atan2, floor, PI} = Math;
/** how far ahead it looks for what stands in the way, in steps, and how clear of it it keeps */
const [AHEAD, CLEAR] = [[1.2, 2.4, 3.6], 0.6];
/** the turns it tries around that, and for how long it keeps to the side it took */
const [TURN, KEEPS] = [0.35, 1.5];

/**
 * Crosses the suburb while nobody plays: from porch to porch, on foot while it is quiet, bent low as soon as something moves near
 * by, still when it comes close, a bottle for whatever circles, and at a run when nothing else is left. The porches never end.
 */
export class Pilot {
  readonly wish: Wish = {x: 0, z: 0, run: false, crouch: false};
  #stop: House;
  #rest = 1.2;
  #sinceThrow = 6;
  #crouch = 0;
  /** for how long something has circled */
  #circled = 0;
  /** the side it goes around something on, 0 while the way is free, and the seconds it still keeps to it */
  #side = 0;
  #keeps = 0;

  constructor(from: {x: number; z: number}) {
    this.#stop = this.#ahead(from);
  }

  /** Takes over from wherever the player left off. */
  start(from: {x: number; z: number}): void {
    this.#stop = this.#ahead(from);
    this.#rest = 1.2;
  }

  /** the first house on the right of the street that lies ahead */
  #ahead({x, z}: {x: number; z: number}): House {
    return houseAt(streetOf(x), 1, floor((z - 11) / SQUARE));
  }

  /** `gust` is the wind where the walker is. Answers the bottle to throw in this step, if there is one. */
  update(walker: Walker, combers: readonly Comber[], gust: number, seconds: number): Throw | undefined {
    const {wish} = this;
    this.#sinceThrow += seconds;
    this.#rest -= seconds;
    this.#crouch -= seconds;
    const goal = doorstep(this.#stop, 6.4);
    const [dx, dz] = [goal.x - walker.x, goal.z - walker.z];
    const left = hypot(dx, dz);
    if (left < 1.4) {
      this.#stop = nextStop(this.#stop);
      this.#rest = 3;
    }
    let near: Comber | undefined;
    let away = Number.POSITIVE_INFINITY;
    for (const comber of combers) {
      const d = hypot(comber.x - walker.x, comber.z - walker.z);
      if (d < away) [near, away] = [comber, d];
    }
    const hunted = near !== undefined && (near.mood === 'stalk' || near.mood === 'rush');
    if (away < 12) this.#crouch = 1.4;
    this.#circled = near?.mood === 'stalk' ? this.#circled + seconds : 0;
    wish.run = hunted && near?.mood === 'rush';
    wish.crouch = !wish.run && this.#crouch > 0;
    // still while it passes, unless a gust hides every step
    const holds = this.#rest > 0 || (!hunted && away < 6.5 && gust < 0.4);
    const pace = holds ? 0 : 1;
    const way = this.#around(walker, atan2(dx, dz), left, seconds);
    wish.x = sin(way) * pace;
    wish.z = cos(way) * pace;
    // not at once: the first moments of it are for the nerves
    if (near?.mood === 'stalk' && this.#circled > 2.6 && this.#sinceThrow > 16) {
      this.#sinceThrow = 0;
      // past what circles, out to the side of the way
      const side = atan2(near.x - walker.x, near.z - walker.z);
      return {x: walker.x + sin(side) * 17, z: walker.z + cos(side) * 17};
    }
    return undefined;
  }

  /** The way to go when `way` is where one wants to: around whatever stands there, on one side of it until it is passed. */
  #around({x, z}: Walker, way: number, left: number, seconds: number): number {
    const isFree = (to: number): boolean =>
      AHEAD.every((far) => far > left || !isBlocked(x + sin(to) * far, z + cos(to) * far, CLEAR));
    this.#keeps -= seconds;
    if (isFree(way)) {
      if (this.#keeps < 0) this.#side = 0;
      if (this.#side === 0) return way;
    } else this.#keeps = KEEPS;
    for (let turn = this.#side === 0 ? TURN : 0; turn < PI; turn += TURN) {
      for (const side of this.#side === 0 ? [1, -1] : [this.#side]) {
        if (!isFree(way + turn * side)) continue;
        this.#side = side;
        return way + turn * side;
      }
    }
    return way;
  }
}
