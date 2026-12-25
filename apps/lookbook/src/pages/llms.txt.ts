import type {APIRoute} from 'astro';
import {getCollection, render} from 'astro:content';
import manifest from '../../../../packages/twopoint5d/package.json';
import {capabilityMap} from '../../../../scripts/agentPackage/capabilityMap.mjs';
import {assetKinds, buildKinds, topics} from '../site/catalogVocabulary';
import {GUIDES} from '../site/guides';
import {llmsTxt} from '../site/llmsTxt';

export const GET: APIRoute = async ({site}) => {
  if (!site) throw new Error('llms.txt: the `site` option of astro.config.mjs is missing');
  const summary = manifest.description;
  if (!summary) throw new Error('llms.txt: package.json of the library has no description');
  const entries = await getCollection('guides');
  const guides = await Promise.all(
    GUIDES.map(async ({id}) => {
      const entry = entries.find((candidate) => candidate.id === id);
      if (!entry) throw new Error(`llms.txt: the guide ${id} is listed in guides.json but was not loaded`);
      const {headings} = await render(entry);
      return {id, title: headings.find(({depth}) => depth === 1)?.text ?? id};
    }),
  );
  // the map the package ships as CAPABILITIES.md, made here from the same catalog instead of read from
  // dist/, where it would be as old as the last build of the library
  const capabilities = capabilityMap({
    entries: (await getCollection('catalog')).map(({id, data}) => ({file: `${id}.md`, dir: data.topic, data})),
    topics,
    kinds: {assets: assetKinds, builds: buildKinds},
    version: manifest.version,
  });
  return new Response(llmsTxt({summary, capabilities, guides, site}), {
    headers: {'Content-Type': 'text/plain; charset=utf-8'},
  });
};
