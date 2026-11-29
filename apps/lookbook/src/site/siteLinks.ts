// The links of the guides and of the feature catalog as the site serves them. Both are written
// for GitHub and for an editor: a guide links another as `text.md`, a file of the library as
// `../src/…`, an entry links another as `tint.md` or `../textures/texture-store.md`. The site
// renders the guides at /docs/<guide>/ and the entries at /atlas/<topic>/<id>/, so a Sätteri
// mdast plugin rewrites every such link while the Markdown is rendered; a link to any other file
// of the repository goes to that file on GitHub at `main`, the branch the site shows.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import guideFiles from '../../../../packages/twopoint5d/docs/guides.json' with {type: 'json'};

/** Absolute paths of the repository, of the guides and of the catalog. */
export interface SiteRoots {
  repoRoot: string;
  docsDir: string;
  catalogDir: string;
}

const GITHUB_MAIN = 'https://github.com/spearwolf/twopoint5d/blob/main/';
const GUIDES = new Set<string>(guideFiles);

const isInside = (dir: string, file: string): boolean => {
  const rel = path.posix.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.posix.isAbsolute(rel);
};

/**
 * The URL of a link of the Markdown file `fromFile`, as the site serves it. A link of a file that
 * is neither a guide nor an entry, an absolute URL, a root path and an anchor of the page come
 * back as they are.
 *
 * @throws when the link of a guide or an entry points outside the repository
 */
export function siteUrlFor(url: string, fromFile: string, roots: SiteRoots): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('#') || url.startsWith('/')) return url;
  if (!isInside(roots.docsDir, fromFile) && !isInside(roots.catalogDir, fromFile)) return url;

  const hashAt = url.indexOf('#');
  const linked = hashAt < 0 ? url : url.slice(0, hashAt);
  const hash = hashAt < 0 ? '' : url.slice(hashAt);
  const target = path.posix.resolve(path.posix.dirname(fromFile), linked);

  if (path.posix.dirname(target) === roots.docsDir && GUIDES.has(path.posix.basename(target))) {
    return `/docs/${path.posix.basename(target, '.md')}/${hash}`;
  }
  if (isInside(roots.catalogDir, target) && target.endsWith('.md')) {
    const parts = path.posix.relative(roots.catalogDir, target).split('/');
    if (parts.length === 2) return `/atlas/${parts[0]}/${path.posix.basename(target, '.md')}/${hash}`;
  }
  if (isInside(roots.repoRoot, target)) return `${GITHUB_MAIN}${path.posix.relative(roots.repoRoot, target)}${hash}`;
  throw new Error(`siteUrlFor: ${url} in ${fromFile} points outside the repository`);
}

interface LinkNode {
  type: string;
  url: string;
}

interface LinkContext {
  readonly fileURL: URL | undefined;
  setProperty(node: LinkNode, key: 'url', value: string): void;
}

/** The Sätteri mdast plugin that hands every link of a guide or an entry to `siteUrlFor()`. */
export function siteLinks(roots: SiteRoots) {
  return {
    name: 'site-links',
    link(node: LinkNode, ctx: LinkContext): void {
      if (!ctx.fileURL) return;
      const url = siteUrlFor(node.url, fileURLToPath(ctx.fileURL), roots);
      if (url !== node.url) ctx.setProperty(node, 'url', url);
    },
  };
}
