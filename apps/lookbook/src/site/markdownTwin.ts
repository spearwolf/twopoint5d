// The Markdown twins of the site: every guide and every entry of the atlas is served a second time as
// plain Markdown, at the URL of its page with `.md` in place of the last slash — for an agent that
// follows a link and wants the text, not the markup around it. Their links lead to each other's twins,
// absolute, since the text travels without its URL.
import {rewriteMarkdownLinks} from '../../../../scripts/shared/markdownLinks.mjs';
import {siteUrlFor} from './siteLinks.js';

// the layout of the repository, below a root that is none: the links are only resolved, never read
const ROOTS = {
  repoRoot: '/repo',
  docsDir: '/repo/packages/twopoint5d/docs',
  catalogDir: '/repo/packages/twopoint5d/catalog',
};

/** `/docs/sprites/#a-section` → `/docs/sprites.md#a-section`; the path of a page that has a twin. */
export const twinPath = (pagePath: string): string => pagePath.replace(/\/(?=#|$)/, '.md');

/** The text of a guide (`docs/sprites.md`) or an entry (`catalog/sprites/impostors.md`), its links made absolute. */
export function twinMarkdown(markdown: string, file: string, site: URL): string {
  return rewriteMarkdownLinks(markdown, (url) => {
    const target = siteUrlFor(url, `/repo/packages/twopoint5d/${file}`, ROOTS);
    if (!target.startsWith('/')) return target;
    const path = /^\/(docs|atlas)\/[^#]+\//.test(target) ? twinPath(target) : target;
    return new URL(path, site).href;
  });
}

/** What the twin of an entry takes from its frontmatter. */
export interface TwinEntry {
  id: string;
  body: string;
  data: {
    title: string;
    since: string;
    exports: string[];
    guide?: string[] | undefined;
    combinesWith?: {id: string; why: string}[] | undefined;
    variants?: {name: string; description: string}[] | undefined;
  };
}

/** @param fileOf the path of the entry another one names by its id, below `catalog/` without `.md` */
export function entryMarkdown({id, body, data}: TwinEntry, fileOf: (id: string) => string, site: URL): string {
  const section = (title: string, lines: string[]) => (lines.length > 0 ? [`## ${title}`, '', ...lines, ''] : []);
  const text = [
    `# ${data.title}`,
    '',
    `Since: ${data.since}. Exports: ${data.exports.map((name) => `\`${name}\``).join(', ')}.`,
    '',
    body.trim(),
    '',
    ...section(
      'Variants',
      (data.variants ?? []).map(({name, description}) => `- ${name}: ${description}`),
    ),
    ...section(
      'Combines with',
      (data.combinesWith ?? []).map(({id: other, why}) => `- [${other}](../${fileOf(other)}.md): ${why}`),
    ),
    ...section(
      'In the guides',
      (data.guide ?? []).map((ref) => `- [${ref}](../../docs/${ref})`),
    ),
  ].join('\n');
  return twinMarkdown(text, `catalog/${id}.md`, site);
}
