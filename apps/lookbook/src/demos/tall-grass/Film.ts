import type {Shot} from './Shots';

/** the shots in their turn and the seconds each is held at least; `hunter` waits for one that is near enough */
const TURNS: readonly (readonly [shot: Shot, seconds: number])[] = [
  ['follow', 7],
  ['low', 5.5],
  ['high', 7.5],
  ['hunter', 5],
  ['long', 6.5],
  ['follow', 6],
  ['hunter', 5],
  ['high', 6],
];

/** Cuts the film that runs while nobody plays. */
export class Film {
  /** how often it has begun anew since the start: the page shows another land each time */
  round = 0;
  #turn = 0;
  #left = TURNS[0]![1];

  start(): void {
    this.round = 0;
    this.#turn = 0;
    this.#left = TURNS[0]![1];
  }

  /**
   * The shot for this moment; `away` are the metres to the nearest comber, `rushed` whether it is coming, `blocked` answers
   * whether something stands before the camera of a shot.
   */
  update(seconds: number, away: number, rushed: boolean, blocked: (shot: Shot) => boolean): Shot {
    this.#left -= seconds;
    const over = this.#left < 0 && !(rushed && this.#left > -2.5);
    const fits = (shot: Shot, reach: number): boolean => !(shot === 'hunter' && away > reach) && !blocked(shot);
    if (over || !fits(TURNS[this.#turn]![0], 30)) {
      // `follow` always fits, so there is an end to it
      do {
        this.#turn = (this.#turn + 1) % TURNS.length;
        if (this.#turn === 0) this.round++;
      } while (!fits(TURNS[this.#turn]![0], 22));
      this.#left = TURNS[this.#turn]![1];
    }
    return TURNS[this.#turn]![0];
  }
}
