import {describe, expect, it} from 'vitest';
import {Scatter, type ScatterOptions} from './Scatter.js';

const trees = new Scatter({seed: 3, spacing: [4, 12], species: {oak: 1}, density: {scale: 40}});
const base: ScatterOptions = {seed: 7, spacing: [3, 9], species: {grass: 1}, density: {scale: 25}};
const make = (extra: Record<string, unknown>) => () => new Scatter({...base, ...extra} as ScatterOptions);
const lattice: [number, number][] = [];
for (let x = -200; x < 200; x += 7.3) for (let z = -200; z < 200; z += 9.1) lattice.push([x, z]);

describe('Scatter layer refusals', () => {
  it('refuses an under, avoid or around that is no object', () => {
    expect(make({under: 3})).toThrow('new Scatter(): under must be an object, got');
    expect(make({avoid: 'x'})).toThrow('new Scatter(): avoid must be an object, got');
    expect(make({around: null})).toThrow('new Scatter(): around must be an object, got');
  });
  it('refuses a scatter that is no Scatter, quoted through describeValue', () => {
    expect(make({under: {scatter: {}, shade: 0.5}})).toThrow('new Scatter(): under.scatter must be a Scatter, got');
    expect(make({avoid: {scatter: 4, radius: 2}})).toThrow('new Scatter(): avoid.scatter must be a Scatter, got 4');
  });
  it('refuses a shade outside -1 … 1', () => {
    expect(make({under: {scatter: trees, shade: 1.5}})).toThrow('new Scatter(): under.shade must be a number from -1 to 1');
    expect(make({under: {scatter: trees, shade: -1.1}})).toThrow('new Scatter(): under.shade');
    expect(make({under: {scatter: trees, shade: NaN}})).toThrow('new Scatter(): under.shade');
    expect(make({under: {scatter: trees, shade: 'x'}})).toThrow('new Scatter(): under.shade');
  });
  it('refuses an avoid.radius that is not positive finite', () => {
    expect(make({avoid: {scatter: trees, radius: 0}})).toThrow('new Scatter(): avoid.radius must be a finite number above 0');
    expect(make({avoid: {scatter: trees, radius: Infinity}})).toThrow('new Scatter(): avoid.radius');
  });
  it('refuses an around.from below 0 or not finite', () => {
    expect(make({around: {scatter: trees, from: -1, to: 5, weight: 1}})).toThrow(
      'new Scatter(): around.from must be a finite number of 0',
    );
    expect(make({around: {scatter: trees, from: NaN, to: 5, weight: 1}})).toThrow('new Scatter(): around.from');
  });
  it('refuses an around.to not above from', () => {
    expect(make({around: {scatter: trees, from: 4, to: 4, weight: 1}})).toThrow(
      'new Scatter(): around.to must be a finite number above from',
    );
    expect(make({around: {scatter: trees, from: 0, to: Infinity, weight: 1}})).toThrow('new Scatter(): around.to');
  });
  it('refuses an around.weight that is not positive finite', () => {
    expect(make({around: {scatter: trees, from: 0, to: 4, weight: 0}})).toThrow(
      'new Scatter(): around.weight must be a finite number above 0',
    );
  });
  it('refuses a species entry that is neither a positive number nor an object with a weight', () => {
    expect(make({species: {grass: 0}})).toThrow('new Scatter(): species["grass"]');
    expect(make({species: {grass: 'x'}})).toThrow('new Scatter(): species["grass"]');
    expect(make({species: {grass: {}}})).toThrow('new Scatter(): species["grass"].weight');
    expect(make({species: {grass: {weight: -2}}})).toThrow('new Scatter(): species["grass"].weight');
  });
  it('refuses broken layers of a species, naming the species', () => {
    expect(make({species: {grass: {weight: 1, under: 3}}})).toThrow('new Scatter(): species["grass"].under');
    expect(make({species: {grass: {weight: 1, under: {scatter: trees, shade: 2}}}})).toThrow(
      'new Scatter(): species["grass"].under.shade',
    );
    expect(make({species: {grass: {weight: 1, avoid: {scatter: 1, radius: 2}}}})).toThrow(
      'new Scatter(): species["grass"].avoid.scatter',
    );
    expect(
      make({
        species: undefined,
        groves: {size: 50, species: {a: {weight: 1, around: {scatter: trees, from: 2, to: 1, weight: 1}}}},
      }),
    ).toThrow('new Scatter(): groves.species["a"].around.to');
  });
});

describe('Scatter under', () => {
  const grass = (shade: number) => new Scatter({...base, under: {scatter: trees, shade}});
  const own = new Scatter(base);

  it('thins the undergrowth where the trees are dense', () => {
    const shaded = grass(0.8);
    let thinner = 0;
    for (const [x, z] of lattice) {
      const d = trees.densityAt(x, z);
      expect(shaded.densityAt(x, z)).toBe(own.densityAt(x, z) * (1 - 0.8 * d));
      if (d > 0.7 && own.densityAt(x, z) > 0) {
        expect(shaded.densityAt(x, z)).toBeLessThan(own.densityAt(x, z));
        thinner++;
      }
    }
    expect(thinner).toBeGreaterThan(0);
  });
  it('a negative shade thickens and saturates at 1', () => {
    const lush = new Scatter({seed: 7, spacing: [3, 9], species: {grass: 1}, under: {scatter: trees, shade: -1}});
    let thicker = 0;
    for (const [x, z] of lattice) {
      expect(lush.densityAt(x, z)).toBeLessThanOrEqual(1);
      expect(lush.densityAt(x, z)).toBeGreaterThanOrEqual(0);
      if (trees.densityAt(x, z) > 0.5) {
        expect(lush.densityAt(x, z)).toBe(Math.min(1, 1 + trees.densityAt(x, z)));
        thicker++;
      }
    }
    expect(thicker).toBeGreaterThan(0);
    const half = new Scatter({...base, under: {scatter: trees, shade: -1}});
    expect(lattice.some(([x, z]) => half.densityAt(x, z) > own.densityAt(x, z))).toBe(true);
    expect(lattice.every(([x, z]) => half.densityAt(x, z) <= 1)).toBe(true);
  });
  it('spacingAt follows the layered density', () => {
    const shaded = grass(0.8);
    for (const [x, z] of lattice.slice(0, 50)) {
      expect(shaded.spacingAt(x, z)).toBe(9 + (3 - 9) * shaded.densityAt(x, z));
    }
  });
  it('placesWithin stands by the layered density', () => {
    const shaded = grass(1);
    expect(shaded.placesWithin(-100, -100, 100, 100).length).toBeLessThan(own.placesWithin(-100, -100, 100, 100).length);
  });
});

describe('Scatter species entries', () => {
  it('may be numbers or objects', () => {
    const a = new Scatter({seed: 5, spacing: [3, 9], species: {grass: 8, flower: 1}});
    const b = new Scatter({seed: 5, spacing: [3, 9], species: {grass: 8, flower: {weight: 1}}});
    const places = a.placesWithin(-80, -80, 80, 80);
    expect(places.length).toBeGreaterThan(50);
    expect(b.placesWithin(-80, -80, 80, 80)).toEqual(places);
  });
});
