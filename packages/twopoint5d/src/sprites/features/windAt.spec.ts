import {describe, expect, it} from 'vitest';
import {windAt} from './windAt.js';

describe('windAt', () => {
  // the numbers are those of apps/lookbook/src/demos/gale-wood/wind.ts (BREEZE, STORM and its windAt())
  it('matches the trees of gale-wood/wind.ts at 0, 0.5 and 1', () => {
    expect(windAt(0)).toEqual({amplitude: 0.2, frequency: 0.05, speed: 0.15, strength: 0, eased: 0});
    expect(windAt(1)).toEqual({amplitude: 1.4, frequency: 0.12, speed: 0.6, strength: 1, eased: 1});
    const mid = windAt(0.5);
    expect(mid.amplitude).toBeCloseTo(0.8, 12);
    expect(mid.frequency).toBeCloseTo(0.085, 12);
    expect(mid.speed).toBeCloseTo(0.375, 12);
    expect(mid.strength).toBeCloseTo(0.5, 12);
    expect(mid.eased).toBe(0.25);
  });

  it('matches the grass of gale-wood/wind.ts at 0, 0.5 and 1', () => {
    const grass = {amplitude: [0.08, 0.5]} as const;
    expect(windAt(0, grass).amplitude).toBe(0.08);
    expect(windAt(1, grass).amplitude).toBe(0.5);
    expect(windAt(0.5, grass).amplitude).toBeCloseTo(0.29, 12);
    for (const s of [0, 0.5, 1]) {
      expect(windAt(s, grass).frequency).toBe(windAt(s).frequency);
      expect(windAt(s, grass).speed).toBe(windAt(s).speed);
    }
  });

  it('matches the leaves of gale-wood/wind.ts at 0, 0.5 and 1', () => {
    const rate = (s: number) => 0.15 + (70 - 0.15) * windAt(s).eased;
    expect(rate(0)).toBe(0.15);
    expect(rate(0.5)).toBeCloseTo(17.6125, 10);
    expect(rate(1)).toBeCloseTo(70, 10);
    const leafSpeed = (s: number) => 0.5 + 4.5 * windAt(s).strength;
    expect(leafSpeed(0)).toBe(0.5);
    expect(leafSpeed(0.5)).toBeCloseTo(2.75, 12);
    expect(leafSpeed(1)).toBeCloseTo(5, 12);
  });

  it('rises monotonically', () => {
    let before = windAt(0);
    for (let step = 1; step <= 10; step++) {
      const now = windAt(step / 10);
      for (const key of ['amplitude', 'frequency', 'speed', 'strength', 'eased'] as const) {
        expect(now[key]).toBeGreaterThanOrEqual(before[key]);
      }
      before = now;
    }
  });

  it('clamps a strength beyond 0 and 1', () => {
    expect(windAt(-3)).toEqual(windAt(0));
    expect(windAt(7)).toEqual(windAt(1));
    expect(windAt(-0.0001).strength).toBe(0);
    expect(windAt(1.0001).strength).toBe(1);
  });

  it('refuses a strength that is not a finite number', () => {
    for (const bad of [NaN, Infinity, -Infinity, '0.5', undefined]) {
      expect(() => windAt(bad as never)).toThrow(RangeError);
      expect(() => windAt(bad as never)).toThrow(/^windAt\(\): strength must be a finite number, got /);
    }
    expect(() => windAt('0.5' as never)).toThrow(/got "0.5"$/);
  });

  it('takes a falling range and an equal range as they are', () => {
    expect(windAt(0.5, {speed: [1.4, 0.2]}).speed).toBeCloseTo(0.8, 12);
    expect(windAt(1, {speed: [1.4, 0.2]}).speed).toBe(0.2);
    for (const s of [0, 0.3, 1]) expect(windAt(s, {frequency: [0.5, 0.5]}).frequency).toBe(0.5);
    expect(windAt(1, {speed: [-0.2, -0.6]}).speed).toBe(-0.6);
  });

  it('refuses a range that is no pair', () => {
    const cases: [string, unknown, string][] = [
      ['amplitude', [1], '[1]'],
      ['amplitude', [1, 2, 3], '[1, 2, 3]'],
      ['amplitude', 'x', '"x"'],
      ['frequency', {0: 1, 1: 2}, '{"0": 1, "1": 2}'],
      ['speed', null, 'null'],
    ];
    for (const [key, value, shown] of cases) {
      const call = () => windAt(0.5, {[key]: value} as never);
      expect(call).toThrow(TypeError);
      expect(call).toThrow(new RegExp(`^windAt\\(\\): ${key} must be a pair \\[breeze, storm\\] of numbers, got `));
      expect(call).toThrow(new RegExp(`got ${shown.replace(/[[\]{}()]/g, '\\$&')}$`));
    }
    expect(() => windAt(0.5, {amplitude: undefined})).not.toThrow();
    expect(windAt(0.5, {amplitude: undefined})).toEqual(windAt(0.5));
  });

  it('refuses a range with a non-finite end', () => {
    expect(() => windAt(0.5, {amplitude: [0, NaN]})).toThrow(RangeError);
    expect(() => windAt(0.5, {amplitude: [0, NaN]})).toThrow(/^windAt\(\): amplitude\[1\] must be a finite number, got NaN/);
    expect(() => windAt(0.5, {speed: [Infinity, 1]})).toThrow(/^windAt\(\): speed\[0\] must be a finite number, got Infinity/);
    expect(() => windAt(0.5, {frequency: ['1', 2] as never})).toThrow(
      /^windAt\(\): frequency\[0\] must be a finite number, got "1"/,
    );
  });

  it('refuses options that are no object and keys it does not know', () => {
    expect(() => windAt(0.5, null as never)).toThrow(TypeError);
    expect(() => windAt(0.5, null as never)).toThrow(/^windAt\(\): options must be an object/);
    expect(() => windAt(0.5, 5 as never)).toThrow(/^windAt\(\): options must be an object/);
    expect(() => windAt(0.5, {ampltude: [0, 1]} as never)).toThrow(TypeError);
    expect(() => windAt(0.5, {ampltude: [0, 1]} as never)).toThrow(
      /^windAt\(\): unknown option "ampltude" — the options are "amplitude", "frequency" and "speed"/,
    );
  });

  it('answers a fresh object each call', () => {
    expect(windAt(0.5)).not.toBe(windAt(0.5));
    windAt(0.5).amplitude = 99;
    expect(windAt(0.5).amplitude).toBeCloseTo(0.8, 12);
  });
});
