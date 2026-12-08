import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {findHandRolled, IGNORE_MARKER} from './handRolledCheck.mjs';

/** @type {import('./handRolledCheck.mjs').HandRolledPattern} */
const FULLSCREEN = {
  entry: 'display/fullscreen.md',
  title: 'Fullscreen',
  pattern: '\\brequestFullscreen\\s*\\(',
  says: 'a fullscreen toggle of your own',
};
/** @type {import('./handRolledCheck.mjs').HandRolledPattern} */
const STATE = {entry: 'display/fullscreen.md', title: 'Fullscreen', pattern: 'fullscreenchange', says: 'the state kept by hand'};

/**
 * @param {string} file @param {number} line @param {import('./handRolledCheck.mjs').HandRolledPattern} [pattern]
 * @param {number} [endLine]
 */
const hit = (file, line, {says, entry, title} = FULLSCREEN, endLine = line) => ({file, line, endLine, says, entry, title});

describe('findHandRolled', () => {
  it('knows its marker', () => {
    assert.equal(IGNORE_MARKER, 'twopoint5d check: ignore');
  });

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

  it('skips a line that carries the marker', () => {
    const sources = [{file: 'a.ts', text: 'x.requestFullscreen(); // twopoint5d check: ignore — a kiosk page'}];
    assert.deepEqual(findHandRolled(sources, [FULLSCREEN]), []);
  });

  it('skips a line below a line that carries the marker', () => {
    const text = '// twopoint5d check: ignore — the menu of the host page\nx.requestFullscreen();\nx.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), [hit('a.ts', 3)]);
  });

  it('lets a marker at the end of a line silence that line alone', () => {
    const text = 'x.requestFullscreen(); // twopoint5d check: ignore — a kiosk page\nx.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), [hit('a.ts', 2)]);
  });

  it('takes the marker on a line above in a block comment', () => {
    const text = '/* twopoint5d check: ignore — the host page asks for it */\nx.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), []);
  });

  it('takes the marker in a comment of several lines above the code', () => {
    const text = [
      '/* twopoint5d check: ignore — the host page asks for fullscreen',
      '   itself and keeps the button in step */',
      'x.requestFullscreen();',
      'x.requestFullscreen();',
    ].join('\n');
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), [hit('a.ts', 4)]);
  });

  it('takes the marker in a run of line comments above the code', () => {
    const text = '// twopoint5d check: ignore — a kiosk page,\n// no browser chrome\nx.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), []);
  });

  it('lets an empty line end the reach of a marker', () => {
    const text = '// twopoint5d check: ignore — a kiosk page\n\nx.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), [hit('a.ts', 3)]);
  });

  it('opens no block comment for a /* inside a line comment', () => {
    const text = '// twopoint5d check: ignore — see the /* note of the host page\nx.requestFullscreen();\nx.requestFullscreen();';
    assert.deepEqual(findHandRolled([{file: 'a.ts', text}], [FULLSCREEN]), [hit('a.ts', 3)]);
  });

  it('takes the marker in an HTML comment', () => {
    const text = '<!-- twopoint5d check: ignore -->\n<button onclick="document.body.requestFullscreen()">';
    assert.deepEqual(findHandRolled([{file: 'index.html', text}], [FULLSCREEN]), []);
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
