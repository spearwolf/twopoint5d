// The rules of the feature catalog: every offence of the entries against the vocabulary, the
// library's exports, the demos, the guides and the changelog. Pure — the caller reads the
// sources and hands them in as `input`.
import path from 'node:path';
import semver from 'semver';
import {GUIDE_FILES} from '../shared/guideFiles.mjs';
import {markdownLinkTargets, markdownReferenceDefinitions} from './markdown.mjs';

// the guides of `packages/twopoint5d/docs/` an entry may point into
export {GUIDE_FILES};

export const BODY_SECTIONS = ['Good for', 'Not for', 'Saves you from'];

const STRING_FIELDS = ['id', 'title', 'topic', 'since'];
const LIST_FIELDS = ['exports', 'assets', 'builds', 'demos', 'guide'];
const KNOWN_FIELDS = new Set([...STRING_FIELDS, ...LIST_FIELDS, 'combinesWith', 'variants', 'sinceIgnore', 'handRolled']);

// An id the atlas routes serve as it is written: Astro slugs the entry id, so `fooBar` would be served at `foobar`.
const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** @param {unknown} value @returns {value is string} */
const isString = (value) => typeof value === 'string';
/** @param {unknown} value @returns {value is string[]} */
const isStringList = (value) => Array.isArray(value) && value.every(isString);
/**
 * @template {string} F
 * @param {unknown} value
 * @param {readonly F[]} fields
 * @returns {value is Record<F, string>}
 */
const hasStringFields = (value, fields) => isRecord(value) && fields.every((field) => isString(value[field]));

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
    !(
      Array.isArray(combinesWith) && combinesWith.every((item) => isRecord(item) && isString(item['id']) && isString(item['why']))
    )
  ) {
    offences.push(`${file}: combinesWith must be a list of {id, why}`);
  }
  if (
    variants !== undefined &&
    !(
      Array.isArray(variants) &&
      variants.every(
        (item) =>
          isRecord(item) &&
          isString(item['name']) &&
          isString(item['description']) &&
          (item['demo'] === undefined || isString(item['demo'])),
      )
    )
  ) {
    offences.push(`${file}: variants must be a list of {name, description, demo?}`);
  }
  const {handRolled} = data;
  if (
    handRolled !== undefined &&
    !(
      Array.isArray(handRolled) &&
      handRolled.every((item) => isRecord(item) && ['pattern', 'says', 'hit', 'miss'].every((key) => isString(item[key])))
    )
  ) {
    offences.push(`${file}: handRolled must be a list of {pattern, says, hit, miss}`);
  }
  for (const key of Object.keys(data)) if (!KNOWN_FIELDS.has(key)) offences.push(`${file}: unknown field ${key}`);
  return offences;
}

/**
 * The items of a vocabulary file that are records with string fields of the given names. A
 * file or an item of another shape is an offence; an item with its first field a string still
 * counts by it in `named`, so one broken title reports no entry that uses its id.
 * @template {string} F
 * @param {unknown} list
 * @param {string} label the file, or the file and its key
 * @param {[F, ...F[]]} fields the first is the name the item is known by
 * @param {string[]} offences
 * @returns {{valid: Record<F, string>[], named: string[]}} `valid` holds records with every field a string
 */
function vocabularyItems(list, label, fields, offences) {
  const shape = `{${fields.join(', ')}}`;
  if (!Array.isArray(list)) {
    offences.push(`${label} must be a list of ${shape}`);
    return {valid: [], named: []};
  }
  /** @type {Record<F, string>[]} */
  const valid = [];
  /** @type {string[]} */
  const named = [];
  list.forEach((item, index) => {
    const name = isRecord(item) ? item[fields[0]] : undefined;
    if (isString(name)) named.push(name);
    if (hasStringFields(item, fields)) valid.push(item);
    else offences.push(`${label} item ${index + 1} must be ${shape}`);
  });
  return {valid, named};
}

/**
 * @typedef {{
 *   id: string, title: string, topic: string, since: string,
 *   exports?: string[], sinceIgnore?: string[], assets?: string[], builds?: string[], demos?: string[], guide?: string[],
 *   combinesWith?: {id: string, why: string}[],
 *   variants?: {name: string, description: string, demo?: string}[],
 *   handRolled?: {pattern: string, says: string, hit: string, miss: string}[],
 * }} EntryData
 */

/**
 * `since` held to the changelog: where it names at least one of the exports outside
 * `sinceIgnore`, `since` is the oldest section that does — `unreleased` when every mention is
 * under Unreleased. An entry whose exports the changelog never names is not checked.
 * @param {string} file
 * @param {EntryData} data
 * @param {Map<string, string>} firstMention
 * @returns {string[]}
 */
