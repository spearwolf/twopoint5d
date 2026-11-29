import {describe, expect, it} from 'vitest';
import {guessGrid} from './guessGrid.js';

const flags = (length: number, empty: (index: number) => boolean): boolean[] => Array.from({length}, (_, i) => empty(i));

describe('guessGrid', () => {
  it('reads the last size of the file name, not the count before it', () => {
    expect(guessGrid({name: 'map2d-debug-tiles_4x256x256.png', width: 512, height: 512})).toEqual({
      tileWidth: 256,
      tileHeight: 256,
      margin: 0,
      spacing: 0,
      source: 'file-name',
    });
  });

  it('finds a strip of square frames inside an empty margin', () => {
    expect(
      guessGrid({
        name: 'sheet.png',
        width: 322,
        height: 66,
        emptyColumns: flags(322, (i) => i === 0 || i === 321),
        emptyRows: flags(66, (i) => i === 0 || i === 65),
      }),
    ).toEqual({tileWidth: 64, tileHeight: 64, margin: 1, spacing: 0, source: 'strip'});
  });

  it('finds the margin of nobinger-anim-sheet.png, whose art leaves 6 columns empty on the left and 12 on the right', () => {
    // the empty and the filled columns and rows of public/assets/nobinger-anim-sheet.png, as sharp decodes it
    const runs = (...lengths: number[]): boolean[] => lengths.flatMap((length, i) => Array<boolean>(length).fill(i % 2 === 0));
    expect(
      guessGrid({
        name: 'nobinger-anim-sheet.png',
        width: 322,
        height: 66,
        emptyColumns: runs(6, 55, 11, 50, 16, 46, 20, 42, 24, 40, 12),
        emptyRows: runs(3, 61, 2),
      }),
    ).toEqual({tileWidth: 64, tileHeight: 64, margin: 1, spacing: 0, source: 'strip'});
  });

  it('finds the gutters inside a margin, not around it', () => {
    // a margin of 2, tiles of 16 with gutters of 4: 3 across (2 + 16 + 4 + 16 + 4 + 16 + 2), 2 down; no
    // strip and no common size fits it whole, so the margins are tried
    const across = (i: number) => i < 2 || (i >= 18 && i < 22) || (i >= 38 && i < 42) || i >= 58;
    const down = (i: number) => i < 2 || (i >= 18 && i < 22) || i >= 38;
    expect(
      guessGrid({name: 'sheet.png', width: 60, height: 40, emptyColumns: flags(60, across), emptyRows: flags(40, down)}),
    ).toEqual({tileWidth: 16, tileHeight: 16, margin: 2, spacing: 4, source: 'gutters'});
  });

  it('finds the tiles and the spacing between them from the gutters', () => {
    expect(guessGrid({name: 'sheet.png', width: 70, height: 16, emptyColumns: flags(70, (i) => i % 18 >= 16)})).toEqual({
      tileWidth: 16,
      tileHeight: 16,
      margin: 0,
      spacing: 2,
      source: 'gutters',
    });
  });

  it('does not trust a file name with a pixel density', () => {
    expect(guessGrid({name: 'logo-1504x359@2x.png', width: 3008, height: 718})).toEqual({
      tileWidth: 3008,
      tileHeight: 718,
      margin: 0,
      spacing: 0,
      source: 'whole',
    });
  });

  it('falls back to the largest common size with two frames', () => {
    expect(guessGrid({name: 'tiles.png', width: 96, height: 64})).toEqual({
      tileWidth: 32,
      tileHeight: 32,
      margin: 0,
      spacing: 0,
      source: 'common-size',
    });
  });

  it('finds a vertical strip', () => {
    expect(guessGrid({name: 'a.png', width: 20, height: 60})).toMatchObject({tileWidth: 20, tileHeight: 20, source: 'strip'});
  });

  it('ignores a margin that differs left and right, and a file name that does not fit', () => {
    expect(guessGrid({name: 'a_50x50.png', width: 100, height: 100, emptyColumns: flags(100, (i) => i === 0)})).toMatchObject({
      tileWidth: 50,
      margin: 0,
      source: 'file-name',
    });
    expect(guessGrid({name: 'a_30x30.png', width: 192, height: 128})).toMatchObject({source: 'common-size'});
  });

  it('does not call an empty image a margin', () => {
    expect(
      guessGrid({name: 'a.png', width: 5, height: 5, emptyColumns: flags(5, () => true), emptyRows: flags(5, () => true)}),
    ).toMatchObject({margin: 0, source: 'whole'});
  });

  it('refuses gutters that differ in width', () => {
    expect(
      guessGrid({
        name: 'a.png',
        width: 31,
        height: 7,
        emptyColumns: flags(31, (i) => (i >= 10 && i < 12) || (i >= 20 && i < 23)),
      }),
    ).toMatchObject({source: 'whole'});
  });
});
