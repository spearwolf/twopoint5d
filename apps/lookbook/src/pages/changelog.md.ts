// The Markdown twin of the changelog, /changelog.md (site/markdownTwin.ts).
import type {APIRoute} from 'astro';
import {getEntry} from 'astro:content';
import {twinMarkdown} from '../site/markdownTwin';

export const GET: APIRoute = async ({site}) => {
  const body = (await getEntry('changelog', 'changelog'))?.body;
  if (!body) throw new Error('changelog: CHANGELOG.md of the library was not loaded');
  return new Response(twinMarkdown(body, 'CHANGELOG.md', site!), {
    headers: {'Content-Type': 'text/markdown; charset=utf-8'},
  });
};
