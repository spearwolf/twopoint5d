import type {APIRoute} from 'astro';
import {getCollection, render} from 'astro:content';
import capabilities from '../../../../packages/twopoint5d/dist/CAPABILITIES.md?raw';
import {GUIDES} from '../site/guides';
import {llmsTxt} from '../site/llmsTxt';

export const GET: APIRoute = async ({site}) => {
  if (!site) throw new Error('llms.txt: the `site` option of astro.config.mjs is missing');
  const entries = await getCollection('guides');
  const guides = await Promise.all(
    GUIDES.map(async ({id}) => {
      const entry = entries.find((candidate) => candidate.id === id);
      if (!entry) throw new Error(`llms.txt: the guide ${id} is listed in guides.json but was not loaded`);
      const {headings} = await render(entry);
      return {id, title: headings.find(({depth}) => depth === 1)?.text ?? id};
    }),
  );
  return new Response(llmsTxt({capabilities, guides, site}), {
    headers: {'Content-Type': 'text/plain; charset=utf-8'},
  });
};
