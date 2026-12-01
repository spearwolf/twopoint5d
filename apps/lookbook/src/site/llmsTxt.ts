// The /llms.txt of the site, in the layout of llmstxt.org: a title, a summary, a few lines of
// detail and sections of links. The capability map of the library is its last section.

export interface LlmsTxtInput {
  /** The one-line summary of the library: the `description` of its package.json. */
  summary: string;
  /** The text of `dist/CAPABILITIES.md` of the library. */
  capabilities: string;
  /** The guides in reading order, each with the H1 of its page. */
  guides: {id: string; title: string}[];
  /** The origin of the site, which every link is written against. */
  site: URL;
}

/** The capability map below an `## Capabilities` heading: its H1 dropped, every other heading one level deeper. */
const embedCapabilities = (capabilities: string): string => {
  let fence = false;
  const lines: string[] = [];
  for (const line of capabilities.split('\n')) {
    if (line.startsWith('```')) fence = !fence;
    if (!fence && /^#{1,5} /.test(line)) {
      if (line.startsWith('# ')) continue;
      lines.push(`#${line}`);
    } else {
      lines.push(line);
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
    'Install it with `npm install @spearwolf/twopoint5d three @spearwolf/eventize @spearwolf/signalize`. twopoint5d is a feature set for an existing three.js project, not a three.js wrapper: lots of 2D sprites and billboards in a 3D scene.',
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
