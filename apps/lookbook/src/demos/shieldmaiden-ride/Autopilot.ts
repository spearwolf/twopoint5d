import type {Reins} from './Controls';
import {pathX} from './landscape';
import {type Ride, turnBetween} from './Ride';

/** how far ahead on the path she looks, in metres */
const LOOK = 16;
/** how far she strays from the path into the grass, in metres, and how long a swing out and back takes, in seconds */
const [STRAY, SWING] = [17, 46];

/**
 * Rides on while nobody holds the reins, by the same reins as a player: north along the path that has no end, out into the
 * grass and back again, at a trot and at a gallop, with an arrow now and then.
 */
export class Autopilot {
  #time = 0;

  /** Takes the ride up from where she stands. */
  resume(): void {
    this.#time = 0;
  }

  /** The reins of this frame, for a view that looks along the way she rides. */
  steer({position, yaw}: Ride, delta: number): Reins {
    this.#time += delta;
    // the lane whose path lies nearest
    const lane = Math.round((position.x - pathX(position.z)) / (pathX(0, 1) - pathX(0, 0)));
    const z = position.z - LOOK;
    const x = pathX(z, lane) + STRAY * Math.max(0, Math.sin((this.#time / SWING) * Math.PI * 2 - 0.6)) ** 2;
    const off = turnBetween(yaw, Math.atan2(x - position.x, z - position.z));
    // the first seconds at a trot, so that the picture opens calm; an arrow every 16 s
    const beat = this.#time % 16;
    return {x: -Math.sin(off), y: Math.cos(off), gallop: this.#time > 5 && this.#time % 40 < 32, draw: beat > 12 && beat < 13.6};
  }
}
