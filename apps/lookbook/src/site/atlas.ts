// The atlas renders the feature catalog: a page per entry at /atlas/<topic>/<id>/ and an index
// that reads the entries by topic, by the art a decider has ("I have …") and by what they build
// ("I build …"). These helpers hold its URLs and its groupings, apart from the pages.
import {Marked} from 'marked';
import {makeUrl} from '~demos/utils/makeUrl';

/** A topic of `catalog/topics.yaml`. */
export interface Topic {
  id: string;
  title: string;
}

/** An `assets` or `builds` kind of `catalog/kinds.yaml`. */
export interface Kind {
  id: string;
  title: string;
  description: string;
}

/** The page of an entry; `entryId` is its path below `catalog/` without `.md`: `<topic>/<id>`. */
export const featureUrl = (entryId: string): string => makeUrl(`atlas/${entryId}/`);

/** A `guide` ref of an entry, `<file>.md#<anchor>`, as its section under /docs/. */
export const guideRefUrl = (ref: string): string => makeUrl(`docs/${ref.replace(/\.md(?=#|$)/, '/')}`);

/** A demo page without its navbar, for a variant shown live on an atlas page. */
export const liveDemoUrl = (demoHref: string): string => `${demoHref}?ui=0`;

const escapeHtml = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// the one-line texts of the frontmatter and the leads on the index are Markdown, but no place for
// markup of their own; a link of theirs is written as its text, since its target is a file of the
// catalog the site serves elsewhere, and the title beside a lead already links the entry
const inline = new Marked({
  renderer: {
    html: ({text}) => escapeHtml(text),
    link(token) {
      return this.parser.parseInline(token.tokens);
    },
  },
});

/** A `why`, a variant's `description` or a lead as HTML: code spans and emphasis, no paragraph, no link, no raw markup. */
export const inlineMarkdown = (text: string): string => inline.parseInline(text, {async: false});

/** Whether a feature is in `main` but on no published version yet. */
export const isUnreleased = (since: string): boolean => since === 'unreleased';

/** Whether a feature came with the latest release or after it. */
export const isNew = (since: string, latestRelease: string): boolean => isUnreleased(since) || since === latestRelease;

const byTitle = <E extends {data: {title: string}}>(a: E, b: E): number => a.data.title.localeCompare(b.data.title);

/** The entries under each topic, in the order of the topics; a topic without entries is left out. */
export function groupByTopic<E extends {data: {title: string; topic: string}}>(
  entries: readonly E[],
  topics: readonly Topic[],
): {topic: Topic; entries: E[]}[] {
  return topics
    .map((topic) => ({topic, entries: entries.filter(({data}) => data.topic === topic.id).sort(byTitle)}))
    .filter(({entries: inTopic}) => inTopic.length > 0);
}

/** The entries under each kind of `field`, in the order of the kinds; a kind without entries is left out. */
export function groupByKind<E extends {data: {title: string; assets?: string[]; builds?: string[]}}>(
  entries: readonly E[],
  kinds: readonly Kind[],
  field: 'assets' | 'builds',
): {kind: Kind; entries: E[]}[] {
  return kinds
    .map((kind) => ({kind, entries: entries.filter(({data}) => data[field]?.includes(kind.id)).sort(byTitle)}))
    .filter(({entries: ofKind}) => ofKind.length > 0);
}
