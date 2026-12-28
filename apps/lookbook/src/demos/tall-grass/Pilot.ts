import type {Comber} from './Comber';
import {doorstep, STOPS} from './plan';
import type {Walker, Wish} from './Walker';

/** What the pilot wants besides the way: a bottle thrown to a place. */
export interface Throw {
  readonly x: number;
  readonly z: number;
}

const {hypot, sin, cos, atan2} = Math;

/**
 * Crosses the suburb while nobody plays: from porch to porch, on foot while it is quiet, bent low as soon as something moves near
 * by, still when it comes close, a bottle for whatever circles, and at a run when nothing else is left.
 */
export class Pilot {
  readonly wish: Wish = {x: 0, z: 0, run: false, crouch: false};
  #stop = 0;
  #rest = 1.2;
  #sinceThrow = 6;
  #crouch = 0;
  /** for how long something has circled */
  #circled = 0;

  /** `gust` is the wind where the walker is. Answers the bottle to throw in this step, if there is one. */
  update(walker: Walker, combers: readonly Comber[], gust: number, seconds: number): Throw | undefined {
    const {wish} = this;
    this.#sinceThrow += seconds;
    this.#rest -= seconds;
    this.#crouch -= seconds;
    const goal = doorstep(STOPS[this.#stop]!, 6.4);
    const [dx, dz] = [goal.x - walker.x, goal.z - walker.z];
    const left = hypot(dx, dz);
    if (left < 1.4) {
      this.#stop = (this.#stop + 1) % STOPS.length;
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
    wish.x = (dx / (left || 1)) * pace;
    wish.z = (dz / (left || 1)) * pace;
    // not at once: the first moments of it are for the nerves
    if (near?.mood === 'stalk' && this.#circled > 2.6 && this.#sinceThrow > 16) {
      this.#sinceThrow = 0;
      // past what circles, out to the side of the way
      const side = atan2(near.x - walker.x, near.z - walker.z);
      return {x: walker.x + sin(side) * 17, z: walker.z + cos(side) * 17};
    }
    return undefined;
  }
}
