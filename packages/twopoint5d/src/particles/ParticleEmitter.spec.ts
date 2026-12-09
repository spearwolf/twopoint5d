import {Group, Object3D, Texture} from 'three/webgpu';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {capacityOf} from './capacityOf.js';
import {ParticleEmitter, type ParticleEmitterOptions} from './ParticleEmitter.js';
import type {ParticleDef} from './particleDef.js';

/** A small linear congruential generator: the same seed, the same sequence. */
export const seeded = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const make = (def: ParticleDef, options: Partial<ParticleEmitterOptions> = {}) =>
  new ParticleEmitter(def, {texture: new Texture(), random: seeded(1), ...options});

/** The value of `component` of the attribute `name` in the slot `slot` of the mesh. */
export const read = (emitter: ParticleEmitter, name: string, slot: number, component = 0): number => {
  const buffer = emitter.mesh.spritePool!.buffer;
  const layout = buffer.bufferAttributes.get(name)!;
  const record = buffer.buffers.get(layout.bufferName)!;
  return record.typedArray![slot * record.itemSize + layout.offset + component]!;
};

const steps = (emitter: ParticleEmitter, count: number, seconds: number) => {
  for (let i = 0; i < count; i++) emitter.step(seconds);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ParticleEmitter', () => {
  describe('construction', () => {
    test('owns one mesh as its only child, sized by capacityOf()', () => {
      const def: ParticleDef = {rate: 12, life: [1.2, 1.8], size: 1};
      const emitter = make(def);
      expect(emitter.children).toEqual([emitter.mesh]);
      expect(emitter.mesh.frustumCulled).toBe(false);
      expect(emitter.capacity).toBe(capacityOf(def));
      expect(emitter.mesh.spritePool!.capacity).toBe(emitter.capacity);
      expect(emitter.alive).toBe(0);
      expect(emitter.busy).toBe(false);
      expect(emitter.mesh.material!.transparent).toBe(true);
      expect(emitter.mesh.material!.depthWrite).toBe(false);
    });

    test('takes a capacity of its own', () => {
      expect(make({rate: 12, life: 1, size: 1}, {capacity: 5}).capacity).toBe(5);
    });

    test('keeps a frozen copy of the def', () => {
      const def: ParticleDef = {rate: 1, life: 1, size: 1};
      const emitter = make(def);
      expect(emitter.def).toEqual(def);
      expect(emitter.def).not.toBe(def);
      expect(Object.isFrozen(emitter.def)).toBe(true);
    });
  });

  describe('a rate', () => {
    test('carries the fraction of a step over, whatever the size of the step', () => {
      const fine = make({rate: 2.5, life: 10, size: 1});
      fine.hold(true);
      steps(fine, 4, 0.1);
      expect(fine.alive).toBe(1);
      steps(fine, 16, 0.1);
      expect(fine.alive).toBe(5);

      const coarse = make({rate: 2.5, life: 10, size: 1});
      coarse.hold(true);
      steps(coarse, 8, 0.25);
      expect(coarse.alive).toBe(5);
    });

    test('emits nothing while not held, and nothing before the first hold', () => {
      const emitter = make({rate: 10, life: 10, size: 1});
      steps(emitter, 10, 0.1);
      expect(emitter.alive).toBe(0);
      emitter.hold(true);
      steps(emitter, 10, 0.1);
      const born = emitter.alive;
      expect(born).toBe(10);
      emitter.hold(false);
      steps(emitter, 10, 0.1);
      expect(emitter.alive).toBe(born);
    });

    test('a step of 0 births nothing and moves nothing', () => {
      const emitter = make({rate: 10, life: 10, size: 1, velocity: [1, 0, 0]});
      emitter.hold(true);
      steps(emitter, 3, 0.1);
      const count = emitter.alive;
      const x = read(emitter, 'instancePosition', 0);
      expect(emitter.step(0)).toBe('steady');
      expect(emitter.alive).toBe(count);
      expect(read(emitter, 'instancePosition', 0)).toBe(x);
    });

    test('a huge step births no more than the capacity, and no particle older than its life', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const emitter = make({rate: 50, life: 1, size: 1});
      emitter.hold(true);
      emitter.step(100);
      expect(emitter.alive).toBeGreaterThan(0);
      expect(emitter.alive).toBeLessThanOrEqual(emitter.capacity);
      expect(warn).not.toHaveBeenCalled();
    });

    test('drops a birth that finds no room, and says so once', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const emitter = make({rate: 50, life: 10, size: 1}, {capacity: 5, name: 'steam'});
      emitter.hold(true);
      emitter.step(1);
      emitter.step(1);
      expect(emitter.alive).toBe(5);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toMatch(/^ParticleEmitter "steam": .*capacity of 5.*option capacity/);
    });
  });

  describe('puffs', () => {
    test('a puff when held, the next after an interval, none when let go', () => {
      const emitter = make({puffs: {count: 3, every: 1}, life: 10, size: 1});
      emitter.hold(true);
      emitter.step(0.5);
      expect(emitter.alive).toBe(3);
      emitter.step(0.4);
      expect(emitter.alive).toBe(3);
      emitter.step(0.1);
      expect(emitter.alive).toBe(6);
      emitter.hold(false);
      steps(emitter, 30, 0.1);
      expect(emitter.alive).toBe(6);
    });
  });

  describe('a burst', () => {
    const def: ParticleDef = {burst: {count: 4}, life: 10, size: 1};

    test('fires on a rising edge of the hold, not on its first report', () => {
      const emitter = make(def);
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(0);
      emitter.hold(false);
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(4);
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(4);
    });

    test('fires on fire(), whatever the hold', () => {
      const emitter = make(def);
      emitter.fire();
      emitter.step(0.1);
      expect(emitter.alive).toBe(4);
    });

    test('spreads its births over its seconds, after its delay', () => {
      const spread = make({burst: {count: 10, seconds: 1}, life: 10, size: 1});
      spread.fire();
      steps(spread, 5, 0.1);
      expect(spread.alive).toBe(5);

      const delayed = make({burst: {count: 3, delay: 0.2}, life: 10, size: 1});
      delayed.fire();
      delayed.step(0.15);
      expect(delayed.alive).toBe(0);
      expect(delayed.busy).toBe(true);
      delayed.step(0.1);
      expect(delayed.alive).toBe(3);
    });
  });

  describe('a life', () => {
    test('step() answers steady while alive, true as the last goes, then false', () => {
      const emitter = make({burst: {count: 2}, life: 1, size: 1});
      expect(emitter.step(0.1)).toBe(false);
      emitter.fire();
      expect(emitter.step(0.5)).toBe('steady');
      expect(emitter.busy).toBe(true);
      expect(emitter.step(0.6)).toBe(true);
      expect(emitter.alive).toBe(0);
      expect(emitter.busy).toBe(false);
      expect(emitter.step(0.1)).toBe(false);
    });

    test('clearParticles() takes every particle, and the next step draws once more', () => {
      const emitter = make({burst: {count: 2}, life: 10, size: 1});
      emitter.fire();
      emitter.step(0.1);
      emitter.clearParticles();
      expect(emitter.alive).toBe(0);
      expect(emitter.step(0.1)).toBe(true);
      expect(emitter.step(0.1)).toBe(false);
    });

    test('busy while held with a rate, before anything is born', () => {
      const emitter = make({rate: 1, life: 1, size: 1});
      emitter.hold(true);
      expect(emitter.busy).toBe(true);
      emitter.hold(false);
      expect(emitter.busy).toBe(false);
    });
  });

  describe('share', () => {
    test('thins a rate', () => {
      const emitter = make({rate: 10, life: 10, size: 1});
      emitter.share = 0.5;
      emitter.hold(true);
      steps(emitter, 20, 0.1);
      expect(emitter.alive).toBeGreaterThanOrEqual(9);
      expect(emitter.alive).toBeLessThanOrEqual(11);
    });

    test('thins a count, never to none', () => {
      const emitter = make({puffs: {count: 3, every: 1}, life: 10, size: 1});
      emitter.share = 0.1;
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(1);
    });

    test('a change leaves the time of the next puff alone', () => {
      const emitter = make({puffs: {count: 2, every: 1}, life: 10, size: 1});
      emitter.hold(true);
      emitter.step(0.5);
      emitter.share = 0.5;
      emitter.step(0.4);
      expect(emitter.alive).toBe(2);
      emitter.step(0.1);
      expect(emitter.alive).toBe(3);
    });

    test('refuses 0 and 1.5 and keeps what it had', () => {
      const emitter = make({rate: 1, life: 1, size: 1});
      emitter.share = 0.5;
      expect(() => {
        emitter.share = 0;
      }).toThrow(/^ParticleEmitter: share must be a finite number above 0 and at most 1, got 0/);
      expect(() => {
        emitter.share = 1.5;
      }).toThrow(/got 1\.5/);
      expect(emitter.share).toBe(0.5);
    });
  });

  describe('the look', () => {
    test('moves by velocity and gravity, exactly for any step', () => {
      const emitter = make({rate: 1, life: 10, size: 1, velocity: [1, 0, 0], gravity: -2});
      emitter.hold(true);
      emitter.step(1); // the first birth falls at the end of this step
      steps(emitter, 4, 0.25);
      expect(read(emitter, 'instancePosition', 0, 0)).toBeCloseTo(1, 6);
      expect(read(emitter, 'instancePosition', 0, 1)).toBeCloseTo(-1, 6);
    });

    test('grows over the life and fades in and out', () => {
      const emitter = make({burst: {count: 1}, life: 2, size: 0.5, grow: 3, opacity: 0.8, fade: [0.5, 0.5]});
      emitter.fire();
      emitter.step(0.5);
      expect(read(emitter, 'fade', 0)).toBeCloseTo(0.4, 6);
      emitter.step(0.5);
      expect(read(emitter, 'quadSize', 0, 1)).toBeCloseTo(1, 6);
      expect(read(emitter, 'quadSize', 0, 0)).toBeCloseTo(1, 6);
      expect(read(emitter, 'fade', 0)).toBeCloseTo(0.8, 6);
    });

    test('tints every particle, and shows the whole texture without an atlas', () => {
      const emitter = make({burst: {count: 1}, life: 1, size: 1, tint: '#ff0000'});
      emitter.fire();
      emitter.step(0.1);
      expect([0, 1, 2, 3].map((c) => read(emitter, 'color', 0, c))).toEqual([1, 0, 0, 1]);
      expect([0, 1, 2, 3].map((c) => read(emitter, 'texCoords', 0, c))).toEqual([0, 0, 1, 1]);
    });

    test('the pool holds as many sprites as there are particles', () => {
      const emitter = make({rate: 10, life: 0.5, size: 1});
      emitter.hold(true);
      for (let i = 0; i < 20; i++) {
        emitter.step(0.1);
        expect(emitter.mesh.spritePool!.usedCount).toBe(emitter.alive);
      }
    });
  });

  describe('refusals', () => {
    test('options it cannot take', () => {
      const def: ParticleDef = {rate: 1, life: 1, size: 1};
      expect(() => new ParticleEmitter(def, {} as ParticleEmitterOptions)).toThrow(
        /^new ParticleEmitter\(\): texture must be a Texture/,
      );
      expect(() => make(def, {capacity: 0})).toThrow(
        /^new ParticleEmitter\(\): capacity must be a whole number of 1 or more, got 0/,
      );
      expect(() => make(def, {random: 3 as never})).toThrow(/^new ParticleEmitter\(\): random must be a function, got 3/);
      expect(() => make(def, {colour: 1} as never)).toThrow(/^new ParticleEmitter\(\): options have no field "colour"/);
      expect(() => make(def, {material: {textures: {}} as never})).toThrow(
        /^new ParticleEmitter\(\): material\.textures is the emitter's own/,
      );
      expect(() => make({rate: 0, life: 1, size: 1})).toThrow(/^new ParticleEmitter\(\): rate must be/);
    });

    test('calls it cannot take', () => {
      const emitter = make({rate: 1, life: 1, size: 1}, {name: 'steam'});
      expect(() => emitter.hold('yes' as never)).toThrow(/^ParticleEmitter "steam": hold\(\) takes a boolean, got "yes"/);
      expect(() => emitter.step(-1)).toThrow(
        /^ParticleEmitter "steam": deltaSeconds must be a finite number of 0 or more, got -1/,
      );
      expect(() => emitter.step(Number.NaN)).toThrow(/got NaN/);
      expect(() => emitter.step(0.1, {} as never)).toThrow(/^ParticleEmitter "steam": camera must be a Camera/);
    });
  });

  describe('dispose()', () => {
    test('leaves the parent and goes quiet', () => {
      const parent = new Group();
      const emitter = make({rate: 10, life: 10, size: 1});
      parent.add(emitter);
      emitter.hold(true);
      emitter.step(0.5);
      emitter.dispose();
      expect(emitter.isDisposed).toBe(true);
      expect(emitter.parent).toBeNull();
      expect(emitter.alive).toBe(0);
      expect(emitter.busy).toBe(false);
      expect(emitter.step(0.1)).toBe(false);
      emitter.hold(false);
      emitter.fire();
      emitter.clearParticles();
      emitter.dispose();
      expect(() => {
        emitter.share = 0;
      }).toThrow(/share must be/);
    });
  });

  test('origin is an Object3D and refuses anything else', () => {
    const emitter = make({rate: 1, life: 1, size: 1});
    const origin = new Object3D();
    emitter.origin = origin;
    expect(() => {
      emitter.origin = 3 as never;
    }).toThrow(/^ParticleEmitter: origin must be an Object3D, got 3/);
    expect(emitter.origin).toBe(origin);
  });
});