function sinceOffences(file, data, firstMention) {
  const ignored = new Set(data.sinceIgnore ?? []);
  /** @type {{name: string, mention: string}[]} */
  const mentions = [];
  for (const name of data.exports ?? []) {
    const mention = ignored.has(name) ? undefined : firstMention.get(name);
    if (mention !== undefined) mentions.push({name, mention});
  }
  const released = mentions.filter(({mention}) => mention !== 'unreleased');
  if (data.since === 'unreleased') {
    return released.map(({name, mention}) => `${file}: since unreleased, but the changelog names ${name} in ${mention}`);
  }
  if (mentions.length === 0) return [];
  if (released.length === 0) return [`${file}: since ${data.since}, but the changelog names its exports only under Unreleased`];

  const later = released
    .filter(({mention}) => semver.gt(data.since, mention))
    .map(({name, mention}) => `${file}: since ${data.since} is later than ${mention}, where the changelog names ${name}`);
  if (later.length > 0) return later;
  const oldest = released.reduce((a, b) => (semver.lt(b.mention, a.mention) ? b : a));
  return semver.lt(data.since, oldest.mention)
    ? [`${file}: since ${data.since} is earlier than ${oldest.mention}, where the changelog first names ${oldest.name}`]
    : [];
}

/**
 * @param {{
 *   entries: import('./readCatalog.mjs').CatalogEntry[],
 *   topics: unknown,
 *   kinds: unknown,
 *   plumbing: unknown,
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
  const topicIds = new Set(vocabularyItems(topics, 'topics.yaml:', ['id', 'title'], offences).named);
  for (const id of topicIds) if (!KEBAB_CASE.test(id)) offences.push(`topics.yaml: id ${id} is not kebab-case`);
  /** @type {{assets: string[], builds: string[]}} kind ids per key, as `kinds.yaml` lists them */
  const kindIds = {assets: [], builds: []};
  if (!isRecord(kinds)) offences.push('kinds.yaml: must be {assets, builds}');
  else {
    for (const key of /** @type {const} */ (['assets', 'builds'])) {
      kindIds[key] = vocabularyItems(kinds[key], `kinds.yaml: ${key}`, ['id', 'title', 'description'], offences).named;
      for (const id of kindIds[key]) if (!KEBAB_CASE.test(id)) offences.push(`kinds.yaml: ${key} kind ${id} is not kebab-case`);
    }
  }
  /** @type {Set<string>} */
  const entryIds = new Set();

  /** @type {{file: string, dir: string, data: EntryData, lead: string, sections: string[], body: string}[]} */
  const valid = [];
  for (const entry of entries) {
    const shape = shapeOffences(entry.data, entry.file);
    if (shape.length > 0) offences.push(...shape);
    // shapeOffences() found nothing, so the frontmatter has the shape of `EntryData`
    else valid.push({...entry, data: /** @type {EntryData} */ (entry.data)});
  }
  /** @type {Map<string, string>} first claimer per export / per id */
  const claimedBy = new Map();
  /** @type {Map<string, string>} */
  const idOwner = new Map();
  /** @type {Set<string>} */
  const usedKinds = new Set();
  /** @type {Map<string, Set<string>>} the ids each entry id names in its combinesWith */
  const combinedWith = new Map();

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
    if (isString(data['id']) && Array.isArray(data['combinesWith'])) {
      const named = combinedWith.get(data['id']) ?? /** @type {Set<string>} */ (new Set());
      for (const item of data['combinesWith']) if (isRecord(item) && isString(item['id'])) named.add(item['id']);
      combinedWith.set(data['id'], named);
    }
  }

  // Every file a body link may reach: the entries of the catalog, and nothing else.
  const catalogFiles = new Set(entries.map((entry) => entry.file));

  for (const {file, dir, data, lead, sections, body} of valid) {
    const fileName = file.slice(file.lastIndexOf('/') + 1);
    if (data.id !== fileName.replace(/\.md$/, '')) offences.push(`${file}: id ${data.id} is not the file name`);
    if (!KEBAB_CASE.test(data.id)) offences.push(`${file}: id ${data.id} is not kebab-case`);
    if (data.topic !== dir) offences.push(`${file}: topic ${data.topic} is not its directory`);
    if (!topicIds.has(data.topic)) offences.push(`${file}: unknown topic ${data.topic}`);

    const otherId = idOwner.get(data.id);
    if (otherId !== undefined && otherId !== file) offences.push(`${file}: id ${data.id} is also used by ${otherId}`);

    const exports = data.exports ?? [];
    exports.forEach((name, index) => {
      if (!publishedNames.has(name)) offences.push(`${file}: export ${name} is not published by index.ts`);
      const other = claimedBy.get(name);
      if (other !== undefined && other !== file) offences.push(`${file}: export ${name} is also claimed by ${other}`);
      if (exports.indexOf(name) !== index) offences.push(`${file}: export ${name} is listed twice`);
    });

    const demoRefs = [
      ...(data.demos ?? []),
      ...(data.variants ?? []).flatMap((variant) => (variant.demo === undefined ? [] : [variant.demo])),
    ];
    for (const demo of demoRefs) if (!demos.has(demo)) offences.push(`${file}: unknown demo ${demo}`);

    for (const ref of data.guide ?? []) {
      const hash = ref.indexOf('#');
      const guideFile = hash < 0 ? ref : ref.slice(0, hash);
      const anchor = hash < 0 ? '' : ref.slice(hash + 1);
      const anchors = GUIDE_FILES.includes(guideFile) ? guides.get(guideFile) : undefined;
      if (!anchors) offences.push(`${file}: guide ${ref} is not one of the guides`);
      else if (anchor === '') offences.push(`${file}: guide ${ref} needs an anchor`);
      else if (!anchors.has(anchor)) offences.push(`${file}: guide ${ref} has no such heading`);
    }

    for (const {id, why} of data.combinesWith ?? []) {
      if (id === data.id) offences.push(`${file}: combinesWith names itself`);
      else if (!entryIds.has(id)) offences.push(`${file}: combinesWith ${id} is no entry`);
      else if (!combinedWith.get(id)?.has(data.id)) offences.push(`${file}: combinesWith ${id} has no way back`);
      if (why.trim() === '') offences.push(`${file}: combinesWith ${id} has no why`);
    }

    // what the briefing eval counts as hand-rolled, one line of source at a time
    for (const {pattern, says, hit, miss} of data.handRolled ?? []) {
      let regex;
      try {
        regex = new RegExp(pattern);
      } catch (error) {
        offences.push(
          `${file}: handRolled pattern ${pattern} does not compile: ${error instanceof Error ? error.message : String(error)}`,
        );
        continue;
      }
      if (says.trim() === '') offences.push(`${file}: handRolled pattern ${pattern} has no says`);
      if (!regex.test(hit)) offences.push(`${file}: handRolled pattern ${pattern} does not hit its sample`);
      if (regex.test(miss)) offences.push(`${file}: handRolled pattern ${pattern} hits its miss sample`);
    }

    for (const key of /** @type {const} */ (['assets', 'builds'])) {
      const known = new Set(kindIds[key]);
      for (const kind of data[key] ?? []) {
        if (!known.has(kind)) offences.push(`${file}: unknown ${key} kind ${kind}`);
      }
    }

    for (const name of data.sinceIgnore ?? []) {
      if (!exports.includes(name)) offences.push(`${file}: sinceIgnore ${name} is not one of its exports`);
    }
    if (data.since !== 'unreleased' && !releases.versions.includes(data.since)) {
      offences.push(`${file}: since ${data.since} is no released version`);
    } else {
      offences.push(...sinceOffences(file, data, releases.firstMention));
    }

    // A body links to other entries alone: every target, whatever its spelling, must resolve to a catalog file.
    for (const target of markdownLinkTargets(body)) {
      const withoutAnchor = target.split('#')[0] ?? '';
      const reachable = !/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(withoutAnchor) && withoutAnchor !== '';
      const resolved = reachable ? path.posix.normalize(path.posix.join(dir, withoutAnchor)) : undefined;
      if (resolved === undefined || !catalogFiles.has(resolved)) offences.push(`${file}: link ${target} is no catalog file`);
    }

    // The site maps inline links only, so a reference-style link would reach it unmapped.
    for (const label of markdownReferenceDefinitions(body))
      offences.push(`${file}: reference-style link [${label}], write it inline`);

    if (lead === '') offences.push(`${file}: no lead paragraph`);
    if (sections.length !== BODY_SECTIONS.length || sections.some((section, index) => section !== BODY_SECTIONS[index])) {
      offences.push(`${file}: sections must be ${BODY_SECTIONS.join(', ')}`);
    }
  }

  const plumbingItems = vocabularyItems(plumbing, 'plumbing.yaml:', ['name', 'reason'], offences);
  const plumbingNames = new Set(plumbingItems.named);
  /** @type {Set<string>} */
  const listed = new Set();
  for (const {name, reason} of plumbingItems.valid) {
    if (listed.has(name)) offences.push(`plumbing.yaml: ${name} is listed twice`);
    listed.add(name);
    if (!publishedNames.has(name)) offences.push(`plumbing.yaml: ${name} is not published by index.ts`);
    const claimer = claimedBy.get(name);
    if (claimer !== undefined) offences.push(`plumbing.yaml: ${name} is also claimed by ${claimer}`);
    if (reason.trim() === '') offences.push(`plumbing.yaml: ${name} has no reason`);
  }

  for (const {name, module} of exported) {
    if (!claimedBy.has(name) && !plumbingNames.has(name)) {
      offences.push(`index.ts: export ${name} (${module}) belongs to no catalog entry`);
    }
  }

  for (const key of /** @type {const} */ (['assets', 'builds'])) {
    for (const id of kindIds[key]) {
      if (!usedKinds.has(`${key} ${id}`)) offences.push(`kinds.yaml: ${key} kind ${id} is used by no entry`);
    }
  }

  return [...new Set(offences)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
