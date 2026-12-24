import {describe, expect, it} from 'vitest';
import {countFittingTags, type TagBox} from './countFittingTags';

/** Rows of tags 20 px high and 5 px apart, each row given by the right edges of its tags. */
const rows = (...rights: number[][]): TagBox[] =>
  rights.flatMap((row, i) => row.map((right) => ({top: i * 25, right, bottom: i * 25 + 20})));

const room = {right: 100, counterWidth: 25};

describe('countFittingTags', () => {
  it('keeps every tag when all rows fit, however full the last one is', () => {
    expect(countFittingTags(rows([40, 100], [50, 100]), {...room, bottom: 45})).toBe(4);
  });

  it('leaves out the rows that do not fit whole', () => {
    expect(countFittingTags(rows([40, 90], [30, 70], [60]), {...room, bottom: 60})).toBe(4);
  });

  it('gives up tags at the end of the last row until the counter fits', () => {
    expect(countFittingTags(rows([40, 90], [30, 70, 95], [60]), {...room, bottom: 60})).toBe(4);
  });

  it('leaves the row above alone when the counter takes the last row for itself', () => {
    expect(countFittingTags(rows([40, 100], [95], [60]), {...room, bottom: 60})).toBe(2);
  });

  it('keeps none when no row fits', () => {
    expect(countFittingTags(rows([40], [60]), {...room, bottom: 10})).toBe(0);
  });

  it('is 0 for a card without tags', () => {
    expect(countFittingTags([], {...room, bottom: 60})).toBe(0);
  });
});
