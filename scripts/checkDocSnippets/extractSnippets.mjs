// Finds the code blocks of a Markdown document that are marked `ts check`.
//
// A pure function over text: no file system, no TypeScript. `checkDocSnippets.mjs` reads
// the files and hands them in, `compileSnippets.mjs` type-checks what comes out.
//
// Every fence is tracked, marked or not, because a `ts check` line inside another code
// block (a four-backtick block that shows Markdown, say) is an example of the marker, not
// the marker. Where a fence counts, and where its block ends, is CommonMark's rule, read in
// `scripts/shared/markdownFences.mjs`; a marked block that its list item ends is reported,
// as one that never closes is.
//
// The code of a block loses the indentation CommonMark takes off it, up to the column of
// its fence, and a snippet carries for each code line how far that moved its characters,
// so that a diagnostic points at the column of the Markdown line, tabs and all.
//
// A marker that is nearly right (`js check`, `ts check strict`) is reported instead of
// ignored: a typo must not drop a block out of the check without a word. So is a marker
// inside a blockquote, in a list item of the quote as well: `checkDocSnippets` does not
// unwrap quotes, and the block would otherwise fall out of the check in silence.
//
// In a `CHANGELOG.md` only the `## [Unreleased]` section counts, up to the next `## [`
// heading: a released section is history and shows the API of its release, so its
// blocks are neither compiled nor checked for their marker. A changelog without an
// Unreleased section has no block to check.

import {markdownLines} from '../shared/markdownFences.mjs';

// a quote marker, then any more quote markers, list markers and spaces, then a fence: a list marker
// counts only with a space or a tab behind it, as CommonMark has it
const QUOTED_FENCE = /^\s*>(?:[ \t>]|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))*(`{3,}|~{3,})(.*)$/;

/**
 * Takes up to `columns` columns of indentation off a code line, as CommonMark does with the lines
 * of a fenced block: a tab counts up to the next multiple of 4, and one that reaches past `columns`
 * leaves the rest of its width as spaces.
 * @param {string} text
 * @param {number} columns
 * @returns {{code: string, offset: number}} `offset` is what a character index in `code` needs
 *   added to point at the same character in `text`
 */
const stripIndent = (text, columns) => {
  let column = 0;
  let index = 0;
  while (index < text.length && column < columns) {
    const char = text[index];
    if (char === ' ') column += 1;
    else if (char === '\t') column += 4 - (column % 4);
    else break;
    index += 1;
  }
  const kept = column > columns ? ' '.repeat(column - columns) : '';
  return {code: kept + text.slice(index), offset: index - kept.length};
};

const MARKER = ['ts', 'check'];

const CHANGELOG = 'CHANGELOG.md';
const VERSION_HEADING = /^## \[/;
const UNRELEASED_HEADING = /^## \[Unreleased\]/;

/** @typedef {{file: string, line: number, code: string, offsets: number[]}} Snippet */
/** @typedef {{file: string, line: number, message: string}} Problem */

/**
 * @param {string} markdown
 * @param {string} file
 * @returns {{snippets: Snippet[], problems: Problem[]}}
 *   `offsets` holds for each line of `code` what a character index of that line needs added to
 *   point at the same character of the Markdown line.
 */
export function extractSnippets(markdown, file) {
  // a pure function: the name of the file tells a changelog, not the file system
  const isChangelog = file.split(/[\\/]/).pop() === CHANGELOG;
  // outside a changelog every block counts; inside one only those under `## [Unreleased]`
  let inScope = !isChangelog;
  let unreleasedSeen = false;
  /** @type {{block: import('../shared/markdownFences.mjs').FencedBlock, marked: boolean, code: string[], offsets: number[]} | undefined} */
  let open;
  /** @type {Snippet[]} */
  const snippets = [];
  /** @type {Problem[]} */
  const problems = [];

  for (const {text, line, kind, block, ended, rest} of markdownLines(markdown.split(/\r?\n/))) {
    if (ended !== undefined) {
      if (open?.marked) {
        problems.push({
          file,
          line: open.block.line,
          message: `code block marked \`ts check\` is never closed — its list item ends at line ${line}`,
        });
      }
      open = undefined;
    }

    if (kind === 'open' && block !== undefined) {
      const marker = block.info.trim();
      const words = marker.split(/\s+/).filter(Boolean);
      const marked = inScope && words.length === MARKER.length && MARKER.every((word, i) => words[i] === word);
      if (inScope && !marked && words.includes('check')) {
        problems.push({file, line, message: `unknown marker \`${marker}\` — only \`ts check\` is checked`});
      }
      open = {block, marked, code: [], offsets: []};
    } else if (kind === 'code') {
      if (open?.marked) {
        const {code, offset} = stripIndent(text, open.block.indent);
        open.code.push(code);
        open.offsets.push(offset);
      }
    } else if (kind === 'close') {
      if (open?.marked) {
        snippets.push({file, line: open.block.line + 1, code: open.code.join('\n'), offsets: open.offsets});
      }
      open = undefined;
    } else if (isChangelog && VERSION_HEADING.test(text)) {
      // a heading inside a code block is code, so the sections are followed on text lines only;
      // the first `## [` heading after `## [Unreleased]` ends the section for good
      inScope = !unreleasedSeen && UNRELEASED_HEADING.test(text);
      if (inScope) unreleasedSeen = true;
    } else if (inScope && rest !== undefined) {
      reportQuotedFence(problems, file, rest, line);
    }
  }

  if (open?.marked) {
    problems.push({file, line: open.block.line, message: 'code block marked `ts check` is never closed'});
  }

  return {snippets, problems};
}

/**
 * Reports a block marked `check` inside a blockquote, which the check does not compile.
 *
 * @param {Problem[]} problems
 * @param {string} file
 * @param {string} rest the line behind its indentation and list markers
 * @param {number} lineNumber
 */
function reportQuotedFence(problems, file, rest, lineNumber) {
  const quoted = QUOTED_FENCE.exec(rest);
  if (quoted == null) return;
  // both groups of the pattern always take part in a match
  const quotedFence = /** @type {string} */ (quoted[1]);
  const quotedRest = /** @type {string} */ (quoted[2]);
  // a quoted fence is never tracked as open: its code lines start with `>` themselves
  if (quotedFence.startsWith('`') && quotedRest.includes('`')) return;
  const info = quotedRest.trim();
  if (info.split(/\s+/).includes('check')) {
    problems.push({
      file,
      line: lineNumber,
      message: `a code block marked \`${info}\` inside a blockquote is not checked — only a \`ts check\` block outside a quote is compiled`,
    });
  }
}
