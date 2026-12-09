import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {findHandRolled, patternsOf} from './findHandRolled.mjs';

/** @type {import('./findHandRolled.mjs').HandRolledPattern} */
const FULLSCREEN = {
  entry: 'display/fullscreen.md',
  title: 'Fullscreen',
  pattern: '\\brequestFullscreen\\s*\\(',
  says: 'a fullscreen toggle of your own',
};
/** @type {import('./findHandRolled.mjs').HandRolledPattern} */
const STATE = {entry: 'display/fullscreen.md', title: 'Fullscreen', pattern: 'fullscreenchange', says: 'the state kept by hand'};

/**
 * @param {string} file @param {number} line @param {import('./findHandRolled.mjs').HandRolledPattern} [pattern]
 * @param {number} [endLine]
 */
const hit = (file, line, {says, entry, title} = FULLSCREEN, endLine = line) => ({file, line, endLine, says, entry, title});

describe('findHandRolled', () => {
  it('reports a hit with its file, line, says, entry and title', () => {
    const sources = [{file: 'src/main.ts', text: 'const a = 1;\n\ndocument.body.requestFullscreen();\n'}];
    assert.deepEqual(findHandRolled(sources, [FULLSCREEN]), [hit('src/main.ts', 3)]);
  });

  it('reports two patterns on one line as two hits, in pattern order', () => {
    const sources = [{file: 'a.ts', text: "on('fullscreenchange', () => el.requestFullscreen());"}];
    assert.deepEqual(findHandRolled(sources, [STATE, FULLSCREEN]), [hit('a.ts', 1, STATE), hit('a.ts', 1)]);
  });

  it('sorts hits by file and line', () => {
    const sources = [
      {file: 'src/b.ts', text: 'x.requestFullscreen()'},
      {file: 'src/a.ts', text: '\nx.requestFullscreen()\n\nx.requestFullscreen()'},
    ];
    assert.deepEqual(findHandRolled(sources, [FULLSCREEN]), [hit('src/a.ts', 2), hit('src/a.ts', 4), hit('src/b.ts', 1)]);
  });

  it('folds the hits of one pattern on consecutive lines into one, from its first to its last line', () => {
    const text = 'a.requestFullscreen();\nb.requestFullscreen();\nc.requestFullscreen();\n\nd.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), [hit('a.ts', 1, FULLSCREEN, 3), hit('a.ts', 5)]);
  });

  it('folds each pattern on its own where two run over the same lines', () => {
    const text = "on('fullscreenchange', () => el.requestFullscreen());\non('fullscreenchange', () => el.requestFullscreen());";
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [STATE, FULLSCREEN]), [
      hit('a.ts', 1, STATE, 2),
      hit('a.ts', 1, FULLSCREEN, 2),
    ]);
  });

  it('counts lines of a CRLF file', () => {
    const lineEnd = {...FULLSCREEN, pattern: '\\)$'};
    const sources = [{file: 'a.ts', text: 'a\r\nrequestFullscreen()\r\n'}];
    assert.deepEqual(findHandRolled(sources, [FULLSCREEN, lineEnd]), [hit('a.ts', 2), hit('a.ts', 2, lineEnd)]);
  });

  it('answers [] for no patterns or no sources', () => {
    assert.deepEqual(findHandRolled([{file: 'a.ts', text: 'x.requestFullscreen()'}], []), []);
    assert.deepEqual(findHandRolled([], [FULLSCREEN]), []);
  });
});

describe('patternsOf', () => {
  it('collects the handRolled patterns of the entries in catalog order, without the samples', () => {
    const entries = [
      {file: 'display/fullscreen.md', data: {title: 'Fullscreen', handRolled: [{pattern: 'a', says: 'x', hit: 'a', miss: 'b'}]}},
      {file: 'display/display.md', data: {title: 'Display'}},
      {file: 'sprites/sprite-picking.md', data: {title: 'Picking', handRolled: [{pattern: 'c', says: 'y', hit: 'c', miss: 'd'}]}},
    ];
    assert.deepEqual(patternsOf(entries), [
      {entry: 'display/fullscreen.md', title: 'Fullscreen', pattern: 'a', says: 'x'},
      {entry: 'sprites/sprite-picking.md', title: 'Picking', pattern: 'c', says: 'y'},
    ]);
  });
});
