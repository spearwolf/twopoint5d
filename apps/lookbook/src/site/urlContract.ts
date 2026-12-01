// The URL contract of the site. The published package — its capability map, its skill, its
// README — links pages of twopoint5d.dev, and an agent or an article keeps following such a link
// long after the release. So `apps/lookbook/published-urls.txt` records every site URL a package
// ever linked to, one per line, and no line is ever removed; every build of the site checks that
// each URL of that record, each URL the current package links to and each link of the site itself
// leads to a page the build wrote, its anchor included. A page that moves keeps its old URL as a
// stub (`src/site/movedPages.json`, rendered by `src/pages/[...moved].astro`): GitHub Pages serves
// no redirects.

/** A page that moved: its old path and where it went. */
export interface Moved {
  from: string;
  to: string;
}

const quote = (value: string): string => JSON.stringify(value);

/** `a/b/index.html` → `/a/b/`, `index.html` → `/`, `llms.txt` → `/llms.txt`. */
export function builtPages(files: readonly string[]): Set<string> {
  return new Set(
    files.map((file) => {
      const path = `/${file.split('\\').join('/')}`;
      return path.endsWith('/index.html') ? path.slice(0, -'index.html'.length) : path;
    }),
  );
}

// the characters of a URL that Markdown and prose do not also use around one: no brackets, no
// quotes, no `<`, `>`, no `…`
const URL_TAIL = String.raw`[\w\-.~:/?#@!$&*+,;=%]*`;
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Path and hash of a URL path on the site, its query dropped and a bare path given its trailing slash. */
const pathAndHash = (rest: string): string => {
  const hashAt = rest.indexOf('#');
  const hash = hashAt < 0 ? '' : rest.slice(hashAt);
  let path = hashAt < 0 ? rest : rest.slice(0, hashAt);
  const queryAt = path.indexOf('?');
  if (queryAt >= 0) path = path.slice(0, queryAt);
  if (!path.startsWith('/')) path = `/${path}`;
  const last = path.slice(path.lastIndexOf('/') + 1);
  if (last !== '' && !last.includes('.')) path = `${path}/`;
  return `${path}${hash}`;
};

/** Every URL of `text` on the site's origin (`www.` included), as path + hash; a bare path gets its trailing slash. Throws for an `http:` one. */
export function siteUrlsIn(text: string, origin: string): string[] {
  const host = new URL(origin).host.replace(/^www\./, '');
  const pattern = new RegExp(
    String.raw`\b(https?)://(?:www\.)?${escapeRegExp(host)}(?![\w-]|\.[\w-])(?::\d+)?(${URL_TAIL})`,
    'gi',
  );
  const found = new Set<string>();
  for (const match of text.matchAll(pattern)) {
    const [url = '', scheme = '', rawTail = ''] = match;
    const tail = rawTail.replace(/[.,;:!?*]+$/, '');
    if (scheme.toLowerCase() === 'http') {
      throw new Error(
        `siteUrlsIn: ${quote(url.slice(0, url.length - rawTail.length) + tail)} — the site is served over https only`,
      );
    }
    found.add(pathAndHash(tail));
  }
  return [...found];
}

const ENTITIES: Record<string, string> = {amp: '&', quot: '"', apos: "'", lt: '<', gt: '>'};

/** An attribute value with its character references resolved. */
const attributeValue = (raw: string): string =>
  raw.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (ref, dec?: string, hex?: string, name?: string) => {
    if (dec) return String.fromCodePoint(Number(dec));
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    return ENTITIES[name?.toLowerCase() ?? ''] ?? ref;
  });

/** The markup of a page without its comments, scripts and styles, whose text is no element. */
const markupOnly = (html: string): string =>
  html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>/gi, '');

const ATTRIBUTE_VALUE = String.raw`\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))`;

