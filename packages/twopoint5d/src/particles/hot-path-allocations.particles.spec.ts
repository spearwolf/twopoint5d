import {PerspectiveCamera, Texture} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {measureSettledBytes} from '../testing/measureSettledBytes.js';
import {ParticleEmitter} from './ParticleEmitter.js';
import type {ParticleDef} from './particleDef.js';

// see hot-path-allocations.spec.ts of the sprites: a call that allocates anything costs 16 B at least
const BYTES_PER_CALL_LIMIT = 1;

const CALLS = 1000;

// the steps of a round that sorts a thousand particles
const TURNS = 20;

// a constant step, exact in binary: a round hands its calls constants, never a fraction it works out
const DT = 1 / 64;

const camera = new PerspectiveCamera();
camera.position.set(0, 0, 10);

// on the other side of the particles, looking back at them: their order turns around
const back = new PerspectiveCamera();
back.position.set(0, 0, -10);
back.lookAt(0, 0, 0);

// Math.random and not a seeded generator of the spec: a closure that keeps its state in a number above
// the small integers would box it with each call, and the round would measure the generator
const emitter = (def: ParticleDef): ParticleEmitter => new ParticleEmitter(def, {texture: new Texture()});

const breath: ParticleDef = {
  rate: 60,
  life: [0.5, 1],
  size: [0.05, 0.09],
  grow: 3,
  area: [0.04, 0.02, 0.02],
  velocity: [0, 0.05, -0.25],
  spread: [0.03, 0.02, 0.05],
  gravity: -0.05,
  spin: 0.6,
  opacity: 0.5,
  fade: [0.15, 0.4],
  tint: '#dfe8ff',
};

describe('particles on the hot path', () => {
  test('a held rate, stepped without a camera, allocates nothing per step', async () => {
    const e = emitter(breath);
    e.hold(true);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) e.step(DT);
    });
    expect(e.alive).toBeGreaterThan(0);
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('a step with an emission ramp allocates nothing', async () => {
    const e = emitter({
      ...breath,
      emission: [
        [0, '#ffd080', 4],
        [0.4, '#ff4000', 2],
        [1, '#200000', 0],
      ],
    });
    e.hold(true);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) e.step(DT);
    });
    expect(e.alive).toBeGreaterThan(0);
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('a held rate, stepped with a camera, allocates nothing per step', async () => {
    const e = emitter(breath);
    e.hold(true);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) e.step(DT, camera);
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('a thousand particles under a camera that turns around every step allocate nothing per step', async () => {
    const e = emitter({rate: 1000, life: 1, size: 0.05, velocity: [0, 0, 1], spread: [0.5, 0.5, 0.5]});
    e.hold(true);
    // a round of TURNS steps, not of CALLS: the settling runs some 950 rounds, and a thousand calls of a
    // step that sorts a thousand particles each would take the test past its time
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < TURNS; i++) e.step(DT, i % 2 === 0 ? camera : back);
    });
    expect(e.alive).toBeGreaterThan(900);
    expect(bytes / TURNS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('puffs at random intervals allocate nothing per step', async () => {
    const e = emitter({...breath, rate: undefined, puffs: {count: 6, every: [0.2, 0.4]}});
    e.hold(true);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) e.step(DT, camera);
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('bursts that splash allocate nothing per step', async () => {
    const e = emitter({
      burst: {count: 8, seconds: 0.1},
      life: 2,
      size: 0.05,
      velocity: [0, 0.5, 0],
      spread: [0.3, 0.2, 0.3],
      gravity: -4,
      splash: {drop: 0.3, count: 3, size: 0.02, life: [0.2, 0.4], speed: 0.8},
    });
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        if (i % 16 === 0) e.fire();
        e.step(DT, camera);
      }
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });

  test('hold() and share allocate nothing per call', async () => {
    const e = emitter({burst: {count: 4}, life: 0.25, size: 0.05});
    e.hold(false);
    const bytes = await measureSettledBytes(() => {
      for (let i = 0; i < CALLS; i++) {
        e.hold(i % 2 === 0);
        e.share = i % 2 === 0 ? 1 : 0.5;
        e.step(DT);
      }
    });
    expect(bytes / CALLS).toBeLessThan(BYTES_PER_CALL_LIMIT);
  });
});
