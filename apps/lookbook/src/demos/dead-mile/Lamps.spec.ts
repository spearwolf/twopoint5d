import {describe, expect, it} from 'vitest';
import {flickerAt, type Lamp, Lamps} from './Lamps';

const lampAt = (x: number): Lamp => ({x, y: 5, z: 0, color: '#ffffff', power: 100, reach: 20, flicker: 0});

describe('Lamps', () => {
  it('has as many lights as ever, and none of them is hidden: it goes out by its intensity', () => {
    const lamps = new Lamps();
    const count = lamps.lights.length;
    lamps.update(new Set([lampAt(3)]), 0, 0, 0);
    expect(lamps.lights).toHaveLength(count);
    expect(lamps.lights.every(({visible}) => visible)).toBe(true);
    expect(lamps.lights.filter(({intensity}) => intensity > 0)).toHaveLength(1);
    lamps.update(new Set(), 0, 0, 0);
    expect(lamps.lights.every(({intensity}) => intensity === 0)).toBe(true);
    lamps.dispose();
  });

  it('sends them to the lamps nearest to the car, and has the farthest fade before it is given up', () => {
    const lamps = new Lamps();
    lamps.update(new Set([90, 10, 50, 70, 30, 200, 110, 130].map(lampAt)), 0, 0, 0);
    expect(lamps.lights.map(({position}) => position.x)).toEqual([10, 30, 50, 70, 90, 110]);
    expect(lamps.lights[0]!.intensity).toBe(100);
    expect(lamps.lights[5]!.intensity).toBeLessThan(100);
    lamps.dispose();
  });
});

describe('flickerAt()', () => {
  it('stays between dark and full, and holds still without an amount', () => {
    const values = Array.from({length: 2000}, (_, i) => flickerAt(i * 0.017, 3, 0.8));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(Math.min(...values)).toBeLessThan(0.4);
    expect(flickerAt(12.3, 3, 0)).toBe(1);
  });
});
