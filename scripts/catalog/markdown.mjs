// What the catalog checks need to know about Markdown they do not own: the anchors a guide
// offers (the slugs GitHub and Astro's github-slugger give its headings) and the identifiers
// the changelog names per release.

/**
 * GitHub's heading slug: lower-case, every character that is no letter, digit, mark, space,
 * `-` or `_` dropped, each space a hyphen.
 * @param {string} heading
 * @returns {string}
 */
export function githubSlug(heading) {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
    .replace(/ /g, '-');
}

/**
 * Calls `visit` with every line outside a fenced code block (backtick or tilde fences, opened
 * with at most three spaces of indentation and closed by the same character).
 * @param {string} markdown
 * @param {(line: string) => void} visit
 */
export function forEachLineOutsideFences(markdown, visit) {
  /** @type {string | undefined} */
  let fence;
  for (const line of markdown.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && /^ {0,3}[`~]+\s*$/.test(line)) fence = undefined;
    } else if (marker) {
      fence = marker;
    } else {
      visit(line);
    }
  }
}

/**
 * The slugs of every ATX heading outside fenced code blocks; a repeated slug gets `-1`,
 * `-2`, … in document order, as github-slugger does.
 * @param {string} markdown
 * @returns {Set<string>}
 */
export function markdownAnchors(markdown) {
  /** @type {Set<string>} */
  const anchors = new Set();
  /** @type {Map<string, number>} */
  const seen = new Map();
  forEachLineOutsideFences(markdown, (line) => {
    const match = /^ {0,3}#{1,6}(?:[ \t]+(.*))?$/.exec(line);
    if (!match) return;
    const text = (match[1] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim();
    const base = githubSlug(text);
    let slug = base;
    let count = seen.get(base) ?? 0;
    while (anchors.has(slug)) slug = `${base}-${++count}`;
    seen.set(base, count);
    anchors.add(slug);
  });
  return anchors;
}

/**
 * The released versions of a changelog (newest first, as written) and, per identifier in a
 * backtick code span, the oldest section that names it: a version, or `unreleased`.
 * @param {string} markdown
 * @returns {{versions: string[], firstMention: Map<string, string>}}
 */
export function changelogReleases(markdown) {
  /** @type {string[]} */
  const versions = [];
  /** @type {Map<string, string>} */
  const firstMention = new Map();
  /** @type {string | undefined} */
  let section;
  forEachLineOutsideFences(markdown, (line) => {
    if (/^## /.test(line)) {
      const version = /^## \[(\d+\.\d+\.\d+[^\]]*)\]/.exec(line)?.[1];
      if (version) versions.push(version);
      section = version ?? (/^## \[Unreleased\]/i.test(line) ? 'unreleased' : undefined);
      return;
    }
    if (!section) return;
    for (const span of line.matchAll(/`([^`]+)`/g)) {
      for (const [identifier] of /** @type {string} */ (span[1]).matchAll(/[A-Za-z_$][\w$]*/g))
        firstMention.set(identifier, section);
    }
  });
  return {versions, firstMention};
}

/**
 * The targets of the inline links `[text](target)` outside fenced code blocks and inline
 * code spans, as written (an optional title after the target is dropped). The text of a link
 * and a code span may wrap over lines; a code span ends at a blank line, as its paragraph does.
 * @param {string} markdown
 * @returns {string[]}
 */
export function markdownLinkTargets(markdown) {
  /** @type {string[]} */
  const lines = [];
  forEachLineOutsideFences(markdown, (line) => lines.push(line));
  const text = lines.join('\n').replace(/`(?:[^`\n]|\n(?![ \t]*\n))*`/g, '');
  return [...text.matchAll(/\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g)].map((match) => match[1] ?? '');
}

/**
 * The label of every link reference or footnote definition (`[label]: target`, `[^1]: note`)
 * on a line outside fenced code blocks, indented at most three columns.
 * @param {string} markdown
 * @returns {string[]}
 */
export function markdownReferenceDefinitions(markdown) {
  /** @type {string[]} */
  const labels = [];
  forEachLineOutsideFences(markdown, (line) => {
    const label = /^ {0,3}\[((?:[^\]\\]|\\.)+)\]:/.exec(line)?.[1];
    if (label !== undefined) labels.push(label);
  });
  return labels;
}
