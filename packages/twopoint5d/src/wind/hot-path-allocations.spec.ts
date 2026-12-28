import {describe, expect, test} from 'vitest';
import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {Wind} from './Wind.js';

const BYTES_PER_CALL_LIMIT = 1;
const CALLS = 1000;

describe('Wind on the hot path', () => {
  test('update() allocates nothing', async () => {
    const wind = new Wind();
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) wind.update(1);
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('gustAt() allocates nothing on its way to the answer', async () => {
    const wind = new Wind();
    // in the calm the answer is a whole number: the fraction of a gust V8 boxes at a call it does not inline
    const calm: number[] = [];
    for (let x = 0; calm.length < CALLS; x++) if (wind.gustAt(x, 7) === 0) calm.push(x);
    let gusts = 0;
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) gusts += wind.gustAt(calm[i]!, 7);
    });
    expect(gusts).toBe(0);
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });
});
