// The links of a shipped guide as the npm package carries them. A guide is written for GitHub
// and an editor, so it links files that the package does not ship (`../src/…`, the other docs).
// Those go to the file on GitHub at the release tag; a link into the shipped set stays relative.
import path from 'node:path';
import {rewriteMarkdownLinks} from '../shared/markdownLinks.mjs';

const GITHUB_BLOB = 'https://github.com/spearwolf/twopoint5d/blob/';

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

  return rewriteMarkdownLinks(markdown, rewriteUrl);
}
