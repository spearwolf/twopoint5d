// The /llms.txt of the site, in the layout of llmstxt.org: a title, a summary, a few lines of
// detail and sections of links. The capability map of the library is its last section.

import {markdownLines} from '../../../../scripts/shared/markdownFences.mjs';
import {INSTALL} from './agentCommands.js';

export interface LlmsTxtInput {
  /** The one-line summary of the library: the `description` of its package.json. */
  summary: string;
  /** The capability map of the library, which its package ships as `CAPABILITIES.md`. */
  capabilities: string;
  /** The guides in reading order, each with the H1 of its page. */
  guides: {id: string; title: string}[];
  /** The origin of the site, which every link is written against. */
  site: URL;
}

/**
 * The capability map below an `## Capabilities` heading: its H1 dropped, every other heading one level deeper.
 * Code in a fence stays as it is, read as every Markdown check of the repo reads it (`scripts/shared/markdownFences.mjs`).
 */
const embedCapabilities = (capabilities: string): string => {
  const lines: string[] = [];
  for (const {text, kind} of markdownLines(capabilities.split('\n'))) {
    if (kind === 'text' && /^#{1,5} /.test(text)) {
      if (text.startsWith('# ')) continue;
      lines.push(`#${text}`);
    } else {
      lines.push(text);
    }
  }
  return lines.join('\n').replace(/^\n+/, '').trimEnd();
};

/** @returns the text served at /llms.txt */
export function llmsTxt({summary, capabilities, guides, site}: LlmsTxtInput): string {
  const url = (path: string) => new URL(path, site).href;
  return [
    '# twopoint5d',
    '',
    `> ${summary}`,
    '',
    `Install it with \`${INSTALL}\`. twopoint5d is a feature set for an existing three.js project, not a three.js wrapper: lots of 2D sprites and billboards in a 3D scene, and the blocks of an open world to set them in, from hills, wind and water to tracks and grass.`,
    '',
    'Every guide and every page of the atlas is served as Markdown as well: put `.md` in place of the last slash of its URL.',
    '',
    '## Docs',
    '',
    ...guides.map(({id, title}) => `- [${title}](${url(`docs/${id}/`)})`),
    '',
    '## Atlas',
    '',
    `- [The atlas](${url('atlas/')}) — one page per feature: what it is for and when to reach for it`,
    '',
    '## Capabilities',
    '',
    embedCapabilities(capabilities),
    '',
  ].join('\n');
}
