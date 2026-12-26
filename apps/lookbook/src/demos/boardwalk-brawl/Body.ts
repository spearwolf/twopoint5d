import type {PierLevel} from './PierLevel';

const GRAVITY = 2300;
/** what a foot climbs without a jump: a stair, not a ledge */
const STEP = 36;
/** half the room a body takes along the pier */
const RADIUS = 20;
/** how close to the front edge and to the railing one can stand */
const FRONT = 14;
const BACK = 26;
/** below this one is in the sea */
const DROWNED = -330;

/** A body on the pier: where it stands, how it moves, and what holds it up. */
export class Body {
  along = 0;
  deep = 128;
  /** the height of the feet */
  height = 0;

  speedAlong = 0;
  speedDeep = 0;
  rise = 0;

  grounded = true;

  /** a careful body stops at a hole instead of falling into it */
  careful = false;

  readonly #level: PierLevel;

  constructor(level: PierLevel) {
    this.#level = level;
  }

  get drowned(): boolean {
    return this.height < DROWNED;
  }

  place(along: number, deep: number): void {
    this.along = along;
    this.deep = deep;
    this.height = this.#level.deckAt(along, deep) ?? 0;
    this.speedAlong = this.speedDeep = this.rise = 0;
    this.grounded = true;
  }

  jump(speed: number): void {
    this.rise = speed;
    this.grounded = false;
  }

  /** Moves the body; answers whether it landed in this step. */
  step(seconds: number): boolean {
    this.#moveAlong(this.speedAlong * seconds);
    this.#moveDeep(this.speedDeep * seconds);

    const deck = this.#level.deckAt(this.along, this.deep);
    if (this.grounded) {
      if (deck === undefined || deck < this.height - STEP) {
        this.grounded = false;
        this.rise = 0;
      } else {
        // a stair is taken in a few frames, not in one
        this.height += (deck - this.height) * Math.min(1, seconds * 20);
        return false;
      }
    }

    const before = this.height;
    this.rise -= GRAVITY * seconds;
    this.height += this.rise * seconds;
    if (this.rise <= 0 && deck !== undefined && this.height <= deck && before >= deck - STEP) {
      this.height = deck;
      this.rise = 0;
      this.grounded = true;
      return true;
    }
    return false;
  }

  /** Moves the body out of somebody's way, as far as the pier lets it. */
  nudge(along: number, deep: number): void {
    this.#moveAlong(along);
    this.#moveDeep(deep);
  }

  #moveAlong(way: number): void {
    if (way === 0) return;
    const to = Math.min(this.#level.length - RADIUS, Math.max(RADIUS, this.along + way));
    if (this.#isOpen(to + Math.sign(way) * RADIUS, this.deep)) this.along = to;
    else this.speedAlong = 0;
  }

  #moveDeep(way: number): void {
    if (way === 0) return;
    const to = Math.min(this.#level.depth - BACK, Math.max(FRONT, this.deep + way));
    if (this.#isOpen(this.along, to)) this.deep = to;
    else this.speedDeep = 0;
  }

  #isOpen(along: number, deep: number): boolean {
    const deck = this.#level.deckAt(along, deep);
    if (deck === undefined) return !(this.careful && this.grounded);
    if (this.careful && this.grounded && deck < this.height - STEP) return false;
    return deck <= this.height + STEP;
  }
}
