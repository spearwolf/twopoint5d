import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {BODY_SECTIONS, checkCatalog, GUIDE_FILES} from './checkCatalog.mjs';

const FILE = 'display/display.md';

/** @param {string} id a kind as `kinds.yaml` lists it */
const kind = (id) => ({id, title: id, description: `The kind ${id}`});

/** A catalog that holds; each test breaks one thing. */
function validInput() {
  return {
    entries: [
      {
        file: FILE,
        dir: 'display',
        data: /** @type {any} */ ({
          id: 'display',
          title: 'Display',
          topic: 'display',
          since: '0.25.0',
          exports: ['Display'],
          assets: ['single-image'],
          builds: ['demo-effects'],
          demos: ['display-minimal'],
          guide: ['display.md#the-display'],
          combinesWith: [],
          variants: [],
        }),
        lead: 'Renders a scene.',
        body: 'Renders a scene.\n',
        sections: [...BODY_SECTIONS],
      },
    ],
    topics: [{id: 'display', title: 'Display'}],
    kinds: {assets: [kind('single-image')], builds: [kind('demo-effects')]},
    plumbing: /** @type {{name: string, reason: string}[]} */ ([]),
    exported: [{name: 'Display', module: 'display'}],
    demos: new Set(['display-minimal']),
    guides: new Map([['display.md', new Set(['the-display'])]]),
    releases: {versions: ['0.25.0'], firstMention: new Map([['Display', '0.25.0']])},
  };
}

/** @param {{entries: any[]}} input */
const first = (input) => input.entries[0];

/** A second entry, for the rules between entries. */
function secondEntry(data = {}) {
  return {
    file: 'display/other.md',
    dir: 'display',
    data: {id: 'other', title: 'Other', topic: 'display', since: '0.25.0', exports: ['Other'], ...data},
    lead: 'Another.',
    body: 'Another.\n',
    sections: [...BODY_SECTIONS],
  };
}

