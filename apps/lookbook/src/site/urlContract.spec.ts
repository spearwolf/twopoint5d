import {describe, expect, it} from 'vitest';
import {builtPages, checkUrlContract, htmlIds, htmlLinks, movedStubs, parseRecord, siteUrlsIn, stubHtml} from './urlContract.js';

const ORIGIN = 'https://twopoint5d.dev';

/** The input of `checkUrlContract()`: a site of a few pages, each with the ids `ids` names. */
const contract = ({
  record = [] as string[],
  packageLinks = [] as string[],
  siteLinks = [] as string[],
  ids = {} as Record<string, string[]>,
  pages = ['/', '/atlas/', '/atlas/sprites/tint/', '/docs/sprites/', '/llms.txt', '/lookbook/demos/x/'],
}) =>
  checkUrlContract({
    record,
    packageLinks,
    siteLinks,
    pages: new Set(pages),
    idsOf: (page) => (ids[page] ? new Set(ids[page]) : page.endsWith('/') ? new Set() : undefined),
  });

describe('builtPages()', () => {
  it('maps an index.html to its directory and every other file to its own path', () => {
    expect(builtPages(['index.html', 'a/b/index.html', 'llms.txt', '_astro/x.css'])).toEqual(
      new Set(['/', '/a/b/', '/llms.txt', '/_astro/x.css']),
    );
  });
});

describe('siteUrlsIn()', () => {
  it('finds every URL on the origin as path and hash, in Markdown and in plain text', () => {
    const text = [
      '[tint](https://twopoint5d.dev/atlas/sprites/tint/) and',
      '<https://twopoint5d.dev/docs/sprites/#featuresprites>, or https://twopoint5d.dev/llms.txt.',
      'Not https://example.com/atlas/ nor https://twopoint5d.dev.example.com/x/.',
    ].join('\n');
    expect(siteUrlsIn(text, ORIGIN)).toEqual(['/atlas/sprites/tint/', '/docs/sprites/#featuresprites', '/llms.txt']);
  });

  it('a URL without trailing slash counts as the page', () => {
    expect(siteUrlsIn('https://twopoint5d.dev/atlas/x/y and https://twopoint5d.dev', ORIGIN)).toEqual(['/atlas/x/y/', '/']);
  });

  it('www. counts as the origin', () => {
    expect(siteUrlsIn('https://www.twopoint5d.dev/atlas/x/y/#a', ORIGIN)).toEqual(['/atlas/x/y/#a']);
  });

  it('an http: URL throws', () => {
    expect(() => siteUrlsIn('see http://twopoint5d.dev/atlas/', ORIGIN)).toThrow(
      /^siteUrlsIn: "http:\/\/twopoint5d\.dev\/atlas\/"/,
    );
  });

  it('drops the query, stops at a placeholder and leaves trailing punctuation out', () => {
    expect(
      siteUrlsIn(
        'https://twopoint5d.dev/lookbook/demos/x/?ui=0#top, `https://twopoint5d.dev/docs/<guide>/`, https://twopoint5d.dev/atlas/…',
        ORIGIN,
      ),
    ).toEqual(['/lookbook/demos/x/#top', '/docs/', '/atlas/']);
  });
});

describe('htmlLinks() and htmlIds()', () => {
  const html = [
    '<a class="x" href="/docs/sprites/#a">a</a><a href=\'/atlas/\'>b</a><a href=/llms.txt>c</a>',
    '<a href="https://example.com/">d</a><a href="//cdn.example.com/">e</a><a href="#local">f</a>',
    '<a href="/lookbook/demos/x/?ui=0&amp;y=1">g</a><link href="/_astro/x.css" rel="stylesheet">',
    '<h2 id="featuresprites">F</h2><div id=\'b&amp;c\'></div><!-- <a href="/gone/" id="gone"> -->',
    '<script>el.innerHTML = \'<a href="/in-script/" id="in-script">\';</script>',
  ].join('\n');

  it('answers the root-relative hrefs of the <a> elements', () => {
    expect(htmlLinks(html)).toEqual(['/docs/sprites/#a', '/atlas/', '/llms.txt', '/lookbook/demos/x/?ui=0&y=1']);
  });

  it('answers the ids of the page', () => {
    expect(htmlIds(html)).toEqual(new Set(['featuresprites', 'b&c']));
  });
});

describe('parseRecord()', () => {
  it('reads one path per line and skips comments and blank lines', () => {
    expect(parseRecord('# the rule\n\n/atlas/\n  /docs/sprites/#a  \n# more\n')).toEqual(['/atlas/', '/docs/sprites/#a']);
  });
});

