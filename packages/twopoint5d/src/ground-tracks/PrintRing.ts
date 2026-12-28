import type {VO} from '../vertex-objects/types.js';
import type {VertexObjectPool} from '../vertex-objects/VertexObjectPool.js';

/** The share of its life a print keeps its full strength; it fades over the rest. */
export const HOLD = 0.35;
/** A fade is drawn in this many steps: no eye tells one from the next. */
const FADE_STEPS = 64;

/** The slot of a print in its pool. @internal */
export interface PrintVO extends VO {
  setPrintPlace(x: number, z: number, yaw: number, radius: number): void;
  setPrintState(born: number, length: number, strength: number, side: number): void;
}

/**
 * The prints of one kind: a ring of slots in the order they were left. All live equally long, so the
 * oldest ends first, and its slot is the one a full ring gives to the next. @internal
 */
export class PrintRing {
  readonly #pool: VertexObjectPool<PrintVO>;
  readonly #life: number;
  readonly #born: Float64Array;
  /** The slot the next print takes. */
  #next = 0;
  /** How many of the prints before `#next` still show. */
  #showing = 0;

  constructor(pool: VertexObjectPool<PrintVO>, life: number) {
    this.#pool = pool;
    this.#life = life;
    this.#born = new Float64Array(pool.capacity);
  }

  /** How many prints still showed at the last `expire()`, and those left since. */
  get showing(): number {
    return this.#showing;
  }

  /** The slot of a print born `now`, marked for upload; the caller writes it. */
  take(now: number): PrintVO {
    const pool = this.#pool;
    const at = this.#next;
    // the pool is filled in the order of the ring, so a slot in use is always one of an earlier round
    const vo = (at < pool.usedCount ? pool.getVO(at) : pool.createVO())!;
    pool.touchVO(vo);
    this.#born[at] = now;
    this.#next = (at + 1) % pool.capacity;
    this.#showing = Math.min(this.#showing + 1, pool.capacity);
    return vo;
  }

  /** Whether a print has faded by a step an eye can tell between `drawnAt`, the time of the last `expire()`, and `now`. */
  fades(now: number, drawnAt: number): boolean {
    if (this.#showing === 0) return false;
    const fade = this.#life * (1 - HOLD);
    return now > this.#oldest() + this.#life - fade && now - drawnAt >= fade / FADE_STEPS;
  }

  /** Lets go of the prints whose life is over at `now`. */
  expire(now: number): void {
    while (this.#showing > 0 && this.#oldest() + this.#life <= now) this.#showing--;
  }

  /** Takes every print away. */
  clear(): void {
    this.#pool.clear();
    this.#next = 0;
    this.#showing = 0;
  }

  /** The time of birth of the oldest print that shows. */
  #oldest(): number {
    const {capacity} = this.#pool;
    return this.#born[(this.#next - this.#showing + capacity) % capacity]!;
  }
}
