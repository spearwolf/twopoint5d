import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {
  alphaBounds,
  centredBox,
  landingPage,
  mostFrequent,
  parseStillsArgs,
  STILL_SCALE,
  STILLS,
  stillsDir,
  stillTags,
} from './landingStills.mjs';
import {webpSize} from './webpSize.mjs';

describe('the stills of the landing page', () => {
  const tags = stillTags(fs.readFileSync(landingPage, 'utf8'));

  it('has an <img> on the page for every still, and a still for every <img>', () => {
    assert.deepEqual([...tags.keys()].sort(), [...STILLS].sort());
  });

  it(`keeps every still at ${STILL_SCALE} × the CSS size its <img> gives it`, () => {
    const offenders = STILLS.map((name) => {
      const tag = tags.get(name);
      const {width, height} = webpSize(fs.readFileSync(path.join(stillsDir, `${name}.webp`)));
      return {name, width, height, tag};
    })
      .filter(({width, height, tag}) => !tag || width !== STILL_SCALE * tag.width || height !== STILL_SCALE * tag.height)
      .map(({name, width, height, tag}) => `${name}.webp is ${width}×${height}, its <img> ${tag?.width}×${tag?.height}`);
    assert.deepEqual(offenders, [], 'run `pnpm lookbook:generate-landing-stills` and set the <img> to half the size it prints');
  });

  it('holds nothing but the stills', () => {
    const extra = fs.readdirSync(stillsDir).filter((file) => !STILLS.some((name) => file === `${name}.webp`));
    assert.deepEqual(extra, []);
  });
});

describe('stillTags', () => {
  it('reads width and height of the <img> whose src names a still', () => {
    const source = `<img src={makeUrl('images/landing/comic.webp')} width="96" height="76" alt="x" />
      <img src="other.webp" width="1" height="1" />`;
    assert.deepEqual([...stillTags(source)], [['comic', {width: 96, height: 76}]]);
  });

  it('refuses a still without a size', () => {
    assert.throws(() => stillTags(`<img src="images/landing/comic.webp" alt="x" />`), /"comic" has no width and height/);
  });
});

describe('parseStillsArgs', () => {
  it('takes every still by default', () => {
    assert.deepEqual(parseStillsArgs([]), {only: undefined, url: undefined, headed: false, timeoutMs: 30_000});
  });

  it('reads --only, --url without its trailing slash, --headed and --timeout', () => {
    assert.deepEqual(parseStillsArgs(['--only=comic, scroller', '--url=http://localhost:4321/', '--headed', '--timeout=5000']), {
      only: ['comic', 'scroller'],
      url: 'http://localhost:4321',
      headed: true,
      timeoutMs: 5000,
    });
  });

  it('refuses a still it does not know and a timeout that is no whole number', () => {
    assert.throws(() => parseStillsArgs(['--only=horde']), /no still "horde"/);
    assert.throws(() => parseStillsArgs(['--timeout=1.5']), /--timeout/);
  });
});

describe('alphaBounds', () => {
  it('answers the box of the pixels that are not clear, right and bottom exclusive', () => {
    // 4 × 3, two pixels set: (1, 0) and (2, 1)
    const alpha = Uint8Array.from([0, 9, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0]);
    assert.deepEqual(alphaBounds(alpha, 4, 3), {left: 1, top: 0, right: 3, bottom: 2});
  });

  it('answers undefined for a clear image', () => {
    assert.equal(alphaBounds(new Uint8Array(6), 3, 2), undefined);
  });

  it('refuses alpha values that do not fill the size', () => {
    assert.throws(() => alphaBounds(new Uint8Array(5), 3, 2), /5 alpha values for 3×2 pixels/);
  });
});

describe('centredBox', () => {
  it('reaches as far from the middle on both sides as the bounds do on their farther one, plus the pad', () => {
    // 200 × 100 pixels at 2 per CSS pixel: the middle at CSS (50, 25); the bounds reach 30 CSS left,
    // 10 right, 5 up and 20 down of it
    const box = centredBox({left: 40, top: 40, right: 120, bottom: 90}, 200, 100, 2, 1);
    assert.deepEqual(box, {x: 19, y: 4, width: 62, height: 42});
  });

  it('refuses an image whose middle is no whole CSS pixel', () => {
    assert.throws(() => centredBox({left: 0, top: 0, right: 1, bottom: 1}, 202, 100, 2, 0), /no whole CSS pixel/);
  });
});

describe('mostFrequent', () => {
  const a = Uint8Array.from([1]);
  const b = Uint8Array.from([2]);

  it('answers the index of the first capture of the most frequent one', () => {
    assert.equal(mostFrequent([b, a, b, a, a]), 1);
  });

  it('answers the first of a tie', () => {
    assert.equal(mostFrequent([b, a]), 0);
  });

  it('refuses no capture', () => {
    assert.throws(() => mostFrequent([]), /no capture/);
  });
});
