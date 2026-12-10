// The fenced code blocks of a Markdown document, read line by line as CommonMark reads them.
// Every module of the repo that has to tell code from text in Markdown reads it here — the checks
// and the site's /llms.txt alike.
//
// Backtick and tilde fences count alike, and a fence counts where CommonMark sees one:
// indented at most three columns past the start of its line or past the content of the list
// item it sits in, the line of the item's marker included. A tab moves on to the next
// multiple of four columns, before a fence as after a list marker. A line indented further
// is code of an indented block and neither opens nor closes a fence. A backtick fence whose
// info string holds a backtick opens nothing. A line of three or more of the same `*`, `-`
// or `_`, spaced or not, is a thematic break and no list item. A block inside a list item
// ends with the item, at the first line that is not blank and is indented less than the
// item's content.
//
// `scripts/checkDocSnippets/extractSnippets.test.mjs` holds these rules.

// applied to the rest of a line behind its indentation and its list markers
const OPENING_FENCE = /^(`{3,}|~{3,})(.*)$/;
const CLOSING_FENCE = /^([ \t]*)(`{3,}|~{3,})\s*$/;
// a bullet or an ordered marker of a list item, and the spaces and tabs after it
const LIST_ITEM = /^([-+*]|\d{1,9}[.)])([ \t]+|$)/;
// CommonMark: three or more of the same `*`, `-` or `_`, spaced or not, make a thematic break,
// which wins over a list item
const THEMATIC_BREAK = /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const LEADING_WHITESPACE = /^[ \t]*/;

// CommonMark: a fence may be indented up to three columns past the start of its container,
// the line or the content of a list item; four or more make the line code of an indented block
const MAX_FENCE_INDENT = 3;

/**
 * @typedef {object} FencedBlock
 * @property {'`' | '~'} fence
 * @property {number} size the length of the opening run
 * @property {string} info what follows the run on the fence line, untrimmed
 * @property {number} indent the column the fence starts at
 * @property {number} base the content column of the list item the fence sits in, 0 outside a list
 * @property {number} line the number of the fence line, from 1
 */

/**
 * @typedef {object} MarkdownLine
 * @property {string} text
 * @property {number} line from 1
 * @property {'text' | 'open' | 'code' | 'close'} kind
 * @property {FencedBlock | undefined} block the block the line opens, is code of or closes
 * @property {FencedBlock | undefined} ended a block left open that the end of its list item
 *   ended right before this line; the line itself is read outside it
 * @property {string | undefined} rest of a `text` line: the line behind its indentation and
 *   the list markers that start on it; `undefined` for a blank line and for a line that
 *   opens nothing (code of an indented block, a thematic break, an item with an empty or
 *   indented first line)
 */

/**
 * The column a run of spaces and tabs that starts at column `from` ends at: a tab moves on to the
 * next multiple of 4.
 * @param {string} whitespace
 * @param {number} [from]
 * @returns {number}
 */
const columnsOf = (whitespace, from = 0) => {
  let column = from;
  for (const char of whitespace) column = char === '\t' ? column + 4 - (column % 4) : column + 1;
  return column;
};

/**
 * Every line of a document, read as CommonMark reads it: text, or the fence that opens a
 * block, a code line of it, or the fence that closes it. A block left open at the end is
 * not reported; its `open` line has no `close` and no `ended` after it.
 *
 * @param {readonly string[]} lines without their line endings
 * @returns {MarkdownLine[]}
 */
export function markdownLines(lines) {
  /** @type {MarkdownLine[]} */
  const read = [];
  /** @type {number[]} the content columns of the list items the next line may sit in, innermost last */
  const listContent = [];
  /** @type {FencedBlock | undefined} */
  let open;

  lines.forEach((text, index) => {
    const line = index + 1;
    /** @type {FencedBlock | undefined} */
    let ended;
    if (open !== undefined) {
      // CommonMark: a line that is not blank and is indented less than the content of the list
      // item the block sits in ends the item, and the block with it — code has no lazy
      // continuation. The line is read again outside the block: it may open the next one
      const whitespace = LEADING_WHITESPACE.exec(text)?.[0] ?? '';
      if (text.trim() !== '' && columnsOf(whitespace) < open.base) {
        ended = open;
        open = undefined;
      } else {
        const kind = closes(open, text) ? 'close' : 'code';
        read.push({text, line, kind, block: open, ended: undefined, rest: undefined});
        if (kind === 'close') open = undefined;
        return;
      }
    }

    if (text.trim() === '') {
      read.push({text, line, kind: 'text', block: undefined, ended, rest: undefined});
      return;
    }

    const whitespace = LEADING_WHITESPACE.exec(text)?.[0] ?? '';
    const markers = readListMarkers(listContent, text, whitespace, columnsOf(whitespace));
    if (markers == null) {
      read.push({text, line, kind: 'text', block: undefined, ended, rest: undefined});
      return;
    }
    const {column, base, rest} = markers;
    const block = openedBlock(rest, column, base, line);
    if (block === undefined) {
      read.push({text, line, kind: 'text', block: undefined, ended, rest});
      return;
    }
    open = block;
    read.push({text, line, kind: 'open', block, ended, rest: undefined});
  });

  return read;
}

