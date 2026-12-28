import type {Bike} from './Bike';
import {type GroundName, GROUNDS} from './grounds';
import {clearing} from './lakeside';
import type {Shot, Shots} from './Shots';
import {SPREAD, signatureWay, turnBetween, type WayPoint, wayAt} from './signature';

/** which shot from which share of the way on, and the seconds it is flown to: 0 cuts */
const CUTS: readonly (readonly [from: number, shot: Shot, seconds: number])[] = [
  [0, 'chase', 0.9],
  [0.1, 'stand', 0],
  [0.2, 'low', 0],
  [0.29, 'high', 0],
  [0.43, 'chase', 0],
  [0.53, 'stand', 0],
  [0.63, 'low', 0],
  [0.73, 'stand', 0],
  [0.83, 'low', 0],
  [0.9, 'top', 1.8],
];
/** the seconds the finished drawing is looked at */
const HOLD = 5.5;

/** What plays while nobody rides: the bike writes its signature into the ground, the cameras cut, and the next round has another ground. */
export class Showreel {
  readonly #bike: Bike;
  readonly #shots: Shots;
  readonly #spread: (ground: GroundName) => void;
  readonly #at: WayPoint = {x: 0, y: 0, z: 0, yaw: 0, bend: 0, speed: 0, time: 0};
  #way: readonly WayPoint[] | undefined;
  #time = 0;
  #slide = 0;
  #round = 0;

  /** `spread` changes the ground under the bike. */
  constructor(bike: Bike, shots: Shots, spread: (ground: GroundName) => void) {
    this.#bike = bike;
    this.#shots = shots;
    this.#spread = spread;
  }

  get playing(): boolean {
    return this.#way !== undefined;
  }

  /** Starts a round from where the bike is. */
  start(): void {
    const {x, z, yaw, speed} = this.#bike;
    // the drawing lies to the right of the bike, its first stroke right ahead, where no barge does
    const middle = clearing(x + SPREAD.halfU - 4, z - 7, SPREAD.halfU, SPREAD.halfV);
    this.#way = signatureWay(middle.x - SPREAD.u, middle.z + SPREAD.v, {x, z, yaw, speed});
    this.#time = 0;
    this.#slide = 0;
    this.#shots.drawing = middle;
  }

  /** Hands the bike back as it is, on the way it goes. */
  stop(): void {
    if (this.#way === undefined) return;
    this.#way = undefined;
    this.#shots.drawing = undefined;
    this.#shots.show('chase', this.#bike, 0.7);
  }

  update(seconds: number): void {
    const way = this.#way;
    if (way === undefined) return;
    this.#time += seconds;
    const {time: end, yaw: last} = way.at(-1)!;
    if (this.#time > end) {
      // past the last stroke it rides on, out of the picture
      const {x, z, speed} = this.#bike;
      this.#bike.carry(
        x + Math.sin(last) * speed * seconds,
        0,
        z + Math.cos(last) * speed * seconds,
        last,
        Math.sin(last) * speed,
        Math.cos(last) * speed,
        seconds,
      );
      if (this.#time > end + HOLD) {
        this.#round++;
        this.#spread(GROUNDS[this.#round % GROUNDS.length]!);
        this.start();
      }
      return;
    }
    const at = wayAt(way, this.#time, this.#at);
    // the nose points into the bend, the tighter and the faster the more: it slides through every curve
    const slide = at.y > 0 ? 0 : Math.max(-0.85, Math.min(0.85, at.bend * at.speed * 0.4));
    this.#slide += turnBetween(this.#slide, slide) * (1 - Math.exp(-7 * seconds));
    const yaw = at.yaw + this.#slide;
    this.#bike.carry(at.x, at.y, at.z, yaw, Math.sin(at.yaw) * at.speed, Math.cos(at.yaw) * at.speed, seconds);

    const share = this.#time / end;
    const cut = CUTS.filter(([from]) => share >= from).at(-1)!;
    this.#shots.show(cut[1], this.#bike, cut[2]);
  }
}
