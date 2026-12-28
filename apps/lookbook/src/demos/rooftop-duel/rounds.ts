/** The three rounds, each in a weather of its own. */
export const ROUNDS = [
  {name: 'breeze', strength: 0.22},
  {name: 'squall', strength: 0.58},
  {name: 'storm', strength: 1},
] as const;

/** What the page shows beside the picture. */
export interface Report {
  /** 0 to 100 */
  health: readonly [number, number];
  wins: readonly [number, number];
  round: number;
  /** a line in the middle of the picture, `undefined` for none */
  call: {readonly big: string; readonly small: string} | undefined;
  /** a blow the wind made harder: how much */
  gale: number | undefined;
}

/** Who has won the match after these rounds: two of three; `undefined` while it runs. */
export function winnerOf(wins: readonly [number, number]): 0 | 1 | undefined {
  if (wins[0] >= 2) return 0;
  return wins[1] >= 2 ? 1 : undefined;
}
