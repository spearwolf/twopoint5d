import {describe, expect, it} from 'vitest';
import {
  featureUrl,
  groupByKind,
  groupByTopic,
  guideRefUrl,
  inlineMarkdown,
  isNew,
  isUnreleased,
  leadOf,
  liveDemoUrl,
  plainText,
} from './atlas.js';

const entry = (id: string, title: string, topic: string, extra: {assets?: string[]; builds?: string[]} = {}) => ({
  id: `${topic}/${id}`,
  data: {title, topic, ...extra},
});

describe('the URLs of the atlas', () => {
  it('serves a feature at /atlas/<topic>/<id>/', () => {
    expect(featureUrl('sprite-features/palette-swap')).toBe('/atlas/sprite-features/palette-swap/');
  });

  it('turns a guide ref of an entry into its section under /docs/', () => {
    expect(guideRefUrl('sprites.md#a-grid-base')).toBe('/docs/sprites/#a-grid-base');
    expect(guideRefUrl('resource-lifecycle.md#ownership')).toBe('/docs/resource-lifecycle/#ownership');
  });

  it('opens a demo without its navbar for a live variant', () => {
    expect(liveDemoUrl('/lookbook/demos/platformer')).toBe('/lookbook/demos/platformer?ui=0');
  });
});

describe('inlineMarkdown()', () => {
  it('renders the code spans and emphasis of a one-line text of the frontmatter, without a paragraph', () => {
    expect(inlineMarkdown('`paletteCycle` names a *range*')).toBe('<code>paletteCycle</code> names a <em>range</em>');
  });

  it('writes a link as its text: the one-liners and the leads it renders link no file of their own', () => {
    expect(inlineMarkdown('drawn from [an atlas](../textures/texture-atlas.md) and `fonts`')).toBe(
      'drawn from an atlas and <code>fonts</code>',
    );
  });

  it('escapes what would be markup', () => {
    expect(inlineMarkdown('a <b> & c')).toBe('a &lt;b&gt; &amp; c');
  });
});

describe('isUnreleased()', () => {
  it('tells a feature that is not on npm yet', () => {
    expect(isUnreleased('unreleased')).toBe(true);
    expect(isUnreleased('0.24.0')).toBe(false);
  });
});

describe('isNew()', () => {
  it('tells a feature of the latest release and one that is not on npm yet', () => {
    expect(isNew('0.24.0', '0.24.0')).toBe(true);
    expect(isNew('unreleased', '0.24.0')).toBe(true);
    expect(isNew('0.23.0', '0.24.0')).toBe(false);
  });
});

describe('groupByTopic()', () => {
  const topics = [
    {id: 'display', title: 'Display'},
    {id: 'stages', title: 'Stages'},
    {id: 'sprites', title: 'Sprites'},
  ];

  it('keeps the order of the topics, sorts the entries by title and drops a topic without entries', () => {
    const groups = groupByTopic(
      [entry('b', 'Billboards', 'sprites'), entry('c', 'Clock', 'display'), entry('a', 'Anchor', 'sprites')],
      topics,
    );
    expect(groups.map(({topic}) => topic.id)).toEqual(['display', 'sprites']);
    expect(groups[1]?.entries.map(({data}) => data.title)).toEqual(['Anchor', 'Billboards']);
  });
});

describe('groupByKind()', () => {
  const kinds = [
    {id: 'single-image', title: 'Single image', description: 'One image'},
    {id: 'bitmap-font', title: 'Bitmap font', description: 'A font'},
    {id: 'gltf-model', title: 'glTF model', description: 'A model'},
  ];

  it('puts an entry under each of its kinds and drops an entry without the field', () => {
    const groups = groupByKind(
      [
        entry('t', 'Text', 'text', {assets: ['bitmap-font', 'single-image']}),
        entry('s', 'Sprites', 'sprites', {assets: ['single-image']}),
        entry('c', 'Clock', 'display'),
      ],
      kinds,
      'assets',
    );
    expect(groups.map(({kind}) => kind.id)).toEqual(['single-image', 'bitmap-font']);
    expect(groups[0]?.entries.map(({data}) => data.title)).toEqual(['Sprites', 'Text']);
    expect(groups[1]?.entries.map(({data}) => data.title)).toEqual(['Text']);
  });
});

describe('leadOf() and plainText()', () => {
  it('takes the first sentence of a page, over the end of its line and without its title', () => {
    expect(leadOf('# Water\n\nA lake over\nits bed. And more.\n\n## Good for\n')).toBe('A lake over its bed.');
    expect(leadOf('One line without an end\n\n## Good for\n\nMore. Of it.')).toBe('One line without an end');
    expect(leadOf(undefined)).toBe('');
  });

  it('drops the marks of code, emphasis and links', () => {
    expect(plainText('`Terrain` makes *hills*, see [the **guide**](open-world.md#hills)')).toBe(
      'Terrain makes hills, see the guide',
    );
  });
});
