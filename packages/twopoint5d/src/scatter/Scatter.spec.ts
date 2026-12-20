import {describe, expect, it} from 'vitest';
import {Scatter, type ScatterOptions} from './Scatter.js';
import {groveCell} from './groves.js';

const base: ScatterOptions = {seed: 7, spacing: [3, 9], species: {oak: 1}};
const make = (extra: Partial<ScatterOptions> | Record<string, unknown>) => () =>
  new Scatter({...base, ...extra} as ScatterOptions);
const groves = {size: 60, mix: 8, species: {oak: 3, fir: 2, birch: 1}};

describe('Scatter constructor refusals', () => {
  it('refuses a seed that is no whole number', () => {
    expect(make({seed: 1.5})).toThrow('new Scatter(): seed must be a whole number');
  });
  it('refuses a spacing that is not two positive numbers', () => {
    expect(make({spacing: [0, 3]})).toThrow('new Scatter(): spacing[0]');
    expect(make({spacing: [3]})).toThrow('new Scatter(): spacing must be two numbers');
  });
  it('refuses a spacing out of order', () => {
    expect(make({spacing: [5, 3]})).toThrow('new Scatter(): spacing[0] must be a number not larger than spacing[1]');
  });
  it('refuses a density.scale that is not positive', () => {
    expect(make({density: {scale: 0}})).toThrow('new Scatter(): density.scale');
  });
  it('refuses a density without scale and without fn', () => {
    expect(make({density: {octaves: 2}})).toThrow('new Scatter(): density needs a scale or an fn');
  });
  it('refuses octaves that are no whole number of 1 or more', () => {
    expect(make({density: {scale: 10, octaves: 0}})).toThrow(
      'new Scatter(): density.octaves must be a whole number of 1 or more',
    );
    expect(make({density: {scale: 10, octaves: 1.5}})).toThrow('new Scatter(): density.octaves');
  });
  it('refuses clearings outside 0 to 1', () => {
    expect(make({density: {scale: 10, clearings: 1.2}})).toThrow('new Scatter(): density.clearings must be a number from 0 to 1');
    expect(make({density: {scale: 10, clearings: -0.1}})).toThrow('new Scatter(): density.clearings');
  });
  it('refuses clearings and octaves beside a density.fn without scale', () => {
    const fn = (_x: number, _z: number, d: number) => d;

    expect(make({density: {fn, clearings: 5}})).toThrow('new Scatter(): density.clearings must be a number from 0 to 1');
    expect(make({density: {fn, octaves: 0}})).toThrow('new Scatter(): density.octaves must be a whole number of 1 or more');
  });
  it('refuses a density.fn or a heightAt that is no function', () => {
    expect(make({density: {fn: 3}})).toThrow('new Scatter(): density.fn must be a function');
    expect(make({heightAt: 'flat'})).toThrow('new Scatter(): heightAt must be a function');
  });
  it('refuses groves.size that is not positive and groves.mix below 0', () => {
    expect(make({species: undefined, groves: {...groves, size: -1}})).toThrow('new Scatter(): groves.size');
    expect(make({species: undefined, groves: {...groves, mix: -1}})).toThrow(
      'new Scatter(): groves.mix must be a finite number of 0 or more',
    );
  });
  it('refuses a species weight that is not positive', () => {
    expect(make({species: {oak: 0}})).toThrow('new Scatter(): species["oak"]');
    expect(make({species: undefined, groves: {...groves, species: {oak: NaN}}})).toThrow('new Scatter(): groves.species["oak"]');
  });
  it('refuses no species at all', () => {
    expect(make({species: {}})).toThrow('new Scatter(): species needs at least one species');
    expect(make({species: undefined})).toThrow('new Scatter(): species needs groves.species or species');
  });
  it('refuses species in both places', () => {
    expect(make({species: {oak: 1}, groves})).toThrow(
      'new Scatter(): species stand in groves.species or in species, not in both',
    );
  });
  it('refuses a scale.range that is not positive or out of order', () => {
    expect(make({scale: {range: [0, 1]}})).toThrow('new Scatter(): scale.range[0]');
    expect(make({scale: {range: [2, 1]}})).toThrow(
      'new Scatter(): scale.range[0] must be a number not larger than scale.range[1]',
    );
  });
  it('refuses scale.byAge without groves', () => {
    expect(make({scale: {range: [1, 2], byAge: true}})).toThrow('new Scatter(): scale.byAge needs groves');
  });
  it('refuses a scale.byAge that is not true or false', () => {
    for (const byAge of ['yes', 1, null]) {
      expect(make({species: undefined, groves, scale: {range: [1, 2], byAge}})).toThrow(
        /^new Scatter\(\): scale\.byAge must be true or false, got /,
      );
    }
    expect(make({species: undefined, groves, scale: {range: [1, 2], byAge: 'yes'}})).toThrow(TypeError);
    expect(make({species: undefined, groves, scale: {range: [1, 2], byAge: false}})).not.toThrow();
  });
});

