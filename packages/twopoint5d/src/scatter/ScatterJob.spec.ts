import {describe, expect, it, vi} from 'vitest';
import {groveCell} from './groves.js';
import {Scatter, type ScatterOptions, type ScatterPlace} from './Scatter.js';

const forestOptions: ScatterOptions = {
  seed: 7,
  density: {scale: 180, octaves: 3, clearings: 0.3},
  groves: {size: 60, mix: 8, species: {oak: 3, fir: 2, birch: 1}},
  spacing: [3, 9],
  scale: {range: [0.7, 1.3], byAge: true},
};
const forest = new Scatter(forestOptions);
const grass = new Scatter({seed: 8, density: {scale: 40, octaves: 2}, spacing: [0.6, 1.4], species: {grass: 8, flower: 1}});

const byZX = (places: readonly ScatterPlace[]) => [...places].sort((a, b) => a.z - b.z || a.x - b.x);

// the clock of performance.now(), advanced by one at every read
function stubClock() {
  const clock = {now: 0, reads: 0};
  vi.spyOn(performance, 'now').mockImplementation(() => {
    clock.reads++;
    clock.now += 1;
    return clock.now;
  });
  return clock;
}

describe('Scatter#placesWithin', () => {
  it('the union of two rectangles answers the places of both at every border', () => {
    const [x0, z0, x1, z1] = [-97.3, -41.6, 143.2, 160.5];
    const whole = byZX(forest.placesWithin(x0, z0, x1, z1));

    expect(whole.length).toBeGreaterThan(300);
    for (const xm of [-50.25, 0, 13.37, 120]) {
      const split = [...forest.placesWithin(x0, z0, xm, z1), ...forest.placesWithin(xm, z0, x1, z1)];
      expect(byZX(split)).toEqual(whole);
    }
    for (const zm of [-0.5, 0, 77.7]) {
      const split = [...forest.placesWithin(x0, z0, x1, zm), ...forest.placesWithin(x0, zm, x1, z1)];
      expect(byZX(split)).toEqual(whole);
    }
  });

  it('the same seed answers the same list twice, another seed another', () => {
    const first = forest.placesWithin(0, 0, 120, 120);

    expect(new Scatter(forestOptions).placesWithin(0, 0, 120, 120)).toEqual(first);
    expect(new Scatter({...forestOptions, seed: 8}).placesWithin(0, 0, 120, 120)).not.toEqual(first);
  });

  it('no two places closer than the spacing at either', () => {
    const places = forest.placesWithin(-100, -100, 200, 200);
    const spacing = places.map(({x, z}) => forest.spacingAt(x, z));
    let pairs = 0;
    for (let a = 0; a < places.length; a++) {
      for (let b = a + 1; b < places.length; b++) {
        const distance = Math.hypot(places[a]!.x - places[b]!.x, places[a]!.z - places[b]!.z);
        if (distance >= 9) continue;
        pairs++;
        expect(distance).toBeGreaterThanOrEqual(Math.max(spacing[a]!, spacing[b]!));
      }
    }

    expect(pairs).toBeGreaterThan(100);
  });

  it('no place in a clearing', () => {
    const places = forest.placesWithin(-300, -300, 300, 300);

    expect(places.length).toBeGreaterThan(1000);
    for (const {x, z} of places) expect(forest.densityAt(x, z)).toBeGreaterThan(0);
    let clearing = 0;
    for (let x = -300; x < 300; x += 10) for (let z = -300; z < 300; z += 10) if (forest.densityAt(x, z) === 0) clearing++;
    expect(clearing).toBeGreaterThan(50);
  });

  it("a grove's middle is of its species, mixed places lie within mix of a border", () => {
    const places = forest.placesWithin(-300, -300, 300, 300);
    let mixed = 0;
    for (const {x, z, species} of places) {
      if (species === forest.groveAt(x, z).species) continue;
      mixed++;
      expect(groveCell(x, z, 60, 7).border).toBeLessThan(8);
    }

    expect(mixed).toBeGreaterThan(10);

    const unmixed = new Scatter({...forestOptions, groves: {...forestOptions.groves!, mix: 0}});
    for (const {x, z, species} of unmixed.placesWithin(-300, -300, 300, 300)) {
      expect(species).toBe(unmixed.groveAt(x, z).species);
    }
  });

  it('scale.byAge is larger in the middle', () => {
    const places = forest.placesWithin(-300, -300, 300, 300);
    const mean = (list: ScatterPlace[]) => list.reduce((sum, {scale}) => sum + scale, 0) / list.length;
    const old = places.filter(({age}) => age > 0.7);
    const young = places.filter(({age}) => age < 0.3);

    expect(old.length).toBeGreaterThan(20);
    expect(young.length).toBeGreaterThan(20);
    expect(mean(old)).toBeGreaterThan(mean(young));
    for (const {scale} of places) {
      expect(scale).toBeGreaterThanOrEqual(0.7);
      expect(scale).toBeLessThanOrEqual(1.3);
    }
  });

  it('placesWithin orders by grid cell', () => {
    const cell = 3 / Math.SQRT2;
    const places = forest.placesWithin(-60, -60, 180, 180);
    for (let i = 1; i < places.length; i++) {
      const rowBefore = Math.floor(places[i - 1]!.z / cell);
      const row = Math.floor(places[i]!.z / cell);
      expect(row).toBeGreaterThanOrEqual(rowBefore);
      if (row === rowBefore) expect(places[i]!.x).toBeGreaterThan(places[i - 1]!.x);
    }
  });

  it('y is heightAt where given', () => {
    const heightAt = (x: number, z: number) => x * 0.5 - z * 0.25;
    const hilly = new Scatter({...forestOptions, heightAt});
    const places = hilly.placesWithin(0, 0, 120, 120);

    expect(places.length).toBeGreaterThan(0);
    for (const {x, y, z} of places) expect(y).toBe(heightAt(x, z));
    for (const {y} of forest.placesWithin(0, 0, 120, 120)) expect(y).toBe(0);
  });

  it('places without groves draw their species by weight, at age 0', () => {
    const places = grass.placesWithin(0, 0, 40, 40);
    const flowers = places.filter(({species}) => species === 'flower').length;

    expect(flowers).toBeGreaterThan(0);
    expect(places.length - flowers).toBeGreaterThan(4 * flowers);
    for (const {age} of places) expect(age).toBe(0);
  });

  it('an empty rectangle answers no places', () => {
    expect(forest.placesWithin(10, -50, 10, 50)).toEqual([]);
    expect(forest.placesWithin(-50, 3.5, 50, 3.5)).toEqual([]);
  });

  it('refuses coordinates that are not finite and a rectangle that ends before it starts', () => {
    expect(() => forest.placesWithin(Number.NaN, 0, 1, 1)).toThrow('Scatter#placesWithin(): x0 must be a finite number');
    expect(() => forest.placesWithin(0, 0, 1, Infinity)).toThrow('Scatter#placesWithin(): z1 must be a finite number');
    expect(() => forest.placesWithin(5, 0, 3, 1)).toThrow(
      'Scatter#placesWithin(): x0 must be a number not larger than x1, got 5 and 3',
    );
    expect(() => forest.placesWithin(0, 2, 1, -1)).toThrow(
      'Scatter#placesWithin(): z0 must be a number not larger than z1, got 2 and -1',
    );
  });
});

