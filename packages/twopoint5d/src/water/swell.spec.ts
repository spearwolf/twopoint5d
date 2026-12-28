import {Vector4} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import {heightOfWaves, setWaves, swellLeftAt, WAVE_COUNT, WAVE_REACH} from './swell.js';

const wavesOf = (windX: number, windZ: number, seconds: number, gain: number, metre: number): Vector4[] => {
  const waves = Array.from({length: WAVE_COUNT}, () => new Vector4());
  setWaves(waves, windX, windZ, seconds, gain, metre);
  return waves;
};

/** The four sines worked out by hand, for a wind along +x and a scene in metres. */
const byHand = (x: number, z: number, seconds: number): number =>
  [
    [0.15, 17, 0.075],
    [-0.55, 10.5, 0.05],
    [0.8, 6.4, 0.028],
    [-1.2, 3.9, 0.014],
  ].reduce((sum, [turn, length, height]) => {
    const k = (Math.PI * 2) / length!;
    const along = x * Math.cos(turn!) + z * Math.sin(turn!);
    return sum + height! * Math.sin(k * along - seconds * Math.sqrt(9.81 * k) * 0.55);
  }, 0);

describe('the swell', () => {
  test.each([
    [0, 0, 0],
    [3.5, -8, 0],
    [120, 44, 17.25],
    [-9, 2, 90_000.5],
  ])('is the sum of four sines at (%s, %s) after %s s', (x, z, seconds) => {
    expect(heightOfWaves(wavesOf(1, 0, seconds, 1, 1), x, z)).toBeCloseTo(byHand(x, z, seconds), 6);
  });

  test('runs with the wind: a turn of the wind turns the waves', () => {
    const along = heightOfWaves(wavesOf(1, 0, 5, 1, 1), 7, 3);
    expect(heightOfWaves(wavesOf(0, 1, 5, 1, 1), -3, 7)).toBeCloseTo(along, 9);
  });

  test('is laid out in metres: a scene of 100 units a metre has the same waves, 100 times as large', () => {
    const metres = heightOfWaves(wavesOf(0.6, 0.8, 5, 1, 1), 7, 3);
    expect(heightOfWaves(wavesOf(0.6, 0.8, 5, 1, 100), 700, 300)).toBeCloseTo(metres * 100, 6);
  });

  test('never rises above its reach, and a gain of 0 is a still pond', () => {
    const waves = wavesOf(1, 0, 3, 2, 1);
    let highest = 0;
    for (let i = 0; i < 5000; i++) highest = Math.max(highest, Math.abs(heightOfWaves(waves, i * 0.37, i * 0.21)));
    expect(highest).toBeGreaterThan(WAVE_REACH);
    expect(highest).toBeLessThanOrEqual(WAVE_REACH * 2);
    expect(heightOfWaves(wavesOf(1, 0, 3, 0, 1), 5, 5)).toBeCloseTo(0);
  });

  test('dies down between 40 and 150 metres from the eye', () => {
    expect([0, 40, 95, 150, 1000].map(swellLeftAt)).toEqual([1, 1, 0.5, 0, 0]);
  });
});
