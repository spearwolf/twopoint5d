// The tables of the guides as GitHub and the site render them: GFM splits a table row at every
// unescaped `|`, inside a code span as well, so a cell such as `'xy|bottom-left'` falls apart
// into two. Inside a table the code span has to write it `\|`. Pure — the caller reads the guides.
import {forEachLineOutsideFences} from '../catalog/markdown.mjs';

/**
 * @param {Map<string, string>} guides the file name of each guide and its Markdown
 * @returns {string[]} one line per code span that splits its cell
 */
export function checkGuideTables(guides) {
  /** @type {string[]} */
  const offences = [];
  for (const [file, markdown] of guides) {
    forEachLineOutsideFences(markdown, (line) => {
      if (!/^ {0,3}\|/.test(line)) return;
      for (const [span] of line.matchAll(/`[^`]+`/g)) {
        if (/(^|[^\\])\|/.test(span)) offences.push(`${file}: ${span} splits its table cell at the |; write \\| in it`);
      }
    });
  }
  return offences;
}
