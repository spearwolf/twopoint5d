// The links of a shipped guide as the npm package carries them. A guide is written for GitHub
// and an editor, so it links files that the package does not ship (`../src/…`, the other docs).
// Those go to the file on GitHub at the release tag; a link into the shipped set stays relative.
import path from 'node:path';
import {markdownLines} from '../shared/markdownFences.mjs';

const GITHUB_BLOB = 'https://github.com/spearwolf/twopoint5d/blob/';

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
 * @param {{file: string, shipped: (repoPath: string) => boolean, ref: string}} options
 *   `file` the repo-relative POSIX path of the Markdown file, `ref` the git ref of GitHub URLs (`v0.26.0`)
 * @returns {string} the Markdown with every inline link outside the shipped set pointing to GitHub at `ref`
 */
export function rewritePackageLinks(markdown, options) {
  const {file, shipped, ref} = options;

  /** @param {string} url */
  const rewriteUrl = (url) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('#') || url.startsWith('/')) return url;
    const hashAt = url.indexOf('#');
    const linked = hashAt < 0 ? url : url.slice(0, hashAt);
    const hash = hashAt < 0 ? '' : url.slice(hashAt);
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), linked));
    if (target === '..' || target.startsWith('../')) {
      throw new Error(`rewritePackageLinks: ${url} in ${file} points outside the repository`);
    }
    return shipped(target) ? url : `${GITHUB_BLOB}${ref}/${target}${hash}`;
  };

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
