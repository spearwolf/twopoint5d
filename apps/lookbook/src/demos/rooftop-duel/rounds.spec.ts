import {describe, expect, it} from 'vitest';
import {ROUNDS, winnerOf} from './rounds';

describe('the rounds', () => {
  it('blow harder one after the other', () => {
    const strengths = ROUNDS.map(({strength}) => strength);
    expect(strengths).toEqual([...strengths].sort((a, b) => a - b));
    for (const strength of strengths) expect(strength).toBeLessThanOrEqual(1);
  });

  it('go to whoever takes two of them', () => {
    expect(winnerOf([0, 0])).toBeUndefined();
    expect(winnerOf([1, 1])).toBeUndefined();
    expect(winnerOf([2, 1])).toBe(0);
    expect(winnerOf([0, 2])).toBe(1);
  });
});