describe('Scatter#placesOfSquare and Scatter#squareJob', () => {
  it('placesOfSquare is placesWithin of the square', () => {
    expect(forest.placesOfSquare(-1, 2, 60)).toEqual(forest.placesWithin(-60, 120, 0, 180));
  });

  it('squareJob answers what placesOfSquare does', () => {
    const expected = forest.placesOfSquare(1, -1, 120);
    const clock = stubClock();
    const job = forest.squareJob(1, -1, 120);
    let steps = 0;
    while (!job.step(clock.now + 1)) {
      steps++;
      expect(job.done).toBe(false);
      expect(job.places).toEqual([]);
    }

    expect(steps).toBeGreaterThan(50);
    expect(clock.reads).toBe(steps + 1);
    expect(job.done).toBe(true);
    expect(job.places).toEqual(expected);
    expect(job.step(clock.now + 1)).toBe(true);
  });

  it('a step with a past deadline works one row', () => {
    const job = grass.squareJob(0, 0, 120);
    const densityAt = vi.spyOn(grass, 'densityAt');
    const clock = stubClock();
    const cell = 0.6 / Math.SQRT2;
    const width = Math.floor((120 + 1.4) / cell) - Math.floor(-1.4 / cell) + 1;

    expect(job.step(-Infinity)).toBe(false);
    expect(clock.reads).toBe(1);
    expect(densityAt).toHaveBeenCalledTimes(width);
    expect(job.step(clock.now - 10)).toBe(false);
    expect(clock.reads).toBe(2);
    expect(densityAt).toHaveBeenCalledTimes(2 * width);
  });

  it('a job of the grass works past its deadline by at most one row', () => {
    const clock = stubClock();
    const oneRowAtATime = grass.squareJob(0, 0, 120);
    let rows = 1;
    while (!oneRowAtATime.step(-Infinity)) rows++;
    expect(clock.reads).toBe(rows);

    const job = grass.squareJob(0, 0, 120);
    const readsBefore = clock.reads;
    let k = -2;
    for (;;) {
      const deadline = clock.now + k;
      const start = clock.now;
      const done = job.step(deadline);
      const reads = clock.now - start;
      expect(reads).toBeGreaterThanOrEqual(1);
      if (done) break;
      // the reads answered start + 1 … start + reads: only the last one at or past the deadline
      expect(start + reads).toBeGreaterThanOrEqual(deadline);
      expect(start + reads - 1 < deadline || reads === 1).toBe(true);
      k = ((k + 4) % 9) - 2;
    }

    expect(clock.reads - readsBefore).toBe(rows);
    expect(job.places).toEqual(oneRowAtATime.places);
  });

  it('times a square of the grass', () => {
    const start = performance.now();
    const places = grass.placesOfSquare(0, 0, 120);
    const ms = performance.now() - start;
    // biome-ignore lint/suspicious/noConsole: the timing is read off the spec's output, not asserted
    console.log(`placesOfSquare(0, 0, 120) of the grass: ${places.length} places in ${ms.toFixed(1)} ms`);

    expect(places.length).toBeGreaterThan(3000);
  });

  it('refuses a col or row that is no whole number and a size that is not positive', () => {
    expect(() => forest.squareJob(1.5, 0, 10)).toThrow('Scatter#squareJob(): col must be a whole number');
    expect(() => forest.squareJob(0, Number.NaN, 10)).toThrow('Scatter#squareJob(): row must be a whole number');
    expect(() => forest.squareJob(0, 0, 0)).toThrow('Scatter#squareJob(): size must be a finite number above 0');
    expect(() => forest.placesOfSquare(0, 0.5, 10)).toThrow('Scatter#placesOfSquare(): row must be a whole number');
    expect(() => forest.placesOfSquare(0, 0, Infinity)).toThrow('Scatter#placesOfSquare(): size must be a finite number above 0');
  });

  it('refuses a deadline that is no number', () => {
    const job = forest.squareJob(0, 0, 10);

    expect(() => job.step(Number.NaN)).toThrow('ScatterJob#step(): deadline must be a number, got NaN');
    expect(() => job.step('soon' as unknown as number)).toThrow('ScatterJob#step(): deadline must be a number');
  });
});

