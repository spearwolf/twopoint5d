// The text of the scroller band on the landing page (docs/superpowers/specs/2026-12-01-landing-page-design.md,
// §3.2): its words, the colour of each glyph as boards D and E paint them, and the measures of its
// loop, its wave and the place of the critter on the band. Lengths are in pixels of the art.
import {type BitmapFont, layoutText} from '@spearwolf/twopoint5d';

/**
 * The words of the scroller, written once and scrolled endlessly. The trailing space belongs to it:
 * the outline of the `→` of landing-8 spills a pixel into the next cell, and the space keeps the
 * next copy's `2` clear of it.
 */
export const SCROLLER_TEXT = '2D ART → 3D SPACE → THREE.JS → NO PIPELINE → ';

/** The colours of the boards: off-white letters, pink arrows and the green of `3D SPACE`. */
export const SCROLLER_COLORS = {letter: '#f5f5f0', arrow: '#ff3d8b', highlight: '#b6ff3b'} as const;

const ARROW = '→';
const HIGHLIGHT = Array.from('3D SPACE');

// the wave as high as boards D and E swing it: ±15 CSS px on the 84-px band, ±22 on the 120-px one
const AMPLITUDE_SHARE = 0.18;
// how far a glyph of landing-8 reaches from the middle of its capitals, outline included: four and a
// half pixels up, five and a half down (the line box of the font runs from the outline in row −1 to
// row 8), and half a pixel to spare
const GLYPH_REACH = 6;

/**
 * The colour of every glyph `writeText()` draws of `text`, in reading order: one per char that is
 * no space — a space yields no sprite. Arrows are pink, the chars of each `3D SPACE` green (its
 * inner space draws nothing), the rest off-white.
 */
export function glyphColors(text: string): string[] {
  const chars = Array.from(text);
  const highlighted = new Array<boolean>(chars.length).fill(false);
  for (let at = 0; at + HIGHLIGHT.length <= chars.length; at++) {
    if (HIGHLIGHT.every((char, i) => chars[at + i] === char)) highlighted.fill(true, at, at + HIGHLIGHT.length);
  }
  const colors: string[] = [];
  chars.forEach((char, i) => {
    if (char === ' ') return;
    colors.push(char === ARROW ? SCROLLER_COLORS.arrow : highlighted[i] ? SCROLLER_COLORS.highlight : SCROLLER_COLORS.letter);
  });
  return colors;
}

/**
 * The period of `text` scrolled in a loop: how far a copy written right behind it starts after it —
 * every advance of the font, the trailing space included, which the width of the text itself
 * leaves out.
 */
export function loopPeriod(font: BitmapFont, text: string): number {
  const once = layoutText(font, text).glyphs.length;
  if (once === 0) throw new Error('loopPeriod: the text draws no glyph, so it has no period');
  const twice = layoutText(font, text + text).glyphs;
  return twice[once]!.x - twice[0]!.x;
}

/**
 * How many copies of a text with the period `period` the loop holds on a view `viewWidth` wide: as
 * many as cover the view and `margin` on either side of it, where a glyph leaves on the left and
 * comes back on the right unseen. At least one.
 */
export function loopCopies(viewWidth: number, period: number, margin: number): number {
  return Math.max(1, Math.ceil((viewWidth + 2 * margin) / period));
}

/**
 * The amplitude of the wave on a band `bandHeight` high, the line centred on it: as high as the
 * boards swing it, and never so high that a glyph leaves the band.
 */
export function waveAmplitude(bandHeight: number): number {
  return Math.max(0, Math.min(bandHeight * AMPLITUDE_SHARE, bandHeight / 2 - GLYPH_REACH));
}

/**
 * How far left of the right edge of the visible band, `visibleWidth` wide, the middle of the critter
 * stands, in whole pixels: 45 on a phone (90 CSS px on board D) up to 100 on the desktop (200 CSS px
 * on board E).
 */
export function critterInset(visibleWidth: number): number {
  return Math.round(Math.min(100, Math.max(45, visibleWidth * 0.14)));
}
