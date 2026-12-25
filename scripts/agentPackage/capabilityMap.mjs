// CAPABILITIES.md of the agent package: the feature catalog as one line per feature, grouped
// by what the reader has (an asset kind), what they build (a build kind) and by topic.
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

/**
 * @param {Feature} feature
 * @returns {string}
 */
function line(feature) {
  const title = feature.title.replace(/[[\]]/g, '\\$&');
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
 * @param {Feature[]} features
 * @returns {string[]} the lines, sorted by title
 */
function lines(features) {
  return [...features].sort((a, b) => a.title.localeCompare(b.title, 'en')).map(line);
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
    `Version ${version}. One line per feature: its page in the atlas, its entry in this package, its exports.`,
    'A feature marked *unreleased* is in `main` but in no published version yet.',
  ];

  /**
   * @param {string} heading
   * @param {readonly {title: string, description?: string}[]} groups
   * @param {Feature[][]} members the features of each group, in the order of the groups
   */
  const section = (heading, groups, members) => {
    out.push('', `## ${heading}`);
    groups.forEach((group, index) => {
      const groupLines = lines(members[index] ?? []);
      if (groupLines.length === 0) return;
      out.push('', `### ${group.title}`, '');
      if (group.description) out.push(group.description, '');
      out.push(...groupLines);
    });
  };

  section(
    'I have …',
    kinds.assets,
    kinds.assets.map((kind) => features.filter((feature) => feature.assets.includes(kind.id))),
  );
  section(
    'I build …',
    kinds.builds,
    kinds.builds.map((kind) => features.filter((feature) => feature.builds.includes(kind.id))),
  );
  section(
    'By topic',
    topics,
    topics.map((topic) => features.filter((feature) => feature.topic === topic.id)),
  );

  return `${out.join('\n')}\n`;
}
