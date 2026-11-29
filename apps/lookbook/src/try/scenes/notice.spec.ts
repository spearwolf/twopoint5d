import {describe, expect, it} from 'vitest';
import {artNotice} from './notice.js';

describe('artNotice', () => {
  it('says nothing where the art read everything', () => {
    expect(artNotice([])).toBeUndefined();
  });

  it('gives a problem of the source as a whole its reason alone', () => {
    expect(artNotice([{layer: undefined, reason: 'the pivot marker "ghost.pivot" names no layer'}])).toBe(
      'The page draws what it could read of the layers and leaves out one thing — the pivot marker "ghost.pivot" names no layer.',
    );
  });

  it('names the file of a problem that has one', () => {
    expect(artNotice([{layer: 'coral', reason: 'the file is no image', url: 'coral.png'}])).toBe(
      'The page draws what it could read of the layers and leaves out one thing — coral.png: the file is no image.',
    );
  });

  it('names the file only where the reason does not', () => {
    const reason = 'the file "empty.png" of the layer "empty" holds no pixel with an alpha above 0';
    expect(artNotice([{layer: 'empty', reason, url: 'empty.png'}])).toBe(
      `The page draws what it could read of the layers and leaves out one thing — ${reason}.`,
    );
  });

  it('names the layer only where the reason does not', () => {
    const notice = artNotice([
      {layer: 'coral', reason: 'the sheet holds no picture of the layer "coral"'},
      {layer: 'steam', reason: 'a depth that is no number — the layer stands on the plane'},
    ]);
    expect(notice).toBe(
      'The page draws what it could read of the layers and leaves out 2 things — the sheet holds no picture of the layer "coral"; steam: a depth that is no number — the layer stands on the plane.',
    );
  });
});
