import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {framingShift, STILL_FRAMING} from './stackFraming.js';
import {swayAt} from './stackPose.js';

const middle = swayAt(0);

describe('the framing of the layer stack', () => {
  it('leaves a box that shows the moon in the middle pose unpanned, the desktop’s', () => {
    expect(framingShift(576, middle)).toBe(0);
    expect(framingShift(2 * STILL_FRAMING.moonReach, middle)).toBe(0);
  });

  it('pans a box a little too narrow by as much as brings the moon in', () => {
    // 412 px: the right edge of the moon's disc lands on the margin of the box
    expect(framingShift(412, middle)).toBe(STILL_FRAMING.moonReach - 206);
  });

  it('centres the span from the critter to the moon on a box too narrow for both, a 390-px phone’s', () => {
    expect(framingShift(390, middle)).toBe(STILL_FRAMING.narrowShift);
    expect(STILL_FRAMING.narrowShift).toBeLessThan(STILL_FRAMING.moonReach - 195);
    // and no narrower box pans further: the span stays centred
    expect(framingShift(360, middle)).toBe(STILL_FRAMING.narrowShift);
  });

  it('never pans less as the box narrows', () => {
    let last = 0;
    for (let width = 700; width >= 320; width -= 2) {
      const shift = framingShift(width, middle);
      expect(shift).toBeGreaterThanOrEqual(last);
      last = shift;
    }
  });

  it('pans the still of landing.css by the same numbers', () => {
    const css = readFileSync(new URL('../styles/landing.css', import.meta.url), 'utf8');
    const {moonReach, narrowShift} = STILL_FRAMING;
    expect(css).toContain(`left: calc(50% - clamp(0px, ${moonReach}px - 50%, ${narrowShift}px));`);
  });
});