/**
 * Whether a line in an open block is the fence that closes it.
 *
 * @param {FencedBlock} open
 * @param {string} text
 * @returns {boolean}
 */
function closes(open, text) {
  const closing = CLOSING_FENCE.exec(text);
  if (closing == null) return false;
  // both groups of the pattern always take part in a match
  const indent = /** @type {string} */ (closing[1]);
  const run = /** @type {string} */ (closing[2]);
  // CommonMark: only a run of the same character, at least as long as the opening one, closes
  return columnsOf(indent) - open.base <= MAX_FENCE_INDENT && run.charAt(0) === open.fence && run.length >= open.size;
}

/**
 * Takes the list items off a line that start on it, and keeps the content columns of the items
 * in `listContent`; the rest of the line behind the markers is what may open a fence.
 *
 * @param {number[]} listContent the content columns of the list items the line may sit in, innermost last
 * @param {string} text
 * @param {string} whitespace the indentation of the line
 * @param {number} indent the column the indentation ends at
 * @returns {{column: number, base: number, rest: string} | null} the column and the list content
 *   column the rest of the line starts at, and the rest; `null` if the line opens nothing: code of
 *   an indented block, a thematic break, or an item with an empty or indented first line
 */
function readListMarkers(listContent, text, whitespace, indent) {
  // a line indented less than the content of a list item is outside that item. Paragraphs are
  // not tracked: a lazy continuation line of a paragraph ends the item here, and a list marker
  // that may not interrupt a paragraph (an empty item, an ordered one that does not start at 1)
  // starts one all the same, which CommonMark does neither; only a fence four or more columns
  // deep that follows such a line is read differently
  while (listContent.length > 0 && /** @type {number} */ (listContent.at(-1)) > indent) listContent.pop();
  let base = listContent.at(-1) ?? 0;
  // code of an indented block, or text that goes on a paragraph: it opens no fence and no
  // list item
  if (indent - base > MAX_FENCE_INDENT) return null;

  // the line is read from its first character on: a list marker hands the rest of the line on
  // as the first line of its item, which may open a fence or start with another marker
  let column = indent;
  let rest = text.slice(whitespace.length);
  for (;;) {
    if (THEMATIC_BREAK.test(rest)) return null;
    const item = LIST_ITEM.exec(rest);
    if (item == null) break;
    const start = column + /** @type {string} */ (item[1]).length;
    const end = columnsOf(/** @type {string} */ (item[2]), start);
    rest = rest.slice(item[0].length);
    // CommonMark: the content starts after 1 to 4 columns of spaces or tabs; on an otherwise
    // empty line, or after 5 or more (the item starts with indented code), one column past the
    // marker
    const content = rest === '' || end - start > 4 ? start + 1 : end;
    listContent.push(content);
    // an empty first line, or one of indented code, opens no fence and holds no other marker
    if (content !== end) return null;
    column = content;
    base = content;
  }
  return {column, base, rest};
}

/**
 * The block a line opens, `undefined` for a line that opens none.
 *
 * @param {string} rest the line behind its indentation and list markers
 * @param {number} column the column the rest starts at
 * @param {number} base the content column of the list item the line sits in, 0 outside a list
 * @param {number} line
 * @returns {FencedBlock | undefined}
 */
function openedBlock(rest, column, base, line) {
  const match = OPENING_FENCE.exec(rest);
  if (match == null) return undefined;
  // the groups of the pattern always take part in a match
  const run = /** @type {string} */ (match[1]);
  const info = /** @type {string} */ (match[2]);
  // the run is backticks or tildes, so its first character is one of them
  const fence = /** @type {'`' | '~'} */ (run.charAt(0));
  // CommonMark: the info string of a backtick fence holds no backtick, so a line such
  // as "```inline``` prose" opens nothing; the info string of a tilde fence may
  if (fence === '`' && info.includes('`')) return undefined;
  return {fence, size: run.length, info, indent: column, base, line};
}