/** Root-relative `href`s of `<a>` elements and the `id`s of a built page. */
export function htmlLinks(html: string): string[] {
  const links: string[] = [];
  const anchor = new RegExp(String.raw`<a\b[^>]*?\shref${ATTRIBUTE_VALUE}`, 'gi');
  for (const [, double, single, bare] of markupOnly(html).matchAll(anchor)) {
    const href = attributeValue(double ?? single ?? bare ?? '');
    if (href.startsWith('/') && !href.startsWith('//')) links.push(href);
  }
  return links;
}

export function htmlIds(html: string): Set<string> {
  const ids = new Set<string>();
  const id = new RegExp(String.raw`<[a-z][^>]*?\sid${ATTRIBUTE_VALUE}`, 'gi');
  for (const [, double, single, bare] of markupOnly(html).matchAll(id)) ids.add(attributeValue(double ?? single ?? bare ?? ''));
  return ids;
}

/** Paths of `published-urls.txt`: one per line, `#` comments and blank lines skipped. */
export function parseRecord(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

export function checkUrlContract(input: {
  record: readonly string[];
  packageLinks: readonly string[];
  siteLinks: readonly string[];
  pages: ReadonlySet<string>;
  idsOf: (page: string) => ReadonlySet<string> | undefined;
}): string[] {
  const {record, packageLinks, siteLinks, pages, idsOf} = input;

  /** The offence of `url` against the built pages, `noPage` when its page is missing. */
  const offenceOf = (url: string, noPage: string): string | undefined => {
    const hashAt = url.indexOf('#');
    const anchor = hashAt < 0 ? '' : decode(url.slice(hashAt + 1));
    let path = decode(hashAt < 0 ? url : url.slice(0, hashAt));
    const queryAt = path.indexOf('?');
    if (queryAt >= 0) path = path.slice(0, queryAt);
    const page = pages.has(path) ? path : !path.endsWith('/') && pages.has(`${path}/`) ? `${path}/` : undefined;
    if (page === undefined) return noPage;
    if (anchor !== '' && !idsOf(page)?.has(anchor)) return `${quote(url)}: the page has no anchor ${quote(anchor)}`;
    return undefined;
  };

  const offences: string[] = [];
  const recorded = new Set(record);
  for (const url of new Set(packageLinks)) {
    if (!recorded.has(url)) {
      offences.push(
        `${quote(url)} is linked by the package but missing from apps/lookbook/published-urls.txt — append it; a line there is never removed`,
      );
    }
  }
  for (const url of recorded) {
    const offence = offenceOf(
      url,
      `${quote(url)} of published-urls.txt is no page of the site — keep the page, or add {from, to} to src/site/movedPages.json`,
    );
    if (offence) offences.push(offence);
  }
  for (const url of new Set(siteLinks)) {
    const offence = offenceOf(url, `${quote(url)} is linked by the site but is no page of the site`);
    if (offence) offences.push(offence);
  }
  return offences;
}

/** The routes of the stub pages of `src/pages/[...moved].astro`, one per moved page. */
export function movedStubs(moved: readonly Moved[]): {params: {moved: string}; props: {to: string}}[] {
  return moved.map(({from, to}) => {
    if (!/^\/[^?#]+\/$/.test(from)) {
      throw new Error(`movedStubs: from ${quote(from)} is no page path of the site — write it as /a/b/, with both slashes`);
    }
    if (!to.startsWith('/') || to.startsWith('//')) {
      throw new Error(`movedStubs: to ${quote(to)} is no root path of the site — write it as /a/b/`);
    }
    return {params: {moved: from.slice(1, -1)}, props: {to}};
  });
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&${{'&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": '#39'}[char]};`);

/** The stub page of a moved page: a refresh to `to`, `to` as its canonical URL and a visible link to it. */
export function stubHtml(to: string): string {
  const href = escapeHtml(to);
  return [
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<meta http-equiv="refresh" content="0; url=${href}">`,
    `<link rel="canonical" href="${href}">`,
    '<title>This page has moved</title>',
    '</head>',
    `<body><p>This page has moved to <a href="${href}">${href}</a>.</p></body>`,
    '</html>',
  ].join('\n');
}
