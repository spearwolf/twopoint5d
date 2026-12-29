import {Group, Object3D, PerspectiveCamera, Texture} from 'three/webgpu';
import {prepareSpriteFrame} from '../sprites/features/AtlasFrame.js';
import {TextureAtlas} from '../texture/TextureAtlas.js';
import {TextureCoords} from '../texture/TextureCoords.js';
import {sortSlots} from '../vertex-objects/sortSlots.js';
import type * as SortSlotsModule from '../vertex-objects/sortSlots.js';
import {afterEach, describe, expect, test, vi} from 'vitest';
import {capacityOf} from './capacityOf.js';
import {ParticleEmitter, type ParticleEmitterOptions} from './ParticleEmitter.js';
import type {ParticleDef} from './particleDef.js';

// sortSlots() called through as it is; a test counts its calls
vi.mock('../vertex-objects/sortSlots.js', async (importOriginal) => {
  const original = await importOriginal<typeof SortSlotsModule>();
  return {...original, sortSlots: vi.fn(original.sortSlots)};
});

const make = (def: ParticleDef, options: Partial<ParticleEmitterOptions> = {}) =>
  new ParticleEmitter(def, {texture: new Texture(), seed: 1, ...options});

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

    test('held again within the interval, it puffs at its end, within the capacity', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const emitter = make({puffs: {count: 5, every: 2}, life: 1, size: 1});
      emitter.hold(true);
      emitter.step(0.1);
      emitter.hold(false);
      emitter.step(0.1);
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(5);
      expect(warn).not.toHaveBeenCalled();
      // the first puff fell at 0, so the second is due at 2
      steps(emitter, 16, 0.1);
      expect(emitter.alive).toBe(0);
      steps(emitter, 2, 0.1);
      expect(emitter.alive).toBe(5);
      expect(warn).not.toHaveBeenCalled();
    });

    test('let go for longer than the interval, it puffs at once when held again', () => {
      const emitter = make({puffs: {count: 5, every: 2}, life: 1, size: 1});
      emitter.hold(true);
      emitter.step(0.1);
      emitter.hold(false);
      steps(emitter, 30, 0.1);
      expect(emitter.alive).toBe(0);
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(5);
    });

    test('the first puff comes at once, whatever was stepped before the first hold', () => {
      const emitter = make({puffs: {count: 5, every: 2}, life: 1, size: 1});
      steps(emitter, 7, 0.1);
      expect(emitter.alive).toBe(0);
      emitter.hold(true);
      emitter.step(0.1);
      expect(emitter.alive).toBe(5);
    });

    test('busy while the interval of a let go emitter runs, and no longer', () => {
      const emitter = make({puffs: {count: 5, every: 2}, life: 1, size: 1});
      expect(emitter.busy).toBe(false);
      emitter.hold(true);
      emitter.step(0.1);
      emitter.hold(false);
      steps(emitter, 18, 0.1);
      expect(emitter.alive).toBe(0);
      expect(emitter.busy).toBe(true);
      // tenths do not add up to 2 in floats: what is left of the interval is gone one step later at the latest
      steps(emitter, 2, 0.1);
      expect(emitter.busy).toBe(false);
      emitter.hold(true);
      emitter.step(0.1);
      emitter.hold(false);
      emitter.dispose();
      expect(emitter.busy).toBe(false);
    });

    test('a host that steps it only while it is busy gets the puff at once after a pause', () => {
      const emitter = make({puffs: {count: 5, every: 4}, life: 1, size: 1});
      const run = (count: number) => {
        for (let i = 0; i < count; i++) if (emitter.busy) emitter.step(0.1);
      };
      emitter.hold(true);
      run(1);
      emitter.hold(false);
      run(200);
      expect(emitter.alive).toBe(0);
      expect(emitter.busy).toBe(false);
      emitter.hold(true);
      run(1);
      expect(emitter.alive).toBe(5);
    });

    test('a hold that goes on and off never overfills the capacity', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const emitter = make({puffs: {count: 5, every: [0.5, 1]}, life: 1.2, size: 1}, {seed: 7});
      let on = false;
      for (let i = 0; i < 400; i++) {
        if (i % 3 === 0) {
          on = !on;
          emitter.hold(on);
        }
        emitter.step(0.05);
      }
      expect(warn).not.toHaveBeenCalled();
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

    test('a host that steps it only while it is busy takes cleared particles off the mesh', () => {
      const emitter = make({rate: 50, life: 10, size: 1});
      emitter.hold(true);
      steps(emitter, 5, 0.1);
      emitter.hold(false);
      const shown = emitter.mesh.spritePool!;
      expect(shown.usedCount).toBeGreaterThan(0);
      emitter.clearParticles();
      expect(emitter.alive).toBe(0);
      expect(emitter.busy).toBe(true);
      const answers: unknown[] = [];
      for (let i = 0; i < 3; i++) if (emitter.busy) answers.push(emitter.step(0.1));
      expect(answers).toEqual([true]);
      expect(shown.usedCount).toBe(0);
      expect(emitter.busy).toBe(false);
      // nothing was there to take: no step is due
      emitter.clearParticles();
      expect(emitter.busy).toBe(false);
    });

    test('not busy once disposed, with cleared particles still on the mesh', () => {
      const emitter = make({burst: {count: 2}, life: 10, size: 1});
      emitter.fire();
      emitter.step(0.1);
      emitter.clearParticles();
      emitter.dispose();
      expect(emitter.busy).toBe(false);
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

    describe('the emission ramp', () => {
      const ramp = (emission: ParticleDef['emission'], extra: Partial<ParticleDef> = {}) => {
        const emitter = make({burst: {count: 1}, life: 1, size: 1, emission, ...extra});
        emitter.fire();
        return emitter;
      };
      const emission = (emitter: ParticleEmitter, slot = 0) => [0, 1, 2, 3].map((c) => read(emitter, 'emission', slot, c));

      test('writes the emission of a stop at its t', () => {
        const emitter = ramp([
          [0, '#ff0000', 4],
          [0.5, '#00ff00', 2],
          [1, '#0000ff', 0],
        ]);
        emitter.step(0.5);
        expect(emission(emitter)).toEqual([0, 1, 0, 2]);
      });

      test('interpolates linearly between stops', () => {
        const emitter = ramp([
          [0, '#ff0000', 4],
          [1, '#0000ff', 0],
        ]);
        emitter.step(0.25);
        const [r, g, b, intensity] = emission(emitter);
        expect(r).toBeCloseTo(0.75, 6);
        expect(g).toBeCloseTo(0, 6);
        expect(b).toBeCloseTo(0.25, 6);
        expect(intensity).toBeCloseTo(3, 6);
      });

      test('holds the first before and the last after', () => {
        const emitter = ramp([
          [0.25, '#ff0000', 4],
          [0.5, '#0000ff', 2],
        ]);
        emitter.step(0.1);
        expect(emission(emitter)).toEqual([1, 0, 0, 4]);
        emitter.step(0.7);
        expect(emission(emitter)).toEqual([0, 0, 1, 2]);
      });

      test('one stop is constant', () => {
        const emitter = ramp([[0.5, '#00ff00', 3]]);
        emitter.step(0.1);
        expect(emission(emitter)).toEqual([0, 1, 0, 3]);
        emitter.step(0.8);
        expect(emission(emitter)).toEqual([0, 1, 0, 3]);
      });

      test('two stops at one t jump from the first to the second', () => {
        const emitter = ramp([
          [0.5, '#ff0000', 1],
          [0.5, '#0000ff', 2],
        ]);
        emitter.step(0.75);
        expect(emission(emitter)).toEqual([0, 0, 1, 2]);
      });

      test('writes intensity 0 without a ramp', () => {
        const emitter = ramp(undefined);
        emitter.step(0.1);
        expect(read(emitter, 'emission', 0, 3)).toBe(0);
      });

      test('a droplet takes the emission of its def', () => {
        const emitter = make({
          burst: {count: 1},
          life: 10,
          size: 0.1,
          gravity: -1,
          splash: {drop: 0.5, count: 2, size: 0.05, life: 1, speed: 1},
          emission: [[0, '#00ff00', 3]],
        });
        emitter.fire();
        emitter.step(0.9);
        emitter.step(0.1);
        expect(emitter.alive).toBe(2);
        for (let slot = 0; slot < 2; slot++) expect(emission(emitter, slot)).toEqual([0, 1, 0, 3]);
      });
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
      expect(() => make(def, {seed: 1.5})).toThrow(/^new ParticleEmitter\(\): seed must be a whole number, got 1\.5/);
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

  describe('a splash', () => {
    const def: ParticleDef = {
      burst: {count: 1},
      life: 10,
      size: 0.1,
      gravity: -1,
      splash: {drop: 0.5, count: 3, size: 0.05, life: 1, speed: 1},
    };

    test('a particle that has fallen its drop turns into droplets where it landed', () => {
      const emitter = make(def);
      emitter.fire();
      emitter.step(0.9); // fallen ½·1·0.81 = 0.405
      expect(emitter.alive).toBe(1);
      emitter.step(0.1); // fallen 0.5
      expect(emitter.alive).toBe(3);
      for (let slot = 0; slot < 3; slot++) {
        expect(read(emitter, 'instancePosition', slot, 1)).toBeCloseTo(-0.5, 5);
      }
    });

    test('droplets leave against the gravity, and never splash again', () => {
      const emitter = make(def);
      emitter.fire();
      emitter.step(1);
      const y0 = [0, 1, 2].map((slot) => read(emitter, 'instancePosition', slot, 1));
      const dt = 0.01;
      emitter.step(dt);
      for (let slot = 0; slot < 3; slot++) {
        // the rise of a droplet, the fall of the gravity taken out
        const rise = read(emitter, 'instancePosition', slot, 1) - y0[slot]! + 0.5 * dt * dt;
        expect(rise).toBeGreaterThanOrEqual(-1e-6);
      }
      let most = 0;
      for (let i = 0; i < 200; i++) {
        emitter.step(0.01);
        most = Math.max(most, emitter.alive);
      }
      expect(most).toBe(3);
      expect(emitter.alive).toBe(0);
    });

    test('thinned by share, never to none', () => {
      const emitter = make(def);
      emitter.share = 0.1;
      emitter.fire();
      emitter.step(1);
      expect(emitter.alive).toBe(1);
    });
  });

  describe('origin', () => {
    test('a particle is born at the world position of the origin, in the space of the emitter, and stays there', () => {
      const scene = new Group();
      const emitter = make({rate: 1, life: 10, size: 1});
      emitter.position.x = 1;
      const origin = new Object3D();
      origin.position.x = 5;
      scene.add(emitter, origin);
      emitter.origin = origin;
      emitter.hold(true);
      emitter.step(1);
      expect(read(emitter, 'instancePosition', 0, 0)).toBeCloseTo(4, 6);
      origin.position.x = 9;
      emitter.step(1);
      expect(read(emitter, 'instancePosition', 0, 0)).toBeCloseTo(4, 6);
      expect(read(emitter, 'instancePosition', 1, 0)).toBeCloseTo(8, 6);
    });
  });

  describe('frames', () => {
    const atlas = new TextureAtlas<unknown>();
    const root = new TextureCoords(0, 0, 64, 64);
    atlas.add('a', new TextureCoords(root, 0, 0, 16, 16));
    // trimmed by the packer: 16 × 16 of a picture of 16 × 32
    atlas.add('b', new TextureCoords(root, 16, 0, 16, 16), {
      spriteSourceSize: {x: 0, y: 8, w: 16, h: 16},
      sourceSize: {w: 16, h: 32},
    });
    const coordsOf = (name: string) => prepareSpriteFrame(atlas.frame(name)!).texCoords;
    const texCoordsAt = (emitter: ParticleEmitter, slot: number) => [0, 1, 2, 3].map((c) => read(emitter, 'texCoords', slot, c));
    const near = (values: number[], expected: readonly number[]) =>
      values.forEach((value, i) => {
        expect(value).toBeCloseTo(expected[i]!, 6);
      });

    test('steps through its frames at fps, in a loop', () => {
      const emitter = make({burst: {count: 1}, life: 10, size: 1, frames: ['a', 'b'], fps: 1}, {atlas});
      emitter.fire();
      emitter.step(0.5);
      near(texCoordsAt(emitter, 0), coordsOf('a'));
      emitter.step(1);
      near(texCoordsAt(emitter, 0), coordsOf('b'));
      emitter.step(1);
      near(texCoordsAt(emitter, 0), coordsOf('a'));
    });

    test('spreads its frames once over the life without fps', () => {
      const emitter = make({burst: {count: 1}, life: 2, size: 1, frames: ['a', 'b']}, {atlas});
      emitter.fire();
      emitter.step(0.9);
      near(texCoordsAt(emitter, 0), coordsOf('a'));
      emitter.step(0.2);
      near(texCoordsAt(emitter, 0), coordsOf('b'));
    });

    test('keeps the aspect of the untrimmed picture, and writes its trim', () => {
      const emitter = make({burst: {count: 1}, life: 1, size: 1, frame: 'b'}, {atlas});
      emitter.fire();
      emitter.step(0.1);
      expect(read(emitter, 'quadSize', 0, 0)).toBeCloseTo(0.5, 6);
      expect(read(emitter, 'quadSize', 0, 1)).toBeCloseTo(1, 6);
      near(
        [0, 1, 2, 3].map((c) => read(emitter, 'texTrim', 0, c)),
        prepareSpriteFrame(atlas.frame('b')!).texTrim,
      );
    });

    test('shows the first frame of the atlas without frame or frames', () => {
      const emitter = make({burst: {count: 1}, life: 1, size: 1}, {atlas});
      emitter.fire();
      emitter.step(0.1);
      near(texCoordsAt(emitter, 0), coordsOf('a'));
    });

    test('a droplet shows the frame of the splash', () => {
      const emitter = make(
        {
          burst: {count: 1},
          life: 10,
          size: 1,
          frame: 'a',
          gravity: -1,
          splash: {drop: 0.5, count: 1, size: 1, life: 1, speed: 0, frame: 'b'},
        },
        {atlas},
      );
      emitter.fire();
      emitter.step(1);
      expect(emitter.alive).toBe(1);
      near(texCoordsAt(emitter, 0), coordsOf('b'));
    });

    test('refuses a frame the atlas does not have, and frames without an atlas', () => {
      expect(() => make({rate: 1, life: 1, size: 1, frame: 'nope'}, {atlas})).toThrow(
        /^new ParticleEmitter\(\): frame "nope" is no frame of the atlas, its frames are: "a", "b"/,
      );
      expect(() => make({rate: 1, life: 1, size: 1, frames: ['a']})).toThrow(
        /^new ParticleEmitter\(\): frames name frames of an atlas, and the options have no atlas/,
      );
    });
  });

  describe('the draw order', () => {
    // older particles have flown farther along +z
    const def: ParticleDef = {rate: 10, life: 10, size: 1, velocity: [0, 0, 1]};
    const zs = (emitter: ParticleEmitter) =>
      Array.from({length: emitter.alive}, (_, slot) => read(emitter, 'instancePosition', slot, 2));

    test('without a camera, in the order they were born, the newest last', () => {
      const emitter = make(def);
      emitter.hold(true);
      steps(emitter, 5, 0.1);
      const z = zs(emitter);
      expect(z.length).toBe(5);
      expect([...z].sort((p, q) => q - p)).toEqual(z);
    });

    test('with a camera, back to front as it sees them', () => {
      const emitter = make(def);
      const camera = new PerspectiveCamera();
      camera.position.z = 10;
      camera.updateMatrixWorld();
      emitter.hold(true);
      for (let i = 0; i < 5; i++) emitter.step(0.1, camera);
      const z = zs(emitter);
      expect([...z].sort((p, q) => p - q)).toEqual(z);
    });

    // the far side of the particles, looking back at them: their order turns around
    const front = new PerspectiveCamera();
    front.position.set(0, 0, 100);
    front.updateMatrixWorld();
    const back = new PerspectiveCamera();
    back.position.set(0, 0, -100);
    back.lookAt(0, 0, 0);
    back.updateMatrixWorld();

    // the merge sort of sortSlots() is n log n for any order: its spec holds an order turned around,
    // and the bench src/particles/hot-path.bench.ts its time
    test('sorts its order through sortSlots() once per step, also for a camera that turned around', () => {
      const emitter = make({burst: {count: 3000, seconds: 1}, life: 100, size: 1, velocity: [0, 0, 1]}, {capacity: 3000});
      emitter.fire();
      emitter.step(1, front);
      expect(emitter.alive).toBeGreaterThan(0);
      const sort = vi.mocked(sortSlots);
      for (let round = 0; round < 6; round++) {
        sort.mockClear();
        emitter.step(1 / 60, round % 2 === 0 ? back : front);
        expect(sort).toHaveBeenCalledTimes(1);
        expect(sort.mock.lastCall?.[3]).toBe(emitter.alive);
      }
    });

    test('with a camera that turns around every step, back to front as it sees them, for more particles than one run of the sort', () => {
      const emitter = make({burst: {count: 100, seconds: 1}, life: 100, size: 1, velocity: [0, 0, 1]});
      emitter.fire();
      // born one after the other over the second, each at an age of its own
      emitter.step(1, front);
      expect(emitter.alive).toBe(100);
      for (let i = 0; i < 10; i++) {
        const camera = i % 2 === 0 ? back : front;
        emitter.step(0.01, camera);
        const z = zs(emitter);
        expect(z).toEqual([...z].sort((p, q) => (camera === front ? p - q : q - p)));
      }
    });

    test('particles at one depth keep the order they were born, the newest last', () => {
      const emitter = make({burst: {count: 100, seconds: 1}, life: 100, size: 1, velocity: [1, 0, 0]});
      // straight ahead of the particles: every one of them has the view z -10
      const camera = new PerspectiveCamera();
      camera.position.set(0, 0, 10);
      camera.updateMatrixWorld();
      emitter.fire();
      emitter.step(1, camera);
      for (let i = 0; i < 3; i++) emitter.step(0.01, camera);
      expect(emitter.alive).toBe(100);
      // the oldest has flown farthest and is drawn first
      const x = Array.from({length: emitter.alive}, (_, slot) => read(emitter, 'instancePosition', slot, 0));
      expect(x).toEqual([...x].sort((p, q) => q - p));
      expect(new Set(x).size).toBe(100);
    });
  });

  test('two emitters of one seed write the same buffers', () => {
    const def: ParticleDef = {
      rate: 20,
      life: [0.5, 1],
      size: [0.1, 0.3],
      grow: 2,
      area: [1, 1, 1],
      velocity: [0, 1, 0],
      spread: [0.5, 0.5, 0.5],
      gravity: -2,
      spin: 1,
      fade: [0.2, 0.3],
      splash: {drop: 0.2, count: 2, size: 0.05, life: 0.3, speed: 1},
    };
    const one = make(def, {seed: 7});
    const two = make(def, {seed: 7});
    one.hold(true);
    two.hold(true);
    for (let i = 0; i < 30; i++) {
      one.step(1 / 30);
      two.step(1 / 30);
    }
    expect(one.alive).toBeGreaterThan(0);
    for (const name of ['instancePosition', 'quadSize', 'rotation', 'fade']) {
      const record = (emitter: ParticleEmitter) => {
        const buffer = emitter.mesh.spritePool!.buffer;
        return buffer.buffers.get(buffer.bufferAttributes.get(name)!.bufferName)!.typedArray;
      };
      expect(record(one)).toEqual(record(two));
    }
  });

  describe('found in review', () => {
    test('a long step births no particle past its own life', () => {
      const emitter = make({rate: 50, life: [0.2, 2], size: 1, grow: 3});
      emitter.hold(true);
      emitter.step(100);
      for (let slot = 0; slot < emitter.alive; slot++) {
        expect(read(emitter, 'quadSize', slot, 1)).toBeLessThan(3);
      }
    });

    test('a droplet is born where the particle crossed its drop, whatever the size of the step', () => {
      const def: ParticleDef = {
        burst: {count: 1},
        life: 10,
        size: 1,
        gravity: -600,
        splash: {drop: 100, count: 1, size: 0.5, life: 10, speed: 0},
      };
      for (const dt of [1 / 60, 1 / 30, 0.07]) {
        const emitter = make(def);
        emitter.fire();
        // until the particle has turned into its droplet, which is half its size
        for (let i = 0; i < 1000 && !(emitter.alive === 1 && read(emitter, 'quadSize', 0, 1) === 0.5); i++) {
          emitter.step(dt);
        }
        expect(read(emitter, 'quadSize', 0, 1)).toBe(0.5);
        expect(read(emitter, 'instancePosition', 0, 1)).toBeCloseTo(-100, 3);
      }
    });

    test('sorts particles that fly at the camera as fast as particles that fly away from it', () => {
      const camera = new PerspectiveCamera();
      camera.position.z = 100;
      camera.updateMatrixWorld();
      const timeOf = (vz: number) => {
        const emitter = make({burst: {count: 3000, seconds: 1}, life: 100, size: 1, velocity: [0, 0, vz]}, {capacity: 3000});
        emitter.fire();
        emitter.step(1, camera);
        const times: number[] = [];
        for (let round = 0; round < 15; round++) {
          const start = performance.now();
          emitter.step(1 / 60, camera);
          times.push(performance.now() - start);
        }
        times.sort((p, q) => p - q);
        return times[7]!;
      };
      timeOf(1);
      const toward = timeOf(1);
      const away = timeOf(-1);
      expect(toward).toBeLessThan(away * 4 + 0.5);
    });
  });
});
