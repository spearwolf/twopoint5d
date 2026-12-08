// What `twopoint5d check` finds: the lines of a project's code that match a pattern of the
// feature catalog (`handRolled` of an entry). Shipped as it is into `bin/` of the npm package,
// so it imports nothing at all.

/**
 * A line that carries this is not reported, nor is the first line of code below a comment that
 * carries it — a comment of one line or of several, with no empty line in between.
 */
export const IGNORE_MARKER = 'twopoint5d check: ignore';

/** a line that starts a comment: `//`, `/*`, a `*` of a block comment, `<!--` */
const COMMENT_START = /^\s*(\/\/|\/\*|\*|<!--)/;

/**
 * @typedef {{entry: string, title: string, pattern: string, says: string}} HandRolledPattern
 * `entry` is the file of the catalog entry relative to the catalog, `display/fullscreen.md`;
 * `pattern` a regular expression over one line of source, without flags.
 */

/**
 * @typedef {{file: string, line: number, endLine: number, says: string, entry: string, title: string}} HandRolledHit
 * `line` counts from 1; `endLine` is the last of the consecutive lines one pattern hit, `line` itself for one.
 */

/**
 * @param {{file: string, text: string}[]} sources
 * @param {HandRolledPattern[]} patterns
 * @returns {HandRolledHit[]} sorted by file, then line, then the order of `patterns`; the hits of one
 *   pattern on consecutive lines are one hit
 */
export function findHandRolled(sources, patterns) {
  const compiled = patterns.map((pattern) => ({...pattern, regex: new RegExp(pattern.pattern)}));
  /** @type {HandRolledHit[]} */
  const hits = [];
  for (const {file, text} of [...sources].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))) {
    /** @type {Map<number, HandRolledHit>} the last hit of each pattern in this file, by its index */
    const last = new Map();
    let inBlock = false; // inside a `/* */` or `<!-- -->` comment that opened on an earlier line
    let ignoring = false; // a comment above carried the marker, and no code or empty line has come since
    text.split(/\r?\n/).forEach((line, index) => {
      const isComment = inBlock || COMMENT_START.test(line);
      const ignored = ignoring || line.includes(IGNORE_MARKER);
      if (isComment) {
        const opens = Math.max(line.lastIndexOf('/*'), line.lastIndexOf('<!--'));
        const closes = Math.max(line.lastIndexOf('*/'), line.lastIndexOf('-->'));
        inBlock = inBlock ? closes < 0 : !/^\s*\/\//.test(line) && opens > closes;
        ignoring = ignored;
      } else ignoring = false;
      if (ignored) return;

      compiled.forEach(({regex, says, entry, title}, patternIndex) => {
        if (!regex.test(line)) return;
        const previous = last.get(patternIndex);
        if (previous !== undefined && previous.endLine === index) previous.endLine = index + 1;
        else {
          const hit = {file, line: index + 1, endLine: index + 1, says, entry, title};
          hits.push(hit);
          last.set(patternIndex, hit);
        }
      });
    });
  }
  return hits;
}
