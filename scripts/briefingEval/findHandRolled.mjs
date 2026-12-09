// The lines of an eval run's code that match a pattern of the feature catalog (`handRolled` of an
// entry): the mechanical count of the briefing eval beside the judges' (docs/briefing-eval/README.md).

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
 * @param {{file: string, data: unknown}[]} entries the catalog's, as `readCatalog()` answers them
 * @returns {HandRolledPattern[]} every pattern of every entry, in catalog order
 */
export function patternsOf(entries) {
  return entries.flatMap(({file, data}) => {
    const {title, handRolled = []} = /** @type {{title: string, handRolled?: {pattern: string, says: string}[]}} */ (data);
    return handRolled.map(({pattern, says}) => ({entry: file, title, pattern, says}));
  });
}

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
    text.split(/\r?\n/).forEach((line, index) => {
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
