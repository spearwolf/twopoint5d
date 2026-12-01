import {readFileSync} from 'node:fs';
import {BitmapFont, layoutText} from '@spearwolf/twopoint5d';
import {describe, expect, it} from 'vitest';
import {
  critterInset,
  glyphColors,
  loopCopies,
  loopPeriod,
  SCROLLER_COLORS,
  SCROLLER_TEXT,
  waveAmplitude,
} from './scrollerText.js';

const [font] = BitmapFont.parse(readFileSync(new URL('../../public/assets/landing/landing-8.fnt', import.meta.url), 'utf8'));

const {letter, arrow, highlight} = SCROLLER_COLORS;

describe('the colours of the glyphs of the scroller', () => {
  it('gives every glyph writeText() draws one colour, in reading order', () => {
    expect(glyphColors(SCROLLER_TEXT)).toHaveLength(layoutText(font!, SCROLLER_TEXT).glyphs.length);
  });

  it('paints the arrows pink, 3D SPACE green and the rest off-white, as the boards do', () => {
    expect(glyphColors(SCROLLER_TEXT)).toEqual([
      ...[letter, letter, letter, letter, letter], // 2D ART
      arrow,
      ...[highlight, highlight, highlight, highlight, highlight, highlight, highlight], // 3D SPACE
      arrow,
      ...[letter, letter, letter, letter, letter, letter, letter, letter], // THREE.JS
      arrow,
      ...[letter, letter, letter, letter, letter, letter, letter, letter, letter, letter], // NO PIPELINE
      arrow,
    ]);
  });

  it('paints every copy of a repeated text alike', () => {
    const once = glyphColors(SCROLLER_TEXT);
    expect(glyphColors(SCROLLER_TEXT.repeat(3))).toEqual([...once, ...once, ...once]);
  });
});

describe('the loop of the scroller', () => {
  it('repeats the text every advance of landing-8, the trailing space included', () => {
    expect(loopPeriod(font!, SCROLLER_TEXT)).toBe(Array.from(SCROLLER_TEXT).length * 8);
  });

  it('refuses a text without a glyph', () => {
    expect(() => loopPeriod(font!, '   ')).toThrow('loopPeriod: the text draws no glyph');
  });

  it('holds as many copies as cover the view and a margin on either side', () => {
    expect(loopCopies(235, 360, 16)).toBe(1);
    expect(loopCopies(780, 360, 16)).toBe(3);
    expect(loopCopies(328, 360, 16)).toBe(1);
    expect(loopCopies(329, 360, 16)).toBe(2);
  });

  it('holds at least one copy', () => {
    expect(loopCopies(0, 360, 0)).toBe(1);
  });
});

describe('the wave of the scroller', () => {
  it('swings as high as the boards on the bands of the phone and the desktop', () => {
    expect(waveAmplitude(42)).toBeCloseTo(7.56, 10);
    expect(waveAmplitude(60)).toBeCloseTo(10.8, 10);
  });

  it('keeps every glyph inside a low band', () => {
    expect(waveAmplitude(16)).toBe(2);
    expect(waveAmplitude(8)).toBe(0);
  });
});

describe('the place of the critter on the band', () => {
  it('stands 45 pixels from the right edge on a phone and 100 on the desktop', () => {
    expect(critterInset(195)).toBe(45);
    expect(critterInset(500)).toBe(70);
    expect(critterInset(720)).toBe(100);
  });
});
