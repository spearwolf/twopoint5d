import {describe, expect, test} from 'vitest';
import {checkParticleDef, type ParticleDef} from './particleDef.js';

const S = 'new ParticleEmitter()';

const refused = (def: unknown, message: RegExp) =>
  expect(() => checkParticleDef(def, S)).toThrow(new RegExp(`^new ParticleEmitter\\(\\): ${message.source}`));

describe('checkParticleDef', () => {
  test('normalizes a def of a rate with its defaults', () => {
    const checked = checkParticleDef({rate: 12, life: 1, size: [0.1, 0.2]}, S);
    expect(checked.mode).toBe('rate');
    expect(checked.rate).toBe(12);
    expect([checked.lifeMin, checked.lifeMax]).toEqual([1, 1]);
    expect([checked.sizeMin, checked.sizeMax]).toEqual([0.1, 0.2]);
    expect(checked.grow).toBe(1);
    expect(checked.opacity).toBe(1);
    expect([checked.fadeIn, checked.fadeOut]).toEqual([0, 0]);
    expect(checked.area).toEqual([0, 0, 0]);
    expect(checked.velocity).toEqual([0, 0, 0]);
    expect(checked.spread).toEqual([0, 0, 0]);
    expect(checked.gravity).toEqual([0, 0, 0]);
    expect(checked.spin).toBe(0);
    expect(checked.tint).toEqual([1, 1, 1]);
    expect(checked.frames).toEqual([]);
    expect(checked.fps).toBe(0);
    expect(checked.splash).toBeUndefined();
  });

  test('takes puffs and a burst', () => {
    const puffs = checkParticleDef({puffs: {count: 6, every: [3.5, 4.5]}, life: 1, size: 1}, S);
    expect(puffs.mode).toBe('puffs');
    expect(puffs.count).toBe(6);
    expect([puffs.everyMin, puffs.everyMax]).toEqual([3.5, 4.5]);

    const burst = checkParticleDef({burst: {count: 40, seconds: 0.4, delay: 0.1}, life: 1, size: 1}, S);
    expect(burst.mode).toBe('burst');
    expect(burst.count).toBe(40);
    expect(burst.burstSeconds).toBe(0.4);
    expect(burst.burstDelay).toBe(0.1);

    const plain = checkParticleDef({burst: {count: 3}, life: 1, size: 1}, S);
    expect([plain.burstSeconds, plain.burstDelay]).toEqual([0, 0]);
  });

  test('turns a gravity number into a vector along +y', () => {
    expect(checkParticleDef({rate: 1, life: 1, size: 1, gravity: -0.05}, S).gravity).toEqual([0, -0.05, 0]);
    expect(checkParticleDef({rate: 1, life: 1, size: 1, gravity: [1, 2, 3]}, S).gravity).toEqual([1, 2, 3]);
  });

  test('spells the ramp out into t, r, g, b, intensity per stop', () => {
    const checked = checkParticleDef(
      {
        rate: 1,
        life: 1,
        size: 1,
        emission: [
          [0, '#ff8000', 4],
          [1, '#000', 0],
        ],
      },
      S,
    );
    expect(Array.from(checked.emission)).toEqual([0, 1, 0x80 / 255, 0, 4, 1, 0, 0, 0, 0]);
    expect(checkParticleDef({rate: 1, life: 1, size: 1}, S).emission).toHaveLength(0);
  });

  test('reads a tint of six and of three hex digits', () => {
    expect(checkParticleDef({rate: 1, life: 1, size: 1, tint: '#dfe8ff'}, S).tint).toEqual([0xdf / 255, 0xe8 / 255, 1]);
    expect(checkParticleDef({rate: 1, life: 1, size: 1, tint: '#fff'}, S).tint).toEqual([1, 1, 1]);
    expect(checkParticleDef({rate: 1, life: 1, size: 1, tint: '#F80'}, S).tint).toEqual([1, 0x88 / 255, 0]);
  });

  test('lists the frames of `frame` and of `frames`', () => {
    expect(checkParticleDef({rate: 1, life: 1, size: 1, frame: 'puff'}, S).frames).toEqual(['puff']);
    const animated = checkParticleDef({rate: 1, life: 1, size: 1, frames: ['a', 'b'], fps: 8}, S);
    expect(animated.frames).toEqual(['a', 'b']);
    expect(animated.fps).toBe(8);
  });

  test('normalizes a splash', () => {
    const checked = checkParticleDef(
      {rate: 1, life: 1, size: 1, gravity: -1, splash: {drop: 1.2, count: 3, size: [0.01, 0.02], life: 0.5, speed: 0.8}},
      S,
    );
    expect(checked.splash).toEqual({
      drop: 1.2,
      count: 3,
      sizeMin: 0.01,
      sizeMax: 0.02,
      lifeMin: 0.5,
      lifeMax: 0.5,
      speed: 0.8,
      frame: undefined,
    });
  });

  test('keeps a frozen copy, not the def handed in', () => {
    const velocity: [number, number, number] = [0, 1, 0];
    const def: ParticleDef = {rate: 1, life: [1, 2], size: 1, velocity};
    const checked = checkParticleDef(def, S);
    expect(checked.def).not.toBe(def);
    expect(checked.def).toEqual(def);
    expect(Object.isFrozen(checked.def)).toBe(true);
    expect(Object.isFrozen(checked.def.velocity)).toBe(true);
    velocity[1] = 5;
    expect(checked.def.velocity).toEqual([0, 1, 0]);
    expect(checked.velocity).toEqual([0, 1, 0]);
  });

  describe('refuses', () => {
    test('a def that is no object', () => {
      refused(null, /a def must be an object/);
      refused([1], /a def must be an object/);
    });
    test('a def without a way to emit, or with two', () => {
      refused({life: 1, size: 1}, /a def must name one of rate, puffs, burst/);
      refused({rate: 1, burst: {count: 1}, life: 1, size: 1}, /a def must name one of rate, puffs, burst, not rate and burst/);
    });
    test('a key no field has', () => {
      refused({rate: 1, life: 1, size: 1, colour: 'x'}, /a def has no field "colour"/);
      refused({puffs: {count: 1, every: 1, often: 2}, life: 1, size: 1}, /puffs has no field "often"/);
    });
    test('fields out of their range', () => {
      refused({rate: 0, life: 1, size: 1}, /rate must be a finite number above 0, got 0/);
      refused({rate: 1, life: 0, size: 1}, /life must be a finite number above 0, got 0/);
      refused({rate: 1, life: 1, size: [0.2, 0.1]}, /size must be a range whose min is at most its max, got \[0\.2, 0\.1\]/);
      refused({rate: 1, life: 1, size: [0.1]}, /size must be a finite number or a pair/);
      refused({rate: 1, life: 1, size: 1, grow: -1}, /grow must be a finite number of 0 or more, got -1/);
      refused({rate: 1, life: 1, size: 1, opacity: 1.5}, /opacity must be a finite number from 0 to 1, got 1\.5/);
      refused(
        {rate: 1, life: 1, size: 1, fade: [0.6, 0.5]},
        /fade must be two shares from 0 to 1 that add up to 1 at most, got \[0\.6, 0\.5\]/,
      );
      refused({rate: 1, life: 1, size: 1, area: [1, 2]}, /area must be three finite numbers, got \[1, 2\]/);
      refused({rate: 1, life: 1, size: 1, gravity: 'down'}, /gravity must be a finite number or three of them, got "down"/);
      refused({rate: 1, life: 1, size: 1, spin: -1}, /spin must be a finite number of 0 or more, got -1/);
      refused({puffs: {count: 1.5, every: 1}, life: 1, size: 1}, /puffs\.count must be a whole number of 1 or more, got 1\.5/);
      refused({puffs: {count: 1, every: 0}, life: 1, size: 1}, /puffs\.every must be a finite number above 0, got 0/);
      refused({burst: {count: 3, seconds: -1}, life: 1, size: 1}, /burst\.seconds must be a finite number of 0 or more, got -1/);
      refused(
        {burst: {count: 3, delay: Number.NaN}, life: 1, size: 1},
        /burst\.delay must be a finite number of 0 or more, got NaN/,
      );
    });
    test('frames that do not go together', () => {
      refused({rate: 1, life: 1, size: 1, fps: 10}, /fps needs frames/);
      refused({rate: 1, life: 1, size: 1, frame: 'a', frames: ['b']}, /frame and frames do not go together/);
      refused({rate: 1, life: 1, size: 1, frames: []}, /frames must be a list of one frame name or more, got \[\]/);
      refused({rate: 1, life: 1, size: 1, frame: 3}, /frame must be a string, got 3/);
    });
    test('a tint that is no hex colour', () => {
      refused({rate: 1, life: 1, size: 1, tint: 'blue'}, /tint must be "#rgb" or "#rrggbb", got "blue"/);
    });
    test('an emission ramp it cannot take', () => {
      const base = {rate: 1, life: 1, size: 1};
      refused({...base, emission: []}, /emission must be a list of one stop or more, got \[\]/);
      refused({...base, emission: 'red'}, /emission must be a list of one stop or more, got "red"/);
      refused({...base, emission: [[0, '#fff']]}, /emission\[0\] must be \[t, color, intensity\], got \[0, "#fff"\]/);
      refused({...base, emission: [[1.5, '#fff', 1]]}, /emission\[0\]\.t must be a finite number from 0 to 1, got 1\.5/);
      refused({...base, emission: [[-0.1, '#fff', 1]]}, /emission\[0\]\.t must be a finite number from 0 to 1, got -0\.1/);
      refused(
        {
          ...base,
          emission: [
            [0.5, '#fff', 1],
            [0.25, '#fff', 1],
          ],
        },
        /emission\[1\]\.t must be at least the t before it \(0\.5\), got 0\.25/,
      );
      refused({...base, emission: [[0, 'blue', 1]]}, /emission\[0\] color must be "#rgb" or "#rrggbb", got "blue"/);
      refused({...base, emission: [[0, '#fff', -1]]}, /emission\[0\]\.intensity must be a finite number of 0 or more, got -1/);
      refused(
        {...base, emission: [[0, '#fff', Number.POSITIVE_INFINITY]]},
        /emission\[0\]\.intensity must be a finite number of 0 or more, got Infinity/,
      );
    });
    test('a splash without a gravity', () => {
      const splash = {drop: 1, count: 1, size: 1, life: 1, speed: 1};
      refused({rate: 1, life: 1, size: 1, splash}, /splash needs a gravity other than 0/);
      refused({rate: 1, life: 1, size: 1, gravity: 0, splash}, /splash needs a gravity other than 0/);
      refused(
        {rate: 1, life: 1, size: 1, gravity: -1, splash: {...splash, drop: 0}},
        /splash\.drop must be a finite number above 0, got 0/,
      );
      refused(
        {rate: 1, life: 1, size: 1, gravity: -1, splash: {...splash, speed: -1}},
        /splash\.speed must be a finite number of 0 or more, got -1/,
      );
    });
  });
});
