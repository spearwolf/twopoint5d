import {describe, expect, test} from 'vitest';
import {assertShare} from './assertShare.js';

describe('assertShare', () => {
  test.each([
    [-0.1, '-0.1'],
    [1.1, '1.1'],
    [NaN, 'NaN'],
    ['1', '"1"'],
    [undefined, 'undefined'],
  ])('what is no number from 0 to 1 is refused: %s', (value, written) => {
    expect(() => assertShare(value, 'Subject', 'x')).toThrow(
      new RangeError(`Subject: x must be a finite number from 0 to 1, got ${written}`),
    );
  });

  test.each([0, 0.5, 1])('a number from 0 to 1 passes and comes back: %s', (value) => {
    expect(assertShare(value, 'Subject', 'x')).toBe(value);
  });
});
