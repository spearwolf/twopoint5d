import {Vector3} from 'three/webgpu';
import {describe, expect, it} from 'vitest';
import {clampHeight, duskAt, HIGHEST, hourAt, LOWEST, shadowOf, TIMES, towards} from './sun';

describe('the sun of long-shadows', () => {
  it('points towards itself, of length 1', () => {
    const at = towards({height: 30, way: 90}, new Vector3());
    expect(at.length()).toBeCloseTo(1);
    expect(at.y).toBeCloseTo(0.5);
    expect(at.x).toBeCloseTo(0);
    expect(at.z).toBeGreaterThan(0);
  });

  it('stays above the horizon and off the zenith', () => {
    expect(clampHeight(-20)).toBe(LOWEST);
    expect(clampHeight(90)).toBe(HIGHEST);
    expect(clampHeight(40)).toBe(40);
  });

  it('throws a shadow as long as the pole at 45 degrees, and eleven times as long at the last glow', () => {
    expect(shadowOf(45)).toBeCloseTo(1);
    expect(shadowOf(LOWEST)).toBeCloseTo(11.43, 2);
  });

  it('turns to dusk as it sinks', () => {
    expect(duskAt(HIGHEST)).toBe(0);
    expect(duskAt(LOWEST)).toBe(1);
  });

  it('has a clock that runs on as it sinks', () => {
    expect(hourAt(HIGHEST)).toBe('12:00');
    expect(hourAt(LOWEST)).toBe('20:15');
    const heights = TIMES.map(({height}) => height);
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
  });
});
