// The rules of the feature catalog: every offence of the entries against the vocabulary, the
// library's exports, the demos, the guides and the changelog. Pure — the caller reads the
// sources and hands them in as `input`.
import path from 'node:path';
import semver from 'semver';
import {markdownLinkTargets} from './markdown.mjs';

/** The guides of `packages/twopoint5d/docs/` an entry may point into. */
export const GUIDE_FILES = [
  'sprites.md',
  'text.md',
  'map2d.md',
  'display.md',
  'textures.md',
  'stages.md',
  'stage-art.md',
  'resource-lifecycle.md',
];

export const BODY_SECTIONS = ['Good for', 'Not for', 'Saves you from'];

const STRING_FIELDS = ['id', 'title', 'topic', 'since'];
const LIST_FIELDS = ['exports', 'assets', 'builds', 'demos', 'guide'];
const KNOWN_FIELDS = new Set([...STRING_FIELDS, ...LIST_FIELDS, 'combinesWith', 'variants', 'sinceIgnore']);

/** @param {unknown} value @returns {value is any} */
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** @param {unknown} value @returns {value is string} */
const isString = (value) => typeof value === 'string';
/** @param {unknown} value @returns {value is string[]} */
const isStringList = (value) => Array.isArray(value) && value.every(isString);

/**
 * @param {unknown} data
 * @param {string} file
 * @returns {string[]}
 */
function shapeOffences(data, file) {
  if (!isRecord(data)) return [`${file}: frontmatter must be a mapping`];
  /** @type {string[]} */
  const offences = [];
  for (const field of STRING_FIELDS) if (!isString(data[field])) offences.push(`${file}: ${field} must be a string`);
  if (!isStringList(data['exports'])) offences.push(`${file}: exports must be a list of strings`);
  else if (data['exports'].length === 0) offences.push(`${file}: exports must name at least one export`);
  for (const field of LIST_FIELDS) {
    if (field === 'exports') continue;
    if (data[field] !== undefined && !isStringList(data[field])) offences.push(`${file}: ${field} must be a list of strings`);
  }
  if (data['sinceIgnore'] !== undefined && !isStringList(data['sinceIgnore'])) {
    offences.push(`${file}: sinceIgnore must be a list of strings`);
  }
  const {combinesWith, variants} = data;
  if (
    combinesWith !== undefined &&
    !(Array.isArray(combinesWith) && combinesWith.every((item) => isRecord(item) && isString(item.id) && isString(item.why)))
  ) {
    offences.push(`${file}: combinesWith must be a list of {id, why}`);
  }
  if (
    variants !== undefined &&
    !(
      Array.isArray(variants) &&
      variants.every(
        (item) =>
          isRecord(item) && isString(item.name) && isString(item.description) && (item.demo === undefined || isString(item.demo)),
      )
    )
  ) {
    offences.push(`${file}: variants must be a list of {name, description, demo?}`);
  }
  for (const key of Object.keys(data)) if (!KNOWN_FIELDS.has(key)) offences.push(`${file}: unknown field ${key}`);
  return offences;
}

/**
 * @typedef {{
 *   id: string, title: string, topic: string, since: string,
 *   exports?: string[], sinceIgnore?: string[], assets?: string[], builds?: string[], demos?: string[], guide?: string[],
 *   combinesWith?: {id: string, why: string}[],
 *   variants?: {name: string, description: string, demo?: string}[],
 * }} EntryData
 */

/**
 * @param {{
 *   entries: import('./readCatalog.mjs').CatalogEntry[],
 *   topics: {id: string}[],
 *   kinds: {assets: {id: string}[], builds: {id: string}[]},
 *   plumbing: {name: string, reason: string}[],
 *   exported: {name: string, module: string}[],
 *   demos: Set<string>,
 *   guides: Map<string, Set<string>>,
 *   releases: {versions: string[], firstMention: Map<string, string>},
 * }} input
 * @returns {string[]} every offence, sorted; empty when the catalog holds
 */
