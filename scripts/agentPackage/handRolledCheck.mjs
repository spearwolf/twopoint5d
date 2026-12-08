// What `twopoint5d check` finds: the lines of a project's code that match a pattern of the
// feature catalog (`handRolled` of an entry). Shipped as it is into `bin/` of the npm package,
// so it imports nothing at all.

/** A line that carries this, or sits below a line that does, is not reported. */
export const IGNORE_MARKER = 'twopoint5d check: ignore';

/**
 * @typedef {{entry: string, title: string, pattern: string, says: string}} HandRolledPattern
 * `entry` is the file of the catalog entry relative to the catalog, `display/fullscreen.md`;
 * `pattern` a regular expression over one line of source, without flags.
 */

/**
 * @typedef {{file: string, line: number, says: string, entry: string, title: string}} HandRolledHit
 * `line` counts from 1.
 */

/**
 * @param {{file: string, text: string}[]} sources
 * @param {HandRolledPattern[]} patterns
 * @returns {HandRolledHit[]} sorted by file, then line, then the order of `patterns`
 */
export function findHandRolled(sources, patterns) {
  const compiled = patterns.map((pattern) => ({...pattern, regex: new RegExp(pattern.pattern)}));
  /** @type {HandRolledHit[]} */
  const hits = [];
  for (const {file, text} of [...sources].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))) {
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (line.includes(IGNORE_MARKER) || (lines[index - 1] ?? '').includes(IGNORE_MARKER)) return;
      for (const {regex, says, entry, title} of compiled) {
        if (regex.test(line)) hits.push({file, line: index + 1, says, entry, title});
      }
    });
  }
  return hits;
}