describe('ScatterJob after a throw', () => {
  it('a job that threw in a step refuses every later step', () => {
    let calls = 0;
    const flaky = new Scatter({
      seed: 4,
      density: {
        fn: () => {
          if (++calls === 40) throw new Error('flaky density');
          return 1;
        },
      },
      spacing: [2, 2],
      species: {grass: 1},
    });
    const job = flaky.squareJob(0, 0, 60);

    expect(() => job.step(Infinity)).toThrow('flaky density');
    expect(() => job.step(Infinity)).toThrow(
      'ScatterJob#step(): the job threw in an earlier step and cannot go on — start a new squareJob()',
    );
    expect(job.done).toBe(false);
  });
});

describe('Scatter heightAt', () => {
  it('refuses an answer that is not a finite number', () => {
    for (const answer of [Number.NaN, undefined, Infinity, '3']) {
      const bumpy = new Scatter({seed: 4, spacing: [2, 2], species: {grass: 1}, heightAt: () => answer as number});

      expect(() => bumpy.placesWithin(0, 0, 20, 20)).toThrow(/^Scatter: heightAt must answer a finite number, got /);
    }
  });

  it('is 0 where no heightAt is given', () => {
    const flat = new Scatter({seed: 4, spacing: [2, 2], species: {grass: 1}});

    expect(flat.placesWithin(0, 0, 20, 20).every((place) => place.y === 0)).toBe(true);
  });
});
