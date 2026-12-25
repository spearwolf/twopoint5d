// CAPABILITIES.md of the agent package: the feature catalog as one line per feature by topic, then
// the way into it by what the reader has (an asset kind) and what they build (a build kind). The
// topics stand first, because a tool that fetches the map may hand on no more than its beginning —
// Claude Code's WebFetch about 40 000 characters — and every feature has to stand in that part.
import {SITE_ORIGIN} from './siteOrigin.mjs';

/**
 * @typedef {{id: string, title: string, description: string}} Kind
 * @typedef {Pick<import('../catalog/readCatalog.mjs').CatalogEntry, 'file' | 'dir' | 'data'>} MapEntry what the map reads of an entry
 * @typedef {{title: string, topic: string, id: string, file: string, since: string, exports: string[], assets: string[], builds: string[]}} Feature
 */

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function strings(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

/**
 * @param {MapEntry} entry
 * @returns {Feature}
 */
function toFeature(entry) {
  const data =
    /** @type {{title?: unknown, topic?: unknown, id?: unknown, since?: unknown, exports?: unknown, assets?: unknown, builds?: unknown}} */ (
      entry.data ?? {}
    );
  return {
    title: String(data.title ?? ''),
    topic: String(data.topic ?? entry.dir),
    id: String(data.id ?? ''),
    file: entry.file,
    since: String(data.since ?? ''),
    exports: strings(data.exports),
    assets: strings(data.assets),
    builds: strings(data.builds),
  };
}

/** @param {string} title */
const escaped = (title) => title.replace(/[[\]]/g, '\\$&');

/**
 * @param {Feature} feature
 * @returns {string} the feature with its exports, as it stands by topic
 */
function line(feature) {
  const title = escaped(feature.title);
  const exports = feature.exports.map((name) => `\`${name}\``).join(', ');
  const parts = [
    `[${title}](${SITE_ORIGIN}/atlas/${feature.topic}/${feature.id}/)`,
    `\`catalog/${feature.file}\``,
    exports,
  ].filter(Boolean);
  if (feature.since === 'unreleased') parts.push('*unreleased*');
  return `- ${parts.join(' · ')}`;
}

/**
 * @param {Feature} feature
 * @returns {string} the feature as it stands under a kind: its title and its file, the rest is by topic
 */
function pointer(feature) {
  return `- ${escaped(feature.title)} · \`catalog/${feature.file}\`${feature.since === 'unreleased' ? ' · *unreleased*' : ''}`;
}

/**
 * @param {Feature[]} features
 * @param {(feature: Feature) => string} write
 * @returns {string[]} the lines, sorted by title
 */
function lines(features, write) {
  return [...features].sort((a, b) => a.title.localeCompare(b.title, 'en')).map(write);
}

/**
 * @param {{entries: readonly MapEntry[], topics: readonly {id: string, title: string}[],
 *   kinds: {assets: readonly Kind[], builds: readonly Kind[]}, version: string}} input
 * @returns {string} CAPABILITIES.md
 */
export function capabilityMap({entries, topics, kinds, version}) {
  const features = entries.map(toFeature);
  /** @type {string[]} */
  const out = [
    '# Capabilities of @spearwolf/twopoint5d',
    '',
    `Version ${version}. One line per feature: its page in the atlas, its entry in this package, its exports —`,
    'first by topic, then by the art you have and by what you build, there with title and entry alone.',
    'A feature marked *unreleased* is in `main` but in no published version yet.',
  ];

  /**
   * @param {string} heading
   * @param {readonly {title: string, description?: string}[]} groups
   * @param {Feature[][]} members the features of each group, in the order of the groups
   * @param {(feature: Feature) => string} write
   */
  const section = (heading, groups, members, write) => {
    out.push('', `## ${heading}`);
    groups.forEach((group, index) => {
      const groupLines = lines(members[index] ?? [], write);
      if (groupLines.length === 0) return;
      out.push('', `### ${group.title}`, '');
      if (group.description) out.push(group.description, '');
      out.push(...groupLines);
    });
  };

  section(
    'By topic',
    topics,
    topics.map((topic) => features.filter((feature) => feature.topic === topic.id)),
    line,
  );
  section(
    'I have …',
    kinds.assets,
    kinds.assets.map((kind) => features.filter((feature) => feature.assets.includes(kind.id))),
    pointer,
  );
  section(
    'I build …',
    kinds.builds,
    kinds.builds.map((kind) => features.filter((feature) => feature.builds.includes(kind.id))),
    pointer,
  );

  return `${out.join('\n')}\n`;
}