export function checkCatalog(input) {
  const {entries, topics, kinds, plumbing, exported, demos, guides, releases} = input;
  /** @type {string[]} */
  const offences = [];
  const publishedNames = new Set(exported.map((item) => item.name));
  const topicIds = new Set(topics.map((topic) => topic.id));
  const entryIds = new Set();

  /** @type {{file: string, dir: string, data: EntryData, lead: string, sections: string[], body: string}[]} */
  const valid = [];
  for (const entry of entries) {
    const shape = shapeOffences(entry.data, entry.file);
    if (shape.length > 0) offences.push(...shape);
    else valid.push(/** @type {any} */ (entry));
  }
  /** @type {Map<string, string>} first claimer per export / per id */
  const claimedBy = new Map();
  /** @type {Map<string, string>} */
  const idOwner = new Map();
  /** @type {Set<string>} */
  const usedKinds = new Set();

  // Every entry counts with the fields that are well-formed in themselves, also one whose
  // other fields break the shape: its own rules are skipped, what it claims is not.
  for (const {file, data} of entries) {
    if (!isRecord(data)) continue;
    if (isString(data['id'])) {
      entryIds.add(data['id']);
      if (!idOwner.has(data['id'])) idOwner.set(data['id'], file);
    }
    if (isStringList(data['exports'])) for (const name of data['exports']) if (!claimedBy.has(name)) claimedBy.set(name, file);
    for (const key of ['assets', 'builds']) {
      if (isStringList(data[key])) for (const kind of data[key]) usedKinds.add(`${key} ${kind}`);
    }
  }

  // Every file a body link may reach: the entries and the README of the catalog.
  const catalogFiles = new Set(['README.md', ...entries.map((entry) => entry.file)]);

  for (const {file, dir, data, lead, sections, body} of valid) {
    const fileName = file.slice(file.lastIndexOf('/') + 1);
    if (data.id !== fileName.replace(/\.md$/, '')) offences.push(`${file}: id ${data.id} is not the file name`);
    if (data.topic !== dir) offences.push(`${file}: topic ${data.topic} is not its directory`);
    if (!topicIds.has(data.topic)) offences.push(`${file}: unknown topic ${data.topic}`);

    const otherId = idOwner.get(data.id);
    if (otherId !== undefined && otherId !== file) offences.push(`${file}: id ${data.id} is also used by ${otherId}`);

    for (const name of data.exports ?? []) {
      if (!publishedNames.has(name)) offences.push(`${file}: export ${name} is not published by index.ts`);
      const other = claimedBy.get(name);
      if (other !== undefined && other !== file) offences.push(`${file}: export ${name} is also claimed by ${other}`);
    }

    const demoRefs = [
      ...(data.demos ?? []),
      ...(data.variants ?? []).flatMap((variant) => (variant.demo === undefined ? [] : [variant.demo])),
    ];
    for (const name of data.sinceIgnore ?? []) {
      if (!(data.exports ?? []).includes(name)) offences.push(`${file}: sinceIgnore ${name} is not one of its exports`);
    }

    for (const demo of demoRefs) if (!demos.has(demo)) offences.push(`${file}: unknown demo ${demo}`);

    for (const ref of data.guide ?? []) {
      const hash = ref.indexOf('#');
      const guideFile = hash < 0 ? ref : ref.slice(0, hash);
      const anchor = hash < 0 ? '' : ref.slice(hash + 1);
      const anchors = hash < 0 || !GUIDE_FILES.includes(guideFile) ? undefined : guides.get(guideFile);
      if (!anchors) offences.push(`${file}: guide ${ref} is not one of the guides`);
      else if (!anchors.has(anchor)) offences.push(`${file}: guide ${ref} has no such heading`);
    }

    for (const {id, why} of data.combinesWith ?? []) {
      if (id === data.id) offences.push(`${file}: combinesWith names itself`);
      else if (!entryIds.has(id)) offences.push(`${file}: combinesWith ${id} is no entry`);
      if (why.trim() === '') offences.push(`${file}: combinesWith ${id} has no why`);
    }

    for (const key of /** @type {const} */ (['assets', 'builds'])) {
      const known = new Set(kinds[key].map((kind) => kind.id));
      for (const kind of data[key] ?? []) {
        if (!known.has(kind)) offences.push(`${file}: unknown ${key} kind ${kind}`);
      }
    }

    if (data.since !== 'unreleased' && !releases.versions.includes(data.since)) {
      offences.push(`${file}: since ${data.since} is no released version`);
    } else {
      const ignored = new Set(data.sinceIgnore ?? []);
      for (const name of data.exports ?? []) {
        if (ignored.has(name)) continue;
        const mention = releases.firstMention.get(name);
        if (mention === undefined) continue;
        if (data.since === 'unreleased') {
          if (mention !== 'unreleased') offences.push(`${file}: since unreleased, but the changelog names ${name} in ${mention}`);
        } else if (mention !== 'unreleased' && semver.gt(data.since, mention)) {
          offences.push(`${file}: since ${data.since} is later than ${mention}, where the changelog names ${name}`);
        }
      }
    }

    for (const target of markdownLinkTargets(body)) {
      if (/^(?:[a-z][a-z0-9+.-]*:|[#/])/i.test(target)) continue;
      const withoutAnchor = target.split('#')[0] ?? '';
      if (!withoutAnchor.endsWith('.md')) continue;
      const resolved = path.posix.normalize(path.posix.join(dir, withoutAnchor));
      if (resolved.startsWith('../')) continue; // leaves the catalog: the guides, not this rule's business
      if (!catalogFiles.has(resolved)) offences.push(`${file}: link ${target} is no catalog file`);
    }

    if (lead === '') offences.push(`${file}: no lead paragraph`);
    if (sections.length !== BODY_SECTIONS.length || sections.some((section, index) => section !== BODY_SECTIONS[index])) {
      offences.push(`${file}: sections must be ${BODY_SECTIONS.join(', ')}`);
    }
  }

  const plumbingNames = new Set();
  for (const {name, reason} of plumbing) {
    plumbingNames.add(name);
    if (!publishedNames.has(name)) offences.push(`plumbing.yaml: ${name} is not published by index.ts`);
    const claimer = claimedBy.get(name);
    if (claimer !== undefined) offences.push(`plumbing.yaml: ${name} is also claimed by ${claimer}`);
    if (typeof reason !== 'string' || reason.trim() === '') offences.push(`plumbing.yaml: ${name} has no reason`);
  }

  for (const {name, module} of exported) {
    if (!claimedBy.has(name) && !plumbingNames.has(name)) {
      offences.push(`index.ts: export ${name} (${module}) belongs to no catalog entry`);
    }
  }

  for (const key of /** @type {const} */ (['assets', 'builds'])) {
    for (const kind of kinds[key]) {
      if (!usedKinds.has(`${key} ${kind.id}`)) offences.push(`kinds.yaml: ${key} kind ${kind.id} is used by no entry`);
    }
  }

  return [...new Set(offences)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