describe('Scatter#densityAt', () => {
  const lattice = (scatter: Scatter, step: number, count: number) => {
    const values: number[] = [];
    for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) values.push(scatter.densityAt(i * step, j * step));
    return values;
  };

  it('is 0 in a clearing and smooth', () => {
    const scatter = new Scatter({...base, density: {scale: 100, clearings: 0.3}});
    const values = lattice(scatter, 20, 100);

    expect(values.some((v) => v === 0)).toBe(true);
    expect(values.some((v) => v > 0.9)).toBe(true);
    for (let i = 0; i < 2000; i++) {
      const x = i * 7.3;
      expect(Math.abs(scatter.densityAt(x, 40) - scatter.densityAt(x + 0.1, 40))).toBeLessThan(0.02);
      expect(Math.abs(scatter.densityAt(40, x) - scatter.densityAt(40, x + 0.1))).toBeLessThan(0.02);
    }
  });

  it('is 1 without density', () => {
    expect(lattice(new Scatter(base), 37, 10).every((v) => v === 1)).toBe(true);
  });

  it('density.fn shapes the density', () => {
    const plain = new Scatter({...base, density: {scale: 100}});
    const halved = new Scatter({...base, density: {scale: 100, fn: (_x, _z, d) => d * 0.5}});

    expect(lattice(halved, 25, 10)).toEqual(lattice(plain, 25, 10).map((v) => v * 0.5));
  });

  it('density.fn gets 1 where there is no scale, and an answer outside 0 to 1 throws', () => {
    expect(new Scatter({...base, density: {fn: (_x, _z, d) => d}}).densityAt(3, 4)).toBe(1);

    const wild = new Scatter({...base, density: {fn: () => 1.5}});

    expect(() => wild.densityAt(0, 0)).toThrow('Scatter: density.fn must answer a number from 0 to 1, got 1.5');
  });
});

describe('Scatter#groveAt', () => {
  const scatter = new Scatter({seed: 3, spacing: [3, 9], groves});

  it('answers one species over a grove middle', () => {
    const speciesOfCell = new Map<string, Set<string>>();
    const seen = new Map<string, number>();
    for (let x = 0; x < 600; x += 4) {
      for (let z = 0; z < 600; z += 4) {
        const {species, age} = scatter.groveAt(x, z);
        if (age > 0.6) {
          const cell = groveCell(x, z, 60, 3);
          const key = `${cell.cellX},${cell.cellZ}`;
          speciesOfCell.set(key, (speciesOfCell.get(key) ?? new Set()).add(species));
        }
      }
    }
    for (let x = 0; x < 2000; x += 20) {
      for (let z = 0; z < 2000; z += 20) {
        const {species} = scatter.groveAt(x, z);
        seen.set(species, (seen.get(species) ?? 0) + 1);
      }
    }

    expect(speciesOfCell.size).toBeGreaterThan(1);
    for (const set of speciesOfCell.values()) expect(set.size).toBe(1);
    expect([...seen.keys()].sort()).toEqual(['birch', 'fir', 'oak']);
    expect(seen.get('oak')).toBeGreaterThan(seen.get('fir') ?? 0);
  });

  it('age is 1 at the middle and 0 at a border', () => {
    let max = 0;
    let min = 1;
    for (let x = 0; x < 120; x += 0.5) {
      for (let z = 0; z < 120; z += 0.5) {
        const {age} = scatter.groveAt(x, z);
        max = Math.max(max, age);
        min = Math.min(min, age);
      }
    }

    expect(max).toBeGreaterThan(0.95);
    expect(min).toBeLessThan(0.05);
  });

  it('age is 0 without groves', () => {
    expect(new Scatter(base).groveAt(5, 5)).toEqual({species: 'oak', age: 0});
  });

  it('a species may be called __proto__', () => {
    const species = {constructor: 1};
    Object.defineProperty(species, '__proto__', {value: 1, enumerable: true, configurable: true, writable: true});
    const odd = new Scatter({seed: 1, spacing: [1, 2], species});
    const seen = new Set<string>();
    for (let x = 0; x < 40; x++) seen.add(odd.groveAt(x, 0).species);

    expect([...seen].sort()).toEqual(['__proto__', 'constructor']);
  });
});

describe('groveCell', () => {
  it('border is the distance to the nearest point where the cell changes', () => {
    for (let i = 0; i < 12; i++) {
      const x = 13 + i * 37.7;
      const z = 91 - i * 23.1;
      const {cellX, cellZ, border} = {...groveCell(x, z, 60, 5)};
      let nearestChange = Infinity;
      for (let angle = 0; angle < 360; angle += 2) {
        const dx = Math.cos((angle * Math.PI) / 180);
        const dz = Math.sin((angle * Math.PI) / 180);
        for (let d = 0.05; d < border * 1.5; d += 0.05) {
          const other = groveCell(x + dx * d, z + dz * d, 60, 5);
          if (other.cellX !== cellX || other.cellZ !== cellZ) {
            nearestChange = Math.min(nearestChange, d);
            break;
          }
        }
      }

      expect(nearestChange).toBeGreaterThan(border - 0.1);
      expect(nearestChange).toBeLessThan(border * 1.01 + 0.1);
    }
  });
});

describe('Scatter#spacingAt', () => {
  it('runs from spacing[1] to spacing[0] with the density', () => {
    const scatter = new Scatter({...base, density: {scale: 100, clearings: 0.3}});
    let sparsest = 0;
    let densest = 100;
    for (let x = 0; x < 2000; x += 20) {
      for (let z = 0; z < 2000; z += 20) {
        const spacing = scatter.spacingAt(x, z);
        expect(spacing).toBeCloseTo(9 + (3 - 9) * scatter.densityAt(x, z), 12);
        sparsest = Math.max(sparsest, spacing);
        densest = Math.min(densest, spacing);
      }
    }

    expect(sparsest).toBe(9);
    expect(densest).toBeLessThan(3.6);
    expect(new Scatter(base).spacingAt(1, 1)).toBe(3);
  });
});
