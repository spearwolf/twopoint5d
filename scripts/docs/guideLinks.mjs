// The links of the guides as the site needs them: the site renders each guide at
// /docs/<guide>/ and rewrites a link to another guide, or to a file under `../src/`, to a URL of
// its own. A link has to land on a heading that exists, a file that exists, or a URL. Pure — the
// caller reads the guides and answers whether a file exists.
import path from 'node:path';
import {markdownAnchors, markdownLinkTargets, markdownReferenceDefinitions} from '../catalog/markdown.mjs';

/** where the guides lie, relative to the repo root */
const DOCS_DIR = 'packages/twopoint5d/docs';

/**
 * @param {{guides: Map<string, string>, exists: (repoRelativePath: string) => boolean}} input
 *   `guides` maps the file name of each guide to its Markdown
 * @returns {string[]} one line per link that does not resolve, as `<file>: <target> <what is wrong>`
 */
export function checkGuideLinks({guides, exists}) {
  const anchors = new Map([...guides].map(([file, markdown]) => [file, markdownAnchors(markdown)]));
  /** @type {string[]} */
  const offences = [];

  for (const [file, markdown] of guides) {
    // The site maps inline links only, so a reference-style link would reach it unmapped.
    for (const label of markdownReferenceDefinitions(markdown))
      offences.push(`${file}: reference-style link [${label}], write it inline`);
    for (const target of markdownLinkTargets(markdown)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const hash = target.indexOf('#');
      const linked = hash < 0 ? target : target.slice(0, hash);
      const anchor = hash < 0 ? '' : target.slice(hash + 1);

      if (linked === '') {
        if (!anchors.get(file)?.has(anchor)) offences.push(`${file}: ${target} has no such heading`);
        continue;
      }
      const guideAnchors = anchors.get(linked);
      if (guideAnchors) {
        if (anchor !== '' && !guideAnchors.has(anchor)) offences.push(`${file}: ${target} has no such heading`);
        continue;
      }
      if (!linked.startsWith('../src/') && !linked.startsWith('images/')) {
        offences.push(`${file}: ${target} is no guide; the site renders the guides only`);
        continue;
      }
      if (!exists(path.posix.join(DOCS_DIR, linked))) offences.push(`${file}: ${target} does not exist`);
    }
  }
  return offences;
}
