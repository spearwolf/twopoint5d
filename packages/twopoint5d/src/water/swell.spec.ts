import {Vector4} from 'three/webgpu';
import {describe, expect, test} from 'vitest';
import {FADES, heightOfWaves, setWaves, WAVE_COUNT, WAVE_REACH} from './swell.js';
import {halfLine} from './waterSheet.js';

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
    expect(heightOfWaves(wavesOf(1, 0, seconds, 1, 1), x, z, 0)).toBeCloseTo(byHand(x, z, seconds), 6);
  });

  test('runs with the wind: a turn of the wind turns the waves', () => {
    const along = heightOfWaves(wavesOf(1, 0, 5, 1, 1), 7, 3, 0);
    expect(heightOfWaves(wavesOf(0, 1, 5, 1, 1), -3, 7, 0)).toBeCloseTo(along, 9);
  });

  test('is laid out in metres: a scene of 100 units a metre has the same waves, 100 times as large', () => {
    const metres = heightOfWaves(wavesOf(0.6, 0.8, 5, 1, 1), 7, 3, 0);
    expect(heightOfWaves(wavesOf(0.6, 0.8, 5, 1, 100), 700, 300, 0)).toBeCloseTo(metres * 100, 6);
  });

  test('never rises above its reach, and a gain of 0 is a still pond', () => {
    const waves = wavesOf(1, 0, 3, 2, 1);
    let highest = 0;
    for (let i = 0; i < 5000; i++) highest = Math.max(highest, Math.abs(heightOfWaves(waves, i * 0.37, i * 0.21, 0)));
    expect(highest).toBeGreaterThan(WAVE_REACH);
    expect(highest).toBeLessThanOrEqual(WAVE_REACH * 2);
    expect(heightOfWaves(wavesOf(1, 0, 3, 0, 1), 5, 5, 0)).toBeCloseTo(0);
  });

  test('is whole near the eye and gone far off, the short waves before the long ones', () => {
    const waves = wavesOf(1, 0, 3, 1, 1);
    expect(heightOfWaves(waves, 5, 5, 40)).toBe(heightOfWaves(waves, 5, 5, 0));
    expect(Math.abs(heightOfWaves(waves, 5, 5, 150))).toBe(0);
    const gone = FADES.map(([none]) => none);
    expect(gone).toEqual([...gone].sort((a, b) => b - a));
  });

  test('the drawn sheet keeps to the height the page is told, out to 150 metres in a storm', () => {
    // a swell of 6 in a wind of 0.9, whose waves add up to 1.6 metres
    const waves = wavesOf(0.4, 0.9165, 21, 6 * (0.25 + 1.5 * 0.9), 1);
    const half = halfLine();
    const line = [
      ...half
        .slice(1)
        .reverse()
        .map((at) => -at),
      ...half,
    ].filter((at) => Math.abs(at) < 160);
    const eye = 4;
    const heightAt = (x: number, z: number): number => heightOfWaves(waves, x, z, Math.hypot(x, eye, z));
    let worst = 0;
    for (let j = 0; j + 1 < line.length; j++) {
      for (let i = 0; i + 1 < line.length; i++) {
        const [x0, x1, z0, z1] = [line[i]!, line[i + 1]!, line[j]!, line[j + 1]!];
        const [a, b, c, d] = [heightAt(x0, z0), heightAt(x1, z0), heightAt(x0, z1), heightAt(x1, z1)];
        // the middle of each side and of the diagonal, along which a cell is cut in two, and of both triangles
        for (const [u, v, drawn] of [
          [0.5, 0, (a + b) / 2],
          [0, 0.5, (a + c) / 2],
          [0.5, 0.5, (b + c) / 2],
          [1 / 3, 1 / 3, (a + b + c) / 3],
          [2 / 3, 2 / 3, (b + c + d) / 3],
        ] as const) {
          worst = Math.max(worst, Math.abs(drawn - heightAt(x0 + (x1 - x0) * u, z0 + (z1 - z0) * v)));
        }
      }
    }
    expect(worst).toBeGreaterThan(0);
    expect(worst, `${worst.toFixed(3)} m`).toBeLessThan(0.1);
  });
});
