// The Markdown twin of a guide, /docs/<guide>.md (site/markdownTwin.ts).
import type {APIRoute} from 'astro';
import {getCollection} from 'astro:content';
import {GUIDES} from '../../site/guides';
import {twinMarkdown} from '../../site/markdownTwin';

export async function getStaticPaths() {
  const entries = await getCollection('guides');
  return GUIDES.map(({id, file}) => {
    const body = entries.find((entry) => entry.id === id)?.body;
    if (!body) throw new Error(`docs: the guide ${id} is listed in guides.json but was not loaded`);
    return {params: {guide: id}, props: {body, file}};
  });
}

export const GET: APIRoute<{body: string; file: string}> = ({props, site}) =>
  new Response(twinMarkdown(props.body, `docs/${props.file}`, site!), {
    headers: {'Content-Type': 'text/markdown; charset=utf-8'},
  });