describe('checkCatalog', () => {
  it('knows the guide files', () => {
    assert.deepEqual(GUIDE_FILES, [
      'display.md',
      'stages.md',
      'sprites.md',
      'textures.md',
      'text.md',
      'map2d.md',
      'stage-art.md',
      'open-world.md',
      'resource-lifecycle.md',
    ]);
  });

  it('returns [] for a valid catalog', () => {
    assert.deepEqual(checkCatalog(validInput()), []);
  });

  it('reports since: 1.0 as a type offence', () => {
    const input = validInput();
    first(input).data.since = 1;
    assert.deepEqual(checkCatalog(input), [`${FILE}: since must be a string`]);
  });

  it('reports exports: Display as a type offence', () => {
    const input = validInput();
    first(input).data.exports = 'Display';
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: exports must be a list of strings`,
      'index.ts: export Display (display) belongs to no catalog entry',
    ]);
  });

  it('reports a missing exports as a type offence', () => {
    const input = validInput();
    delete first(input).data.exports;
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: exports must be a list of strings`,
      'index.ts: export Display (display) belongs to no catalog entry',
    ]);
  });

  it('reports an empty exports list', () => {
    const input = validInput();
    first(input).data.exports = [];
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: exports must name at least one export`,
      'index.ts: export Display (display) belongs to no catalog entry',
    ]);
  });

  it('reports frontmatter that is no mapping', () => {
    const input = validInput();
    first(input).data = ['id', 'display'];
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: frontmatter must be a mapping`,
      'index.ts: export Display (display) belongs to no catalog entry',
      'kinds.yaml: assets kind single-image is used by no entry',
      'kinds.yaml: builds kind demo-effects is used by no entry',
    ]);
  });

  it('reports an optional list of the wrong type', () => {
    const input = validInput();
    first(input).data.demos = 'x';
    assert.deepEqual(checkCatalog(input), [`${FILE}: demos must be a list of strings`]);
  });

  it('reports an export listed twice in one entry', () => {
    const input = validInput();
    first(input).data.exports.push('Display');
    assert.deepEqual(checkCatalog(input), [`${FILE}: export Display is listed twice`]);
  });

  it('counts the kinds and the id of a shape-broken entry', () => {
    const input = validInput();
    input.kinds.assets.push(kind('gltf-model'));
    input.exported.push({name: 'Other', module: 'display'});
    input.entries.push(secondEntry({since: 1, assets: ['gltf-model'], combinesWith: [{id: 'display', why: 'Back.'}]}));
    first(input).data.combinesWith = [{id: 'other', why: 'There.'}];
    assert.deepEqual(checkCatalog(input), ['display/other.md: since must be a string']);
  });

  it('reports a combinesWith and a variants shape offence', () => {
    const input = validInput();
    first(input).data.combinesWith = [{id: 'x'}];
    first(input).data.variants = [{name: 'a', description: 'b', demo: 3}];
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: combinesWith must be a list of {id, why}`,
      `${FILE}: variants must be a list of {name, description, demo?}`,
    ]);
  });

  it('accepts a handRolled list whose patterns hit and miss their samples', () => {
    const input = validInput();
    first(input).data.handRolled = [
      {
        pattern: '\\brequestFullscreen\\s*\\(',
        says: 'a fullscreen toggle of your own',
        hit: 'el.requestFullscreen();',
        miss: 'fullscreen.toggle();',
      },
    ];
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports a handRolled item without a sample as a shape offence', () => {
    const input = validInput();
    first(input).data.handRolled = [{pattern: 'x', says: 'y', hit: 'x'}];
    assert.deepEqual(checkCatalog(input), [`${FILE}: handRolled must be a list of {pattern, says, hit, miss}`]);
  });

  it('reports a handRolled pattern that does not compile', () => {
    const input = validInput();
    first(input).data.handRolled = [{pattern: '(', says: 'y', hit: '(', miss: 'z'}];
    const [offence, ...rest] = checkCatalog(input);
    assert.deepEqual(rest, []);
    assert.match(offence ?? '', /^display\/display\.md: handRolled pattern \( does not compile: /);
  });

  it('reports a handRolled pattern without says', () => {
    const input = validInput();
    first(input).data.handRolled = [{pattern: 'x', says: '  ', hit: 'x', miss: 'y'}];
    assert.deepEqual(checkCatalog(input), [`${FILE}: handRolled pattern x has no says`]);
  });

  it('reports a handRolled pattern that does not hit its sample', () => {
    const input = validInput();
    first(input).data.handRolled = [{pattern: 'x', says: 'y', hit: 'a', miss: 'b'}];
    assert.deepEqual(checkCatalog(input), [`${FILE}: handRolled pattern x does not hit its sample`]);
  });

  it('reports a handRolled pattern that hits its miss sample', () => {
    const input = validInput();
    first(input).data.handRolled = [{pattern: 'x', says: 'y', hit: 'x', miss: 'xx'}];
    assert.deepEqual(checkCatalog(input), [`${FILE}: handRolled pattern x hits its miss sample`]);
  });

  it('reports an unknown field and applies no further rule to such an entry', () => {
    const input = validInput();
    first(input).data.colour = 'red';
    first(input).data.topic = 'nowhere';
    assert.deepEqual(checkCatalog(input), [`${FILE}: unknown field colour`]);
  });

  it('reports an id that is not the file name', () => {
    const input = validInput();
    first(input).data.id = 'screen';
    assert.deepEqual(checkCatalog(input), [`${FILE}: id screen is not the file name`]);
  });

  it('reports a topic that is not its directory', () => {
    const input = validInput();
    input.topics.push({id: 'text', title: 'Text'});
    first(input).data.topic = 'text';
    assert.deepEqual(checkCatalog(input), [`${FILE}: topic text is not its directory`]);
  });

  it('reports an unknown topic', () => {
    const input = validInput();
    input.topics = [];
    assert.deepEqual(checkCatalog(input), [`${FILE}: unknown topic display`]);
  });

  it('reports an id used twice', () => {
    const input = validInput();
    input.exported.push({name: 'Other', module: 'display'});
    input.entries.push({...secondEntry(), file: 'display/dup.md', data: {...secondEntry().data, id: 'display'}});
    assert.deepEqual(checkCatalog(input), [
      `display/dup.md: id display is also used by ${FILE}`,
      'display/dup.md: id display is not the file name',
    ]);
  });

  it('reports an export the library does not publish', () => {
    const input = validInput();
    first(input).data.exports.push('Ghost');
    assert.deepEqual(checkCatalog(input), [`${FILE}: export Ghost is not published by index.ts`]);
  });

  it('reports an export a valid entry shares with a shape-broken one', () => {
    const input = validInput();
    input.entries.unshift({
      ...secondEntry({exports: ['Display']}),
      data: {...secondEntry().data, exports: ['Display'], since: 1},
    });
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: export Display is also claimed by display/other.md`,
      'display/other.md: since must be a string',
    ]);
  });

  it('reports an export claimed by two entries', () => {
    const input = validInput();
    input.entries.push(secondEntry({exports: ['Display']}));
    assert.deepEqual(checkCatalog(input), [`display/other.md: export Display is also claimed by ${FILE}`]);
  });

  it('reports a published export that belongs to no entry', () => {
    const input = validInput();
    input.exported.push({name: 'Stray', module: 'events'});
    assert.deepEqual(checkCatalog(input), ['index.ts: export Stray (events) belongs to no catalog entry']);
  });

  it('accepts an export covered by plumbing', () => {
    const input = validInput();
    input.exported.push({name: 'Stray', module: 'events'});
    input.plumbing.push({name: 'Stray', reason: 'internal glue'});
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports plumbing that is unpublished, claimed or without reason', () => {
    const input = validInput();
    input.plumbing.push({name: 'Ghost', reason: 'x'}, {name: 'Display', reason: 'x'});
    input.exported.push({name: 'Quiet', module: 'events'});
    input.plumbing.push({name: 'Quiet', reason: '  '});
    assert.deepEqual(checkCatalog(input), [
      `plumbing.yaml: Display is also claimed by ${FILE}`,
      'plumbing.yaml: Ghost is not published by index.ts',
      'plumbing.yaml: Quiet has no reason',
    ]);
  });

  it('reports an unknown demo, also of a variant', () => {
    const input = validInput();
    first(input).data.demos = ['nope'];
    first(input).data.variants = [{name: 'a', description: 'b', demo: 'gone'}];
    assert.deepEqual(checkCatalog(input), [`${FILE}: unknown demo gone`, `${FILE}: unknown demo nope`]);
  });

  it('reports a guide that is not one of the guides', () => {
    const input = validInput();
    first(input).data.guide = ['notes.md#a', 'notes.md'];
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: guide notes.md is not one of the guides`,
      `${FILE}: guide notes.md#a is not one of the guides`,
    ]);
  });

  it('reports a guide without an anchor', () => {
    const input = validInput();
    first(input).data.guide = ['display.md', 'display.md#'];
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: guide display.md needs an anchor`,
      `${FILE}: guide display.md# needs an anchor`,
    ]);
  });

  it('reports a guide anchor that does not exist', () => {
    const input = validInput();
    first(input).data.guide = ['display.md#missing'];
    assert.deepEqual(checkCatalog(input), [`${FILE}: guide display.md#missing has no such heading`]);
  });

  it('reports combinesWith to no entry, to itself and without why', () => {
    const input = validInput();
    first(input).data.combinesWith = [
      {id: 'ghost', why: 'x'},
      {id: 'display', why: 'x'},
      {id: 'other', why: ' '},
    ];
    input.exported.push({name: 'Other', module: 'display'});
    input.entries.push(secondEntry({combinesWith: [{id: 'display', why: 'Back.'}]}));
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: combinesWith ghost is no entry`,
      `${FILE}: combinesWith names itself`,
      `${FILE}: combinesWith other has no why`,
    ]);
  });

  it('reports a combinesWith that has no way back', () => {
    const input = validInput();
    input.exported.push({name: 'Other', module: 'display'});
    input.entries.push(secondEntry());
    first(input).data.combinesWith = [{id: 'other', why: 'Together.'}];
    assert.deepEqual(checkCatalog(input), [`${FILE}: combinesWith other has no way back`]);
  });

  it('accepts a combinesWith named from both entries', () => {
    const input = validInput();
    input.exported.push({name: 'Other', module: 'display'});
    input.entries.push(secondEntry({combinesWith: [{id: 'display', why: 'Back.'}]}));
    first(input).data.combinesWith = [{id: 'other', why: 'There.'}];
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports an unknown assets and builds kind', () => {
    const input = validInput();
    first(input).data.assets.push('hologram');
    first(input).data.builds.push('moonbase');
    assert.deepEqual(checkCatalog(input), [`${FILE}: unknown assets kind hologram`, `${FILE}: unknown builds kind moonbase`]);
  });

  it('reports a kind no entry uses', () => {
    const input = validInput();
    input.kinds.assets.push(kind('gltf-model'));
    input.kinds.builds.push(kind('racer-2-5d'));
    assert.deepEqual(checkCatalog(input), [
      'kinds.yaml: assets kind gltf-model is used by no entry',
      'kinds.yaml: builds kind racer-2-5d is used by no entry',
    ]);
  });

  it('reports a since that is no released version', () => {
    const input = validInput();
    first(input).data.since = '9.9.9';
    assert.deepEqual(checkCatalog(input), [`${FILE}: since 9.9.9 is no released version`]);
  });

  it('reports a since later than the first mention of an export', () => {
    const input = validInput();
    input.releases.versions = ['0.26.0', '0.25.0'];
    first(input).data.since = '0.26.0';
    assert.deepEqual(checkCatalog(input), [`${FILE}: since 0.26.0 is later than 0.25.0, where the changelog names Display`]);
  });

  it('reports a since earlier than the first mention', () => {
    const input = validInput();
    input.releases.versions = ['0.26.0', '0.25.0'];
    input.releases.firstMention.set('Display', '0.26.0');
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: since 0.25.0 is earlier than 0.26.0, where the changelog first names Display`,
    ]);
  });

  it('holds since to the oldest mention among several exports', () => {
    const input = validInput();
    input.releases.versions = ['0.27.0', '0.26.0', '0.25.0'];
    input.exported.push({name: 'DisplayEvent', module: 'display'});
    first(input).data.exports.push('DisplayEvent');
    first(input).data.since = '0.25.0';
    input.releases.firstMention.set('Display', '0.27.0');
    input.releases.firstMention.set('DisplayEvent', '0.26.0');
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: since 0.25.0 is earlier than 0.26.0, where the changelog first names DisplayEvent`,
    ]);
    first(input).data.since = '0.26.0';
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports a released since whose exports the changelog names only under Unreleased', () => {
    const input = validInput();
    input.releases.firstMention.set('Display', 'unreleased');
    assert.deepEqual(checkCatalog(input), [`${FILE}: since 0.25.0, but the changelog names its exports only under Unreleased`]);
  });

  it('leaves since unchecked for exports the changelog never names', () => {
    const input = validInput();
    input.releases.versions = ['0.26.0', '0.25.0'];
    input.releases.firstMention.clear();
    first(input).data.since = '0.26.0';
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports since unreleased for an export the changelog names in a release', () => {
    const input = validInput();
    first(input).data.since = 'unreleased';
    assert.deepEqual(checkCatalog(input), [`${FILE}: since unreleased, but the changelog names Display in 0.25.0`]);
  });

  it('accepts since unreleased when the changelog names the export only as unreleased', () => {
    const input = validInput();
    first(input).data.since = 'unreleased';
    input.releases.firstMention.set('Display', 'unreleased');
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports a missing lead paragraph', () => {
    const input = validInput();
    first(input).lead = '';
    assert.deepEqual(checkCatalog(input), [`${FILE}: no lead paragraph`]);
  });

  it('reports body sections that are not exactly the three', () => {
    const input = validInput();
    first(input).sections = ['Good for', 'Saves you from', 'Not for'];
    assert.deepEqual(checkCatalog(input), [`${FILE}: sections must be Good for, Not for, Saves you from`]);
  });

  it('accepts a body link to a sibling entry and a link with an anchor', () => {
    const input = validInput();
    input.exported.push({name: 'Other', module: 'display'});
    input.entries.push(secondEntry());
    first(input).body = 'See [other](other.md), [again](other.md#part).\n';
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports a body link to no catalog file', () => {
    const input = validInput();
    first(input).body = 'Use [textures](../textures/missing.md) or [here](gone.md#x).\n';
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: link ../textures/missing.md is no catalog file`,
      `${FILE}: link gone.md#x is no catalog file`,
    ]);
  });

  it('refuses a body link that leaves the catalog', () => {
    for (const target of [
      '../../docs/sprites.md',
      'https://example.com',
      '/atlas/',
      '#good-for',
      'image.png',
      'README.md',
      '../README.md',
    ]) {
      const input = validInput();
      first(input).body = `Lead [a](${target}).\n`;
      assert.deepEqual(checkCatalog(input), [`${FILE}: link ${target} is no catalog file`], target);
    }
  });

  it('refuses a reference-style link in a body', () => {
    const input = validInput();
    first(input).body = 'Lead [a][r].\n\n[r]: tint.md\n';
    assert.deepEqual(checkCatalog(input), [`${FILE}: reference-style link [r], write it inline`]);
  });

  it('keeps a body link to an entry in every spelling', () => {
    const input = validInput();
    input.exported.push({name: 'Tint', module: 'display'}, {name: 'TextureStore', module: 'textures'});
    input.entries.push(
      {...secondEntry({id: 'tint', exports: ['Tint']}), file: 'display/tint.md'},
      {
        ...secondEntry({id: 'texture-store', topic: 'textures', exports: ['TextureStore']}),
        file: 'textures/texture-store.md',
        dir: 'textures',
      },
    );
    first(input).body = 'Lead [a](tint.md) [b](./tint.md) [c](../textures/texture-store.md) [d](tint.md#good-for).\n';
    assert.deepEqual(
      checkCatalog(input).filter((offence) => offence.includes(': link ')),
      [],
    );
  });

  it('holds ids, topics and kinds to kebab-case', () => {
    for (const id of ['fooBar', 'foo_bar', '-foo', 'foo-', 'foo--bar']) {
      const input = validInput();
      first(input).data.id = id;
      input.topics.push({id, title: id});
      input.kinds.assets.push(kind(id));
      input.kinds.builds.push(kind(id));
      const offences = checkCatalog(input);
      assert.ok(offences.includes(`${FILE}: id ${id} is not kebab-case`), id);
      assert.ok(offences.includes(`topics.yaml: id ${id} is not kebab-case`), id);
      assert.ok(offences.includes(`kinds.yaml: assets kind ${id} is not kebab-case`), id);
      assert.ok(offences.includes(`kinds.yaml: builds kind ${id} is not kebab-case`), id);
    }
    const input = validInput();
    first(input).data.id = 'strategy-2-5d';
    first(input).file = 'display/strategy-2-5d.md';
    input.topics.push({id: 'strategy-2-5d', title: 'Strategy'});
    input.kinds.builds.push(kind('display'));
    assert.deepEqual(
      checkCatalog(input).filter((offence) => offence.includes('kebab-case')),
      [],
    );
  });

  it('ignores a link inside a fenced code block', () => {
    const input = validInput();
    first(input).body = 'Lead.\n\n```md\n[x](missing.md)\n```\n';
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports a body link whose text wraps over two lines', () => {
    const input = validInput();
    first(input).body = 'Use [the\n  projection](../stages/missing.md) here.\n';
    assert.deepEqual(checkCatalog(input), [`${FILE}: link ../stages/missing.md is no catalog file`]);
  });

  it('ignores a link inside an inline code span', () => {
    const input = validInput();
    first(input).body = 'Write `[x](missing.md)` to link, or [`code`](missing.md).\n';
    assert.deepEqual(checkCatalog(input), [`${FILE}: link missing.md is no catalog file`]);
  });

  it('reports vocabulary files of the wrong shape, without throwing', () => {
    const input = /** @type {any} */ (validInput());
    input.topics = {display: 'Display'};
    input.kinds = ['single-image'];
    input.plumbing = 'Stray';
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: unknown assets kind single-image`,
      `${FILE}: unknown builds kind demo-effects`,
      `${FILE}: unknown topic display`,
      'kinds.yaml: must be {assets, builds}',
      'plumbing.yaml: must be a list of {name, reason}',
      'topics.yaml: must be a list of {id, title}',
    ]);
  });

  it('reports vocabulary items of the wrong shape', () => {
    const input = /** @type {any} */ (validInput());
    input.topics = [{id: 'display', title: 'Display'}, {id: 3}];
    input.kinds = {assets: [{id: 'single-image', title: 'Single image', description: 'One image'}, 'x'], builds: 'demo-effects'};
    input.exported.push({name: 'Stray', module: 'events'});
    input.plumbing = [{name: 'Stray'}, 'Ghost'];
    assert.deepEqual(checkCatalog(input), [
      `${FILE}: unknown builds kind demo-effects`,
      'kinds.yaml: assets item 2 must be {id, title, description}',
      'kinds.yaml: builds must be a list of {id, title, description}',
      'plumbing.yaml: item 1 must be {name, reason}',
      'plumbing.yaml: item 2 must be {name, reason}',
      'topics.yaml: item 2 must be {id, title}',
    ]);
  });

  it('reports a name listed twice in plumbing', () => {
    const input = validInput();
    input.exported.push({name: 'Stray', module: 'events'});
    input.plumbing.push({name: 'Stray', reason: 'glue'}, {name: 'Stray', reason: 'glue again'});
    assert.deepEqual(checkCatalog(input), ['plumbing.yaml: Stray is listed twice']);
  });

  it('lets sinceIgnore skip a name an older section uses for something else', () => {
    const input = validInput();
    input.releases.versions = ['0.26.0', '0.25.0'];
    input.releases.firstMention.set('Display', '0.25.0');
    first(input).data.since = '0.26.0';
    assert.equal(checkCatalog(input).length, 1);
    first(input).data.sinceIgnore = ['Display'];
    assert.deepEqual(checkCatalog(input), []);
  });

  it('lets sinceIgnore skip a name for since unreleased', () => {
    const input = validInput();
    first(input).data.since = 'unreleased';
    first(input).data.sinceIgnore = ['Display'];
    assert.deepEqual(checkCatalog(input), []);
  });

  it('reports a sinceIgnore name that is not an export', () => {
    const input = validInput();
    first(input).data.sinceIgnore = ['Ghost'];
    assert.deepEqual(checkCatalog(input), [`${FILE}: sinceIgnore Ghost is not one of its exports`]);
  });

  it('reports a sinceIgnore that is not a list of strings', () => {
    const input = validInput();
    first(input).data.sinceIgnore = 'Display';
    assert.deepEqual(checkCatalog(input), [`${FILE}: sinceIgnore must be a list of strings`]);
  });

  it('returns the offences sorted', () => {
    const input = validInput();
    first(input).lead = '';
    first(input).data.topic = 'nowhere';
    const offences = checkCatalog(input);
    assert.deepEqual(offences, [...offences].sort());
    assert.equal(offences.length, 3);
  });
});
