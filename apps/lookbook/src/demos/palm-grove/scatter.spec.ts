import {describe, expect, it} from 'vitest';
import {chunkPalms, type PalmPlace, scatterPalms} from './scatter';

const GROVE = {count: 2000, minDistance: 5, clearings: [{x: 10, z: -20, r: 15}], seed: 7};

const nearestApart = (palms: readonly PalmPlace[]): number => {
  let nearest = Infinity;
  for (let i = 0; i < palms.length; i++) {
    for (let j = i + 1; j < palms.length; j++) {
      nearest = Math.min(nearest, Math.hypot(palms[i]!.x - palms[j]!.x, palms[i]!.z - palms[j]!.z));
    }
  }
  return nearest;
};

const rimOf = (palms: readonly PalmPlace[]): number => Math.max(...palms.map(({x, z}) => Math.hypot(x, z)));

describe('scatterPalms', () => {
  it('grows the same grove from the same seed', () => {
    expect(scatterPalms(GROVE)).toEqual(scatterPalms(GROVE));
  });

  it('grows another grove from another seed', () => {
    expect(scatterPalms({...GROVE, seed: 8})).not.toEqual(scatterPalms(GROVE));
  });

  it.each([1000, 5000, 20000])('plants every one of %i palms 7 m apart', (count) => {
    expect(scatterPalms({...GROVE, count, minDistance: 7})).toHaveLength(count);
  });

  it('widens the grove with the count', () => {
    const small = rimOf(scatterPalms({...GROVE, count: 1000}));
    const large = rimOf(scatterPalms({...GROVE, count: 4000}));
    expect(large).toBeGreaterThan(small * 1.6);
  });

  it('plants every palm even where the clearings take the whole disc it started with', () => {
    const palms = scatterPalms({...GROVE, count: 500, clearings: [{x: 0, z: 0, r: 300}]});
    expect(palms).toHaveLength(500);
    for (const {x, z} of palms) expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(300);
  });

  it('keeps every two palms at least minDistance apart', () => {
    expect(nearestApart(scatterPalms({...GROVE, count: 5000}))).toBeGreaterThanOrEqual(GROVE.minDistance);
  });

  it('keeps the palms of the thinned middle the wider distance apart, and still plants them all', () => {
    const palms = scatterPalms({...GROVE, thinned: {r: 80, minDistance: 9}});
    expect(palms).toHaveLength(GROVE.count);
    const middle = palms.filter(({x, z}) => Math.hypot(x, z) < 80);
    expect(middle.length).toBeGreaterThan(20);
    expect(nearestApart(middle)).toBeGreaterThanOrEqual(9);
    expect(nearestApart(palms)).toBeGreaterThanOrEqual(GROVE.minDistance);
  });

  it('plants nothing in a clearing', () => {
    for (const {x, z} of scatterPalms(GROVE)) expect(Math.hypot(x - 10, z + 20)).toBeGreaterThanOrEqual(15);
  });

  it('thins the grove out towards its rim', () => {
    const palms = scatterPalms({...GROVE, clearings: []});
    const rim = rimOf(palms);
    // the inner disc and the outer ring are of one area
    const inner = palms.filter(({x, z}) => Math.hypot(x, z) < rim / Math.SQRT2).length;
    expect(inner).toBeGreaterThan((palms.length - inner) * 1.5);
    // palms per square metre in the middle and in the outermost fifth
    const middle = palms.filter(({x, z}) => Math.hypot(x, z) < rim / 2).length / (Math.PI * (rim / 2) ** 2);
    const edge = palms.filter(({x, z}) => Math.hypot(x, z) > rim * 0.8).length / (Math.PI * rim * rim * (1 - 0.64));
    expect(middle).toBeGreaterThan(edge * 2);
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
