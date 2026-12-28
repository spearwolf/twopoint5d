export interface LanePoint {
  x: number;
  z: number;
  /** when somebody trod here, in seconds of the scene */
  time: number;
}

/** as many points as last for the longest a lane is followed, at a run */
const LENGTH = 240;

/** The way somebody has come: a point every step, which goes cold. Whatever crosses it can take it up and follow it. */
export class Lane {
  /** the metres from one point to the next */
  static readonly STEP = 0.8;
  readonly #points: LanePoint[] = Array.from({length: LENGTH}, () => ({x: 0, z: 0, time: Number.NEGATIVE_INFINITY}));
  #count = 0;

  /** the number of the newest point; the oldest that is still known lies `LENGTH` before it */
  get last(): number {
    return this.#count - 1;
  }

  /** The point of a number, or none if it was never trodden or is forgotten. */
  at(number: number): LanePoint | undefined {
    if (number < 0 || number >= this.#count || number < this.#count - LENGTH) return undefined;
    return this.#points[number % LENGTH];
  }

  /** Leaves a point if the last one lies a step behind. */
  tread(x: number, z: number, time: number): void {
    const last = this.at(this.last);
    if (last && Math.hypot(last.x - x, last.z - z) < Lane.STEP) return;
    Object.assign(this.#points[this.#count++ % LENGTH]!, {x, z, time});
  }

  /** The number of the freshest point within `reach` of a place that is younger than `since`, or −1. */
  find(x: number, z: number, reach: number, since: number): number {
    for (let number = this.last; number >= Math.max(0, this.#count - LENGTH); number--) {
      const point = this.at(number)!;
      if (point.time < since) return -1;
      if (Math.hypot(point.x - x, point.z - z) < reach) return number;
    }
    return -1;
  }

  clear(): void {
    this.#count = 0;
  }
}