describe('checkUrlContract()', () => {
  it('passes a site that builds every recorded and linked page', () => {
    expect(
      contract({
        record: ['/atlas/sprites/tint/', '/docs/sprites/#a'],
        packageLinks: ['/atlas/sprites/tint/'],
        siteLinks: ['/atlas/', '/docs/sprites/#a'],
        ids: {'/docs/sprites/': ['a']},
      }),
    ).toEqual([]);
  });

  it('names a package link that the record lacks', () => {
    expect(contract({packageLinks: ['/atlas/sprites/tint/']})).toEqual([
      '"/atlas/sprites/tint/" is linked by the package but missing from apps/lookbook/published-urls.txt — append it; a line there is never removed',
    ]);
  });

  it('names a recorded URL that is no page of the site', () => {
    expect(contract({record: ['/atlas/sprites/gone/']})).toEqual([
      '"/atlas/sprites/gone/" of published-urls.txt is no page of the site — keep the page, or add {from, to} to src/site/movedPages.json',
    ]);
  });

  it('names a site link that is no page of the site, once', () => {
    expect(contract({siteLinks: ['/docs/gone/', '/docs/gone/']})).toEqual([
      '"/docs/gone/" is linked by the site but is no page of the site',
    ]);
  });

  it('an anchor that the page lacks is named', () => {
    expect(
      contract({
        record: ['/docs/sprites/#animated-frames'],
        siteLinks: ['/docs/sprites/#gone'],
        ids: {'/docs/sprites/': ['a']},
      }),
    ).toEqual([
      '"/docs/sprites/#animated-frames": the page has no anchor "animated-frames"',
      '"/docs/sprites/#gone": the page has no anchor "gone"',
    ]);
  });

  it('a URL without trailing slash counts as the page', () => {
    expect(contract({record: ['/atlas/sprites/tint'], siteLinks: ['/docs/sprites#a'], ids: {'/docs/sprites/': ['a']}})).toEqual(
      [],
    );
  });

  it('strips the query before the page lookup and keeps the hash', () => {
    expect(
      contract({siteLinks: ['/lookbook/demos/x/?ui=0', '/lookbook/demos/x?ui=0#b'], ids: {'/lookbook/demos/x/': ['b']}}),
    ).toEqual([]);
    expect(contract({siteLinks: ['/lookbook/demos/x/?ui=0#c']})).toEqual([
      '"/lookbook/demos/x/?ui=0#c": the page has no anchor "c"',
    ]);
  });

  it('a recorded URL served by a stub passes', () => {
    const stub = movedStubs([{from: '/atlas/sprites/old-tint/', to: '/atlas/sprites/tint/'}]);
    const pages = builtPages([
      'index.html',
      'atlas/sprites/tint/index.html',
      ...stub.map(({params}) => `${params.moved}/index.html`),
    ]);
    expect(
      checkUrlContract({
        record: ['/atlas/sprites/old-tint/'],
        packageLinks: [],
        siteLinks: htmlLinks(stubHtml(stub[0]?.props.to ?? '')),
        pages,
        idsOf: () => new Set(),
      }),
    ).toEqual([]);
  });

  it('a file such as /llms.txt is a page', () => {
    expect(contract({record: ['/llms.txt'], siteLinks: ['/llms.txt']})).toEqual([]);
  });

  it('names an anchor of a page that has no ids, such as a text file', () => {
    expect(contract({siteLinks: ['/llms.txt#x']})).toEqual(['"/llms.txt#x": the page has no anchor "x"']);
  });
});

describe('movedStubs() and stubHtml()', () => {
  it('routes each moved page to a stub that points to where it went', () => {
    expect(movedStubs([{from: '/atlas/a/b/', to: '/atlas/c/d/#e'}])).toEqual([
      {params: {moved: 'atlas/a/b'}, props: {to: '/atlas/c/d/#e'}},
    ]);
  });

  it('refuses a from that is no page path and a to off the site', () => {
    expect(() => movedStubs([{from: '/atlas/a/b', to: '/x/'}])).toThrow(/^movedStubs: from "\/atlas\/a\/b"/);
    expect(() => movedStubs([{from: '/', to: '/x/'}])).toThrow(/^movedStubs: from "\/"/);
    expect(() => movedStubs([{from: '/a/', to: 'https://example.com/'}])).toThrow(/^movedStubs: to "https:\/\/example\.com\/"/);
  });

  it('renders a refresh to the new page', () => {
    expect(stubHtml('/atlas/c/d/')).toContain('<meta http-equiv="refresh" content="0; url=/atlas/c/d/">');
  });

  it('renders the new page as canonical', () => {
    expect(stubHtml('/atlas/c/d/')).toContain('<link rel="canonical" href="/atlas/c/d/">');
  });

  it('renders a visible link to the new page, escaped', () => {
    expect(htmlLinks(stubHtml('/atlas/c/d/'))).toEqual(['/atlas/c/d/']);
    expect(stubHtml('/a/?x=1&y="2"')).toContain('href="/a/?x=1&amp;y=&quot;2&quot;"');
  });
});
