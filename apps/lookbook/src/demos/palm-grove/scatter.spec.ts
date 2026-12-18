import {describe, expect, it} from 'vitest';
import {chunkPalms, type PalmPlace, scatterPalms} from './scatter';

const GROVE = {count: 2000, radius: 200, minDistance: 5, clearings: [{x: 10, z: -20, r: 15}], seed: 7};

describe('scatterPalms', () => {
  it('grows the same grove from the same seed', () => {
    expect(scatterPalms(GROVE)).toEqual(scatterPalms(GROVE));
  });

  it('grows another grove from another seed', () => {
    expect(scatterPalms({...GROVE, seed: 8})).not.toEqual(scatterPalms(GROVE));
  });

  it('plants as many palms as asked for while the disc has room', () => {
    expect(scatterPalms(GROVE)).toHaveLength(2000);
  });

  it('stops short, and does not hang, when the disc has no room left', () => {
    const palms = scatterPalms({...GROVE, count: 5000, radius: 50});
    expect(palms.length).toBeGreaterThan(0);
    expect(palms.length).toBeLessThan(5000);
  });

  it('keeps every two palms at least minDistance apart', () => {
    const palms = scatterPalms(GROVE);
    let nearest = Infinity;
    for (let i = 0; i < palms.length; i++) {
      for (let j = i + 1; j < palms.length; j++) {
        nearest = Math.min(nearest, Math.hypot(palms[i]!.x - palms[j]!.x, palms[i]!.z - palms[j]!.z));
      }
    }
    expect(nearest).toBeGreaterThanOrEqual(GROVE.minDistance);
  });

  it('plants nothing in a clearing and nothing beyond the radius', () => {
    for (const {x, z} of scatterPalms(GROVE)) {
      expect(Math.hypot(x - 10, z + 20)).toBeGreaterThanOrEqual(15);
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(GROVE.radius);
    }
  });

  it('thins the grove out towards its rim', () => {
    // few enough palms that the least distance does not fill the middle and push them outwards
    const palms = scatterPalms({...GROVE, count: 600, clearings: []});
    // the inner disc and the outer ring are of one area
    const inner = palms.filter(({x, z}) => Math.hypot(x, z) < GROVE.radius / Math.SQRT2).length;
    const outer = palms.length - inner;
    expect(inner).toBeGreaterThan(outer * 1.5);
    const rim = palms.filter(({x, z}) => Math.hypot(x, z) > GROVE.radius * 0.9).length;
    expect(rim).toBeLessThan(palms.length * 0.05);
  });

  it('turns, sizes and picks the growth of each palm in their ranges, all three growths among them', () => {
    const palms = scatterPalms(GROVE);
    for (const {yaw, scale, growth} of palms) {
      expect(yaw).toBeGreaterThanOrEqual(0);
      expect(yaw).toBeLessThan(Math.PI * 2);
      expect(scale).toBeGreaterThanOrEqual(0.8);
      expect(scale).toBeLessThan(1.2);
      expect([0, 1, 2]).toContain(growth);
    }
    expect(new Set(palms.map(({growth}) => growth)).size).toBe(3);
  });
});

describe('chunkPalms', () => {
  const palms = scatterPalms(GROVE);

  it('puts every palm into exactly one chunk', () => {
    const chunks = chunkPalms(palms, 40);
    const seen = [...chunks.values()].flat();
    expect(seen).toHaveLength(palms.length);
    expect(new Set(seen)).toEqual(new Set(palms));
  });

  it('keys a chunk by its square and the growth of its palms', () => {
    for (const [key, chunk] of chunkPalms(palms, 40)) {
      expect(key).toMatch(/^-?\d+,-?\d+,[012]$/);
      const [cx, cz, growth] = key.split(',').map(Number) as [number, number, number];
      for (const palm of chunk) {
        expect(palm.growth).toBe(growth);
        expect(Math.floor(palm.x / 40)).toBe(cx);
        expect(Math.floor(palm.z / 40)).toBe(cz);
      }
    }
  });

  it('answers no chunk for no palms', () => {
    expect(chunkPalms([] as PalmPlace[], 40).size).toBe(0);
  });
});
