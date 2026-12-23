// The rewrite of the inline links of a Markdown text, shared by the agent package
// (`scripts/agentPackage/packageLinks.mjs`) and the Markdown pages of the site
// (`apps/lookbook/src/site/markdownTwin.ts`).
import {markdownLines} from './markdownFences.mjs';

/**
 * The lines of `markdownLines()`, but with their line endings kept: the rewrite has to give back
 * everything it does not change.
 * @param {string} markdown
 * @returns {{text: string, fenced: boolean}[]} every line with its line ending, and whether it belongs to a fenced block
 */
function splitLines(markdown) {
  const texts = markdown.split(/(?<=\n)/);
  const read = markdownLines(texts.map((text) => text.replace(/\r?\n$/, '')));
  return texts.map((text, index) => ({text, fenced: read[index]?.kind !== 'text'}));
}

/**
 * @param {string} markdown
 * @param {(url: string) => string} rewriteUrl
 * @returns {string} the Markdown with the target of every inline link rewritten; code, fenced or in a span, is left alone
 */
export function rewriteMarkdownLinks(markdown, rewriteUrl) {
  // A code span (it may wrap over lines, but ends at a blank line) is matched first and kept;
  // a link yields its opening, its target and its title with the closing parenthesis.
  const inlineLink = /`(?:[^`\n]|\n(?![ \t]*\n))*`|(\[[^\]]*\]\(\s*<?)([^)\s>]+)(>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\))/g;
  /** @param {string} run */
  const rewriteRun = (run) =>
    run.replace(inlineLink, (match, open, url, close) => (open === undefined ? match : `${open}${rewriteUrl(url)}${close}`));

  let out = '';
  let run = '';
  for (const {text, fenced} of splitLines(markdown)) {
    if (fenced) {
      out += rewriteRun(run) + text;
      run = '';
    } else {
      run += text;
    }
  }
  return out + rewriteRun(run);
}
