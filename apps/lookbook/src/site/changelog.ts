// The changelog of the library for its page, /changelog/. Astro renders `CHANGELOG.md` as one text; the
// page wants it release by release, and a release part by part (Added, Changed, …, Migration Guide). So
// this cuts the rendered HTML at the headings Keep a Changelog prescribes: a `## ` in a code block is no
// heading by then, and nothing here has to know Markdown.

export interface ChangelogPart {
  /** `v0.28.0-added` */
  id: string;
  /** `added`, `migration-guide` */
  kind: string;
  title: string;
  /** the entries of the part, for a migration guide its steps */
  count: number;
  html: string;
}

export interface Release {
  /** `v0.28.0`, `unreleased` */
  id: string;
  version: string;
  date: string | undefined;
  /** what stands before the first part: the lead, or all of a release without parts */
  intro: string;
  parts: ChangelogPart[];
  changes: number;
}

const RELEASE = /^<h2[^>]*>\[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?<\/h2>/;
const PART = /^<h3[^>]*>(.*?)<\/h3>/;

/** What stands before the first `tag`, and a chunk from every one of them to the next. */
function cutAt(html: string, tag: 'h2' | 'h3'): [before: string, chunks: string[]] {
  const chunks = html.split(new RegExp(`(?=<${tag}\\b)`));
  const before = chunks[0]?.startsWith(`<${tag}`) ? '' : (chunks.shift() ?? '');
  return [before.trim(), chunks];
}

/** The items of the lists in `html`, those of a list inside a list left out. */
function countItems(html: string): number {
  let depth = 0;
  let items = 0;
  for (const [tag] of html.matchAll(/<\/?[uo]l\b|<li\b/g)) {
    if (tag === '<li') items += depth === 1 ? 1 : 0;
    else depth += tag.startsWith('</') ? -1 : 1;
  }
  return items;
}

// The slugs of the renderer number a heading by how many of its name come before it, `added-7`, so the
// next release would move them all. The version keeps them in place.
function readPart(chunk: string, releaseId: string): ChangelogPart {
  const [heading = '', title = ''] = chunk.match(PART) ?? [];
  const kind = title.toLowerCase().replace(/\s+/g, '-');
  const html = chunk.slice(heading.length).trim();
  const count = kind === 'migration-guide' ? (html.match(/<h4\b/g)?.length ?? 0) : countItems(html);
  return {id: `${releaseId}-${kind}`, kind, title, count, html};
}

function readRelease(chunk: string): Release {
  const [heading, version, date] = chunk.match(RELEASE) ?? [];
  if (!heading || !version) {
    const text = chunk.match(/^<h2[^>]*>(.*?)<\/h2>/)?.[1];
    throw new Error(`changelog: "${text}" is no release, expected "[<version>] - <yyyy-mm-dd>" or "[Unreleased]"`);
  }
  const id = date ? `v${version}` : version.toLowerCase();
  const [intro, parts] = cutAt(chunk.slice(heading.length), 'h3');
  const read = parts.map((part) => readPart(part, id));
  const changes = read.reduce((sum, {kind, count}) => (kind === 'migration-guide' ? sum : sum + count), countItems(intro));
  return {id, version, date, intro, parts: read, changes};
}

/**
 * @param html the rendered `CHANGELOG.md`
 * @returns what it says about itself, and its releases, the latest first; one with nothing in it is left out
 * @throws when a heading of the second level is no release, or none is there
 */
export function readChangelog(html: string): {preamble: string; releases: Release[]} {
  const [head, chunks] = cutAt(
    html.replace(/<p>\[!([A-Z]+)\]/g, (_, label: string) => `<p><strong class="alert">${label.toLowerCase()}</strong>`),
    'h2',
  );
  const releases = chunks.map(readRelease).filter(({intro, parts}) => intro || parts.length > 0);
  if (releases.length === 0) throw new Error('changelog: there is no release in it');
  return {preamble: head.replace(/<h1\b.*?<\/h1>/, '').trim(), releases};
}
