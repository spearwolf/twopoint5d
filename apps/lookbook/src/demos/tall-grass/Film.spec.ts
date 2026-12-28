import {describe, expect, it} from 'vitest';
import {Film} from './Film';
import type {Shot} from './Shots';

/** The shots of a film of `seconds`, one a tenth of a second. */
const play = (seconds: number, away: number, rushed = false, blocked: (shot: Shot) => boolean = () => false): Shot[] => {
  const film = new Film();
  return Array.from({length: seconds * 10}, () => film.update(0.1, away, rushed, blocked));
};

describe('Film', () => {
  it('begins behind the scavenger and goes through every shot', () => {
    const shots = play(60, 10);
    expect(shots[0]).toBe('follow');
    expect(new Set(shots)).toEqual(new Set<Shot>(['follow', 'low', 'high', 'hunter', 'long']));
  });

  it('counts its rounds', () => {
    const film = new Film();
    for (let t = 0; t < 120; t += 0.1) film.update(0.1, 10, false, () => false);
    expect(film.round).toBe(2);
    film.start();
    expect(film.round).toBe(0);
  });

  it('looks over no comber that is far off', () => {
    expect(play(60, 50)).not.toContain('hunter');
  });

  it('leaves a shot whose camera something stands before, at once', () => {
    const film = new Film();
    while (film.update(0.1, 50, false, () => false) !== 'low');
    expect(film.update(0.1, 50, false, (shot) => shot === 'low')).toBe('high');
    expect(play(60, 10, false, (shot) => shot !== 'follow').every((shot) => shot === 'follow')).toBe(true);
  });

  it('holds on while something is coming', () => {
    const cut = (rushed: boolean) => play(20, 10, rushed).findIndex((shot) => shot !== 'follow');
    expect(cut(true)).toBeGreaterThan(cut(false) + 20);
  });
});
