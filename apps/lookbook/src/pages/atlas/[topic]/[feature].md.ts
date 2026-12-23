// The Markdown twin of an atlas page, /atlas/<topic>/<feature>.md (site/markdownTwin.ts).
import type {APIRoute} from 'astro';
import {type CollectionEntry, getCollection} from 'astro:content';
import {entryMarkdown} from '../../../site/markdownTwin';

export async function getStaticPaths() {
  const entries = await getCollection('catalog');
  return entries.map((entry) => {
    const [topic, feature] = entry.id.split('/');
    return {params: {topic, feature}, props: {entry}};
  });
}

export const GET: APIRoute<{entry: CollectionEntry<'catalog'>}> = async ({props: {entry}, site}) => {
  const all = await getCollection('catalog');
  const fileOf = (id: string): string => {
    const other = all.find(({data}) => data.id === id);
    if (!other) throw new Error(`atlas: ${entry.id} combines with ${id}, which the catalog does not have`);
    return other.id;
  };
  return new Response(entryMarkdown({id: entry.id, body: entry.body ?? '', data: entry.data}, fileOf, site!), {
    headers: {'Content-Type': 'text/markdown; charset=utf-8'},
  });
};
