import {pathToFileURL} from 'node:url';
import {describe, expect, it, vi} from 'vitest';
import {type SiteRoots, siteLinks, siteUrlFor} from './siteLinks.js';

const roots: SiteRoots = {
  repoRoot: '/r',
  docsDir: '/r/packages/twopoint5d/docs',
  catalogDir: '/r/packages/twopoint5d/catalog',
};
const GH = 'https://github.com/spearwolf/twopoint5d/blob/main/';
const guide = '/r/packages/twopoint5d/docs/sprites.md';
const entry = '/r/packages/twopoint5d/catalog/sprite-features/palette-swap.md';

describe('siteUrlFor()', () => {
  it('maps a guide to its page under /docs/', () => {
    expect(siteUrlFor('text.md', guide, roots)).toBe('/docs/text/');
    expect(siteUrlFor('display.md#pixel-zoom', guide, roots)).toBe('/docs/display/#pixel-zoom');
  });

  it('maps a file of the repository to GitHub at main, with its anchor', () => {
    expect(siteUrlFor('../src/vertex-objects/README.md#growing-a-pool', guide, roots)).toBe(
      `${GH}packages/twopoint5d/src/vertex-objects/README.md#growing-a-pool`,
    );
    expect(siteUrlFor('architecture.md', guide, roots)).toBe(`${GH}packages/twopoint5d/docs/architecture.md`);
  });

  it('leaves an anchor of the page, an absolute URL and a root path as they are', () => {
    for (const url of ['#a-grid-base', 'https://threejs.org/', 'mailto:x@y', '/lookbook/']) {
      expect(siteUrlFor(url, guide, roots)).toBe(url);
    }
  });

  it('maps a catalog entry to its page under /atlas/, in the same topic and across topics', () => {
    expect(siteUrlFor('tint.md', entry, roots)).toBe('/atlas/sprite-features/tint/');
    expect(siteUrlFor('../textures/texture-store.md', entry, roots)).toBe('/atlas/textures/texture-store/');
  });

  it('maps only the links of the guides and of the catalog', () => {
    expect(siteUrlFor('y.md', '/r/apps/lookbook/src/pages/x.md', roots)).toBe('y.md');
  });

  it('refuses a target outside the repository', () => {
    expect(() => siteUrlFor('../../../../outside.md', guide, roots)).toThrow(/siteUrlFor: .*outside the repository/);
  });
});

describe('siteLinks()', () => {
  it('rewrites the url of a link node through the context of its file', () => {
    const plugin = siteLinks(roots);
    const node = {type: 'link', url: 'text.md', children: []};
    const setProperty = vi.fn();
    plugin.link(node, {fileURL: pathToFileURL(guide), setProperty});
    expect(setProperty).toHaveBeenCalledWith(node, 'url', '/docs/text/');
  });

  it('does nothing without a file, and nothing for a url it leaves as it is', () => {
    const plugin = siteLinks(roots);
    const setProperty = vi.fn();
    plugin.link({type: 'link', url: 'text.md'}, {fileURL: undefined, setProperty});
    plugin.link({type: 'link', url: '#here'}, {fileURL: pathToFileURL(guide), setProperty});
    expect(setProperty).not.toHaveBeenCalled();
  });
});
