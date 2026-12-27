import {describe, expect, it} from 'vitest';
import {type Credit, credits, creditsOfDemo, licenseOf, makerOf, ORIGINS, originLabel, pictureOf} from './credits';

const credit = (over: Partial<Credit>): Credit => ({id: 'a', title: 'A', origin: 'own', license: 'CC0-1.0', ...over});

describe('credits', () => {
  it('finds the credits of a demo', () => {
    expect(creditsOfDemo('animated-billboards').map(({id}) => id)).toEqual(['nobinger', 'blue-ground']);
  });

  it('answers none for a demo without art', () => {
    expect(creditsOfDemo('crosses')).toEqual([]);
  });

  it('has a label and at least one entry for every origin', () => {
    for (const {origin, label} of ORIGINS) {
      expect(originLabel(origin)).toBe(label);
      expect(credits.some((entry) => entry.origin === origin)).toBe(true);
    }
  });

  it('refuses a license the catalog does not know', () => {
    expect(licenseOf(credit({})).name).toBe('CC0 1.0');
    expect(() => licenseOf(credit({license: 'WTF'}))).toThrow('there is no license "WTF"');
  });

  it('says who made it, and with what', () => {
    expect(makerOf(credit({license: 'all-rights-reserved'}))).toBe('© Wolfger Schramm');
    expect(makerOf(credit({origin: 'ai', tools: ['Midjourney']}))).toBe('Midjourney; directed by Wolfger Schramm');
    expect(makerOf(credit({origin: 'other', by: 'Ada', license: 'MIT'}))).toBe('Ada');
  });

  it('shows its picture, or the card of its first demo', () => {
    expect(pictureOf(credit({image: 'public/assets/a.png', demos: ['b']}))).toBe('assets/a.png');
    expect(pictureOf(credit({demos: ['b', 'c']}))).toBe('images/demo-preview/b.webp');
    expect(pictureOf(credit({}))).toBeUndefined();
  });
});
