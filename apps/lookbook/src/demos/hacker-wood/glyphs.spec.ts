import {readFileSync} from 'node:fs';
import {BitmapFont} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';

const json = readFileSync(new URL('../../../public/assets/hacker-wood/glyphs.json', import.meta.url), 'utf8');

describe('glyphs.json', () => {
  it('is read by BitmapFont.parse() and holds the printable ASCII from 33 to 126', () => {
    const [font] = BitmapFont.parse(json);
    expect(font.face).toBe('hacker-wood-glyphs');
    const ids = (JSON.parse(json) as {chars: {id: number}[]}).chars.map((c) => c.id);
    expect(ids).toEqual(Array.from({length: 94}, (_, i) => 33 + i));
  });
});
