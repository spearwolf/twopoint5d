/** What a fighter is asked for in a frame. All but `way` are true in the frame of the press alone. */
export interface Wishes {
  /** −1 to the left, 1 to the right */
  way: number;
  jump: boolean;
  punch: boolean;
  kick: boolean;
  dash: boolean;
}

export const NO_WISHES: Readonly<Wishes> = {way: 0, jump: false, punch: false, kick: false, dash: false};

export type Strike = 'jab' | 'cross' | 'uppercut' | 'kick' | 'airkick';

/** What a blow does in still air. */
export interface Blow {
  readonly damage: number;
  /** how fast it sends the other one off, in metres a second: along, and up */
  readonly push: number;
  readonly lift: number;
  /** the game holds its breath for this long */
  readonly freeze: number;
}

export const BLOWS: Readonly<Record<Strike, Blow>> = {
  jab: {damage: 4, push: 1.6, lift: 0, freeze: 0.05},
  cross: {damage: 6, push: 2.6, lift: 0, freeze: 0.07},
  uppercut: {damage: 10, push: 3, lift: 5.2, freeze: 0.13},
  kick: {damage: 8, push: 5, lift: 1.8, freeze: 0.1},
  airkick: {damage: 10, push: 5.4, lift: 2.2, freeze: 0.1},
};

/** from this force on a blow sweeps the other one off the feet */
export const FELLING = 1.45;

/**
 * How much harder a blow is in the wind: `tail` is the push of the storm along the blow, −1 against it to 1 with
 * it. Against a storm half of it is left, with it nearly twice as much arrives.
 */
export const forceOf = (tail: number): number => (tail >= 0 ? 1 + 0.9 * tail : 1 + 0.5 * tail);

export interface Flight {
  readonly speed: number;
  readonly jump: number;
  readonly gravity: number;
  /** how a full gust pushes this body, in metres a second² */
  readonly sail: number;
}

/** How far a jump carries in a wind that pushes as `push` all the way, −1 to 1: the street is 3.2 metres wide. */
export function reachOfJump({speed, jump, gravity, sail}: Flight, push: number): number {
  const seconds = (2 * jump) / gravity;
  return speed * seconds + 0.5 * push * sail * seconds * seconds;
}
