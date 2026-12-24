import {describe, expect, it} from 'vitest';
import {readChangelog} from './changelog.js';

const html = (...lines: string[]) => lines.join('\n');

const HEAD = html('<h1 id="changelog">CHANGELOG</h1>', '<p>All notable changes.</p>');

describe('readChangelog()', () => {
  it('cuts the text into its preamble and its releases', () => {
    const {preamble, releases} = readChangelog(
      html(
        HEAD,
        '<h2 id="unreleased">[Unreleased]</h2>',
        '<ul>',
        '<li>a</li>',
        '</ul>',
        '<h2 id="0212---2026-06-19">[0.21.2] - 2026-06-19</h2>',
        '<ul>',
        '<li>b</li>',
        '</ul>',
      ),
    );
    expect(preamble).toBe('<p>All notable changes.</p>');
    expect(releases).toEqual([
      {id: 'unreleased', version: 'Unreleased', date: undefined, intro: '<ul>\n<li>a</li>\n</ul>', parts: [], changes: 1},
      {id: 'v0.21.2', version: '0.21.2', date: '2026-06-19', intro: '<ul>\n<li>b</li>\n</ul>', parts: [], changes: 1},
    ]);
  });

  it('gives the parts of a release an id that a later release does not move', () => {
    const {releases} = readChangelog(
      html(
        HEAD,
        '<h2 id="x">[0.2.0] - 2026-01-02</h2>',
        '<p>intro</p>',
        '<h3 id="added-7">Added</h3>',
        '<ul>',
        '<li>a</li>',
        '</ul>',
        '<h3 id="migration-guide-7">Migration Guide</h3>',
        '<h4 id="one">One</h4>',
        '<ul>',
        '<li>not a step</li>',
        '</ul>',
        '<h4 id="two">Two</h4>',
      ),
    );
    expect(releases[0]!.intro).toBe('<p>intro</p>');
    expect(releases[0]!.parts.map(({id, kind, title, count}) => ({id, kind, title, count}))).toEqual([
      {id: 'v0.2.0-added', kind: 'added', title: 'Added', count: 1},
      {id: 'v0.2.0-migration-guide', kind: 'migration-guide', title: 'Migration Guide', count: 2},
    ]);
    // the steps of the guide are the way through the changes, not changes of their own
    expect(releases[0]!.changes).toBe(1);
  });

  it('counts the items of a list, not those of the lists inside it', () => {
    const {releases} = readChangelog(
      html('<h2 id="x">[0.2.0] - 2026-01-02</h2>', '<ul>', '<li>a<ul><li>a1</li><li>a2</li></ul></li>', '<li>b</li>', '</ul>'),
    );
    expect(releases[0]!.changes).toBe(2);
  });

  it('leaves out a release with nothing in it, as [Unreleased] is right after one', () => {
    const {releases} = readChangelog(
      html('<h2 id="unreleased">[Unreleased]</h2>', '<h2 id="x">[0.2.0] - 2026-01-02</h2>', '<p>a</p>'),
    );
    expect(releases.map(({version}) => version)).toEqual(['0.2.0']);
  });

  it('turns the marker of a GitHub alert into its label', () => {
    const {releases} = readChangelog(
      html('<h2 id="x">[0.2.0] - 2026-01-02</h2>', '<blockquote>', '<p>[!CAUTION]', 'This breaks.</p>', '</blockquote>'),
    );
    expect(releases[0]!.intro).toBe(
      html('<blockquote>', '<p><strong class="alert">caution</strong>', 'This breaks.</p>', '</blockquote>'),
    );
  });

  it('refuses a heading that is no release', () => {
    expect(() => readChangelog('<h2 id="notes">Notes</h2>')).toThrow('"Notes" is no release');
  });

  it('refuses a text without releases', () => {
    expect(() => readChangelog(HEAD)).toThrow('no release');
  });
});
