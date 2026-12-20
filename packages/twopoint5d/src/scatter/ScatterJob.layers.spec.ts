import {afterEach, describe, expect, it, vi} from 'vitest';
import {Scatter, type ScatterOptions, type ScatterPlace} from './Scatter.js';
import {nearPlaces, placeInRing} from './ScatterJob.js';

// the trees of §3 and their undergrowth: grass and flowers under the trees, clear of the trunks, and
// lanterns that gather at the trunks
const trees = new Scatter({
  seed: 7,
  density: {scale: 180, octaves: 3, clearings: 0.3},
  groves: {size: 60, mix: 8, species: {oak: 3, fir: 2, birch: 1}},
  spacing: [3, 9],
  scale: {range: [0.7, 1.3], byAge: true},
});
const lantern = {weight: 1, around: {scatter: trees, from: 0.8, to: 2.5, weight: 0.6}};
const grassOptions: ScatterOptions = {
  seed: 8,
  density: {scale: 40, octaves: 2},
  spacing: [0.6, 1.4],
  species: {grass: 8, flower: 1, lantern},
  under: {scatter: trees, shade: 0.8},
  avoid: {scatter: trees, radius: 0.8},
};
const grass = new Scatter(grassOptions);
// the grass of §4 at full density, so that a candidate stands wherever its layers let it
const meadow = (extra: Partial<ScatterOptions>) => new Scatter({seed: 8, spacing: [0.6, 1.4], species: {grass: 1}, ...extra});

// trees that stand at full density west of x = 0 and nowhere east of it
const westWood = new Scatter({seed: 11, density: {fn: (x) => (x < 0 ? 1 : 0)}, spacing: [3, 9], species: {oak: 1}});

const byZX = (places: readonly ScatterPlace[]) => [...places].sort((a, b) => a.z - b.z || a.x - b.x);
const d2 = (a: {x: number; z: number}, b: {x: number; z: number}) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);
const nearest2 = (place: {x: number; z: number}, others: readonly ScatterPlace[]) =>
  others.reduce((least, other) => Math.min(least, d2(place, other)), Infinity);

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

describe('Scatter layers avoid and around', () => {
  it('the union of two rectangles answers the places of both, with under, avoid and around', () => {
    const cases: {rectangle: [number, number, number, number]; xs: number[]; zs: number[]}[] = [
      // straddling the origin: negative and fractional borders
      {rectangle: [-13.1, -7.9, 21.7, 18.3], xs: [-3.3, 0, 4.44], zs: [-0.5, 0, 0.7]},
      // among dense trees, so that avoid and around turn many candidates
      {rectangle: [37.3, 157.9, 75.1, 185.3], xs: [50.25, 60], zs: [170, 171.7]},
      // far from the origin, where a coordinate keeps fewer bits after the point
      {rectangle: [1e5 - 180.3, 1e5 + 29.7, 1e5 - 149.9, 1e5 + 55.2], xs: [1e5 - 165.25], zs: [1e5 + 42.5]},
    ];
    for (const {rectangle, xs, zs} of cases) {
      const [x0, z0, x1, z1] = rectangle;
      const whole = byZX(grass.placesWithin(x0, z0, x1, z1));

      expect(whole.length).toBeGreaterThan(50);
      expect(whole.some(({species}) => species === 'lantern')).toBe(true);
      for (const xm of xs) {
        expect(byZX([...grass.placesWithin(x0, z0, xm, z1), ...grass.placesWithin(xm, z0, x1, z1)])).toEqual(whole);
      }
      for (const zm of zs) {
        expect(byZX([...grass.placesWithin(x0, z0, x1, zm), ...grass.placesWithin(x0, zm, x1, z1)])).toEqual(whole);
      }
    }
    expect(trees.placesWithin(37.3, 157.9, 75.1, 185.3).length).toBeGreaterThan(30);
    expect(trees.placesWithin(1e5 - 180.3, 1e5 + 29.7, 1e5 - 149.9, 1e5 + 55.2).length).toBeGreaterThan(5);
  });

  it('no undergrowth place within avoid.radius of a tree', () => {
    const [x0, z0, x1, z1] = [-60, -60, 60, 60];
    const near = trees.placesWithin(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
    const places = grass.placesWithin(x0, z0, x1, z1);

    expect(near.length).toBeGreaterThan(50);
    expect(places.length).toBeGreaterThan(3000);
    for (const place of places) expect(nearest2(place, near)).toBeGreaterThanOrEqual(0.8 * 0.8);
    // without avoid, grass stands in the trunks
    const free = new Scatter({...grassOptions, avoid: undefined});
    expect(free.placesWithin(x0, z0, x1, z1).some((place) => nearest2(place, near) < 0.8 * 0.8)).toBe(true);
  });

  it('avoid keeps radius units from every tree whatever its scale', () => {
    const clear = meadow({avoid: {scatter: trees, radius: 0.8}});
    const near = trees.placesWithin(-155, -155, 155, 155);
    const places = clear.placesWithin(-150, -150, 150, 150);
    const big = near.filter(({x, z, scale}) => scale > 1.1 && Math.abs(x) < 148 && Math.abs(z) < 148);
    const small = near.filter(({x, z, scale}) => scale < 0.9 && Math.abs(x) < 148 && Math.abs(z) < 148);

    expect(big.length).toBeGreaterThan(5);
    expect(small.length).toBeGreaterThan(5);
    const closest = (tree: ScatterPlace) => nearest2(tree, places);
    for (const tree of [...big, ...small]) expect(closest(tree)).toBeGreaterThanOrEqual(0.8 * 0.8);
    // the radius is not grown with the tree: the grass comes as near to a big tree as to a small one
    expect(Math.min(...big.map(closest))).toBeLessThan(0.9 * 0.9);
  });

  it('lanterns gather at the trunks', () => {
    // the same undergrowth with lanterns that do not gather: the share of lanterns near a trunk rises
    const control = new Scatter({...grassOptions, species: {grass: 8, flower: 1, lantern: 1}});
    const [x0, z0, x1, z1] = [-60, -60, 60, 60];
    const near = trees.placesWithin(x0 - 3, z0 - 3, x1 + 3, z1 + 3);
    const shareNear = (scatter: Scatter) => {
      const lanterns = scatter.placesWithin(x0, z0, x1, z1).filter(({species}) => species === 'lantern');
      expect(lanterns.length).toBeGreaterThan(100);
      return lanterns.filter((place) => nearest2(place, near) <= 2.5 * 2.5).length / lanterns.length;
    };
    const plain = shareNear(control);

    expect(plain).toBeGreaterThan(0);
    expect(shareNear(grass)).toBeGreaterThanOrEqual(1.5 * plain);
  });

  it('around adds its weight once, from from to to of a place of the other scatter', () => {
    // a ground of density 0: only around lets a candidate stand
    const ring = meadow({density: {fn: () => 0}, around: {scatter: trees, from: 0.8, to: 2.5, weight: 1}});
    const near = trees.placesWithin(-64, -64, 64, 64);
    const places = ring.placesWithin(-60, -60, 60, 60);

    expect(places.length).toBeGreaterThan(200);
    for (const place of places) {
      expect(near.some((tree) => d2(place, tree) >= 0.8 * 0.8 && d2(place, tree) <= 2.5 * 2.5)).toBe(true);
      // the spacing is that of densityAt(), which leaves around out
      expect(ring.spacingAt(place.x, place.z)).toBe(1.4);
    }
  });

  it('around adds its weight once however many places lie in reach', () => {
    // among dense trees: 0.1 + 0.3 within reach of one tree or of two, against a density that is 0.4
    // within reach of any tree and 0.1 elsewhere; one spacing, so that only the stand test can differ
    const [x0, z0, x1, z1] = [37.3, 157.9, 75.1, 185.3];
    const near = trees.placesWithin(x0 - 6, z0 - 6, x1 + 6, z1 + 6);
    // the squared distance as placeInRing() computes it, so that both answer the same bits
    const inReach = (x: number, z: number) =>
      near.filter((tree) => {
        const dx = tree.x - x;
        const dz = tree.z - z;
        const distance2 = dx * dx + dz * dz;
        return distance2 >= 0.8 * 0.8 && distance2 <= 2.5 * 2.5;
      }).length;
    const once = new Scatter({
      seed: 5,
      spacing: [1, 1],
      species: {grass: 1},
      density: {fn: () => 0.1},
      around: {scatter: trees, from: 0.8, to: 2.5, weight: 0.3},
    });
    const expected = new Scatter({
      seed: 5,
      spacing: [1, 1],
      species: {grass: 1},
      density: {fn: (x, z) => (inReach(x, z) > 0 ? 0.1 + 0.3 : 0.1)},
    });
    const places = once.placesWithin(x0, z0, x1, z1);

    expect(places.filter(({x, z}) => inReach(x, z) >= 2).length).toBeGreaterThan(20);
    expect(places).toEqual(expected.placesWithin(x0, z0, x1, z1));
  });

  it('a layer over ground without trees changes nothing', () => {
    const [x0, z0, x1, z1] = [-598, -198, -582, -182];
    expect(trees.placesWithin(x0 - 6, z0 - 6, x1 + 6, z1 + 6)).toEqual([]);
    const plain = new Scatter({...grassOptions, avoid: undefined, species: {grass: 8, flower: 1, lantern: 1}});
    const places = grass.placesWithin(x0, z0, x1, z1);

    expect(places.length).toBeGreaterThan(40);
    expect(places).toEqual(plain.placesWithin(x0, z0, x1, z1));
    expect(grass.placesOfSquare(-37, -12, 16)).toEqual(plain.placesOfSquare(-37, -12, 16));
  });

  it('two layers on one scatter share its places', () => {
    const both = meadow({avoid: {scatter: trees, radius: 0.8}, around: {scatter: trees, from: 0.8, to: 2.5, weight: 0.6}});
    const aroundOnly = meadow({around: {scatter: trees, from: 0.8, to: 2.5, weight: 0.6}});
    const densityAt = vi.spyOn(trees, 'densityAt');
    both.placesWithin(0, 0, 30, 30);
    const callsOfBoth = densityAt.mock.calls.length;
    densityAt.mockClear();
    aroundOnly.placesWithin(0, 0, 30, 30);

    expect(callsOfBoth).toBeGreaterThan(0);
    expect(densityAt.mock.calls.length).toBe(callsOfBoth);
    densityAt.mockClear();
    both.findPlace(10, 10, 3, () => true);
    const callsOfFind = densityAt.mock.calls.length;
    densityAt.mockClear();
    aroundOnly.findPlace(10, 10, 3, () => true);
    expect(callsOfFind).toBeGreaterThan(0);
    expect(densityAt.mock.calls.length).toBe(callsOfFind);
  });

  it('a species layer of a species that does not stand changes nothing', () => {
    // groves of 400 units: the rectangle lies in a grove of grass, the moss stands elsewhere
    const moss = {weight: 1, avoid: {scatter: trees, radius: 3}, under: {scatter: trees, shade: -1}};
    const layered = new Scatter({seed: 8, spacing: [0.6, 1.4], groves: {size: 400, species: {grass: 1, moss}}});
    const plain = new Scatter({seed: 8, spacing: [0.6, 1.4], groves: {size: 400, species: {grass: 1, moss: 1}}});
    const [x0, z0, x1, z1] = [-700, -200, -660, -160];
    const places = plain.placesWithin(x0, z0, x1, z1);

    expect(trees.placesWithin(x0, z0, x1, z1).length).toBeGreaterThan(20);
    expect(places.length).toBeGreaterThan(1000);
    expect(places.every(({species}) => species === 'grass')).toBe(true);
    expect(layered.placesWithin(x0, z0, x1, z1)).toEqual(places);
  });

  it("a species without its own avoid follows the scatter's, one with its own avoid follows its own", () => {
    const undergrowth = meadow({
      species: {grass: 1, fern: {weight: 1, avoid: {scatter: trees, radius: 2}}},
      avoid: {scatter: trees, radius: 0.8},
    });
    const near = trees.placesWithin(-64, -64, 64, 64);
    const places = undergrowth.placesWithin(-60, -60, 60, 60);
    const grassNear = places.filter(({species}) => species === 'grass').map((place) => nearest2(place, near));
    const fernNear = places.filter(({species}) => species === 'fern').map((place) => nearest2(place, near));

    expect(grassNear.length).toBeGreaterThan(1000);
    expect(fernNear.length).toBeGreaterThan(1000);
    for (const distance2 of grassNear) expect(distance2).toBeGreaterThanOrEqual(0.8 * 0.8);
    for (const distance2 of fernNear) expect(distance2).toBeGreaterThanOrEqual(2 * 2);
    expect(grassNear.some((distance2) => distance2 < 1.5 * 1.5)).toBe(true);
  });

  it("a species without its own under follows the scatter's, one with its own under follows its own", () => {
    // under the full density west of x = 0 the grass reads 0, the fern of the shade twice its own
    const undergrowth = meadow({
      density: {fn: () => 0.4},
      species: {grass: 1, fern: {weight: 1, under: {scatter: westWood, shade: -1}}},
      under: {scatter: westWood, shade: 1},
    });
    const places = undergrowth.placesWithin(-40, -20, 40, 20);
    const west = places.filter(({x}) => x < 0);
    const east = places.filter(({x}) => x >= 0);

    expect(west.length).toBeGreaterThan(150);
    expect(west.every(({species}) => species === 'fern')).toBe(true);
    expect(east.filter(({species}) => species === 'grass').length).toBeGreaterThan(150);
    expect(east.filter(({species}) => species === 'fern').length).toBeGreaterThan(150);
    // densityAt() and spacingAt() stay those of the scatter: its own under, not the fern's
    expect(undergrowth.densityAt(-10, 3)).toBe(0);
    expect(undergrowth.spacingAt(-10, 3)).toBe(1.4);
    for (const {x, z} of west) expect(undergrowth.spacingAt(x, z)).toBe(1.4);
  });
});

describe('placeInRing', () => {
  // one place at (3, 4): a squared distance of 25 from the origin
  const near = nearPlaces([{x: 3, y: 0, z: 4, yaw: 0, scale: 1, species: 'oak', age: 0}], [-10, -10, 10, 10], 5);

  it('takes to in where it is included, as around does', () => {
    expect(placeInRing(near, 0, 0, 0, 25, true)).toBe(true);
    expect(placeInRing(near, 0, 0, 0, 24.999999, true)).toBe(false);
  });
  it('takes from in, as around does', () => {
    expect(placeInRing(near, 0, 0, 25, 36, true)).toBe(true);
    expect(placeInRing(near, 0, 0, 25.000001, 36, true)).toBe(false);
  });
  it('leaves to out where it is not included, as avoid does with its radius', () => {
    expect(placeInRing(near, 0, 0, 0, 25, false)).toBe(false);
    expect(placeInRing(near, 0, 0, 0, 25.000001, false)).toBe(true);
  });
  it('finds a place in a bucket beside the one of the point', () => {
    // a lattice of 100 places 2 apart and one at (0.1, 0.1): buckets 2 wide, the point in another
    const lattice: ScatterPlace[] = [{x: 0.1, y: 0, z: 0.1, yaw: 0, scale: 1, species: 'oak', age: 0}];
    for (let x = -9; x < 10; x += 2) for (let z = -9; z < 10; z += 2) lattice.push({...lattice[0]!, x, z});
    const buckets = nearPlaces(lattice, [-10, -10, 10, 10], 1);

    expect(buckets.cols).toBe(11);
    expect(Math.floor((-0.1 - buckets.x0) / buckets.size)).not.toBe(Math.floor((0.1 - buckets.x0) / buckets.size));
    expect(placeInRing(buckets, -0.1, -0.1, 0, 0.1, false)).toBe(true);
    expect(placeInRing(buckets, -0.1, -0.1, 0, 0.07, false)).toBe(false);
    // no places: a bucket as wide as the rectangle, however near the reach — not a million of them
    expect(nearPlaces([], [-10, -10, 10, 10], 0.01).start.length).toBeLessThanOrEqual(5);
  });
});

describe('Scatter layers in a chain', () => {
  it('an undergrowth of an undergrowth is seamless and answers the same in steps', () => {
    // flowers clear of the grass, which keeps clear of the trees
    const flowers = new Scatter({seed: 9, spacing: [1, 2], species: {flower: 1}, avoid: {scatter: grass, radius: 0.5}});
    const [x0, z0, x1, z1] = [-11.3, -6.2, 13.9, 9.4];
    const whole = byZX(flowers.placesWithin(x0, z0, x1, z1));
    const near = grass.placesWithin(x0 - 1, z0 - 1, x1 + 1, z1 + 1);

    expect(whole.length).toBeGreaterThan(20);
    for (const place of whole) expect(nearest2(place, near)).toBeGreaterThanOrEqual(0.5 * 0.5);
    expect(byZX([...flowers.placesWithin(x0, z0, 0.3, z1), ...flowers.placesWithin(0.3, z0, x1, z1)])).toEqual(whole);
    const job = flowers.squareJob(0, 0, 10);
    let rows = 1;
    while (!job.step(-Infinity)) rows++;
    // the rows of the grass's inner job of the trees among them
    expect(rows).toBeGreaterThan(100);
    expect(job.places).toEqual(flowers.placesOfSquare(0, 0, 10));
  });
});

describe('Scatter layers in steps', () => {
  it('squareJob answers what placesOfSquare does with layers', () => {
    const expected = grass.placesOfSquare(2, 5, 30);
    const clock = stubClock();
    const job = grass.squareJob(2, 5, 30);
    let steps = 0;
    while (!job.step(clock.now + 1)) {
      steps++;
      expect(job.places).toEqual([]);
    }

    expect(expected.length).toBeGreaterThan(100);
    expect(clock.reads).toBe(steps + 1);
    expect(job.places).toEqual(expected);
  });

  it('a job with layers works past its deadline by at most one row', () => {
    const clock = stubClock();
    const oneRowAtATime = grass.squareJob(0, 0, 30);
    let rows = 1;
    while (!oneRowAtATime.step(-Infinity)) rows++;
    expect(clock.reads).toBe(rows);
    // the rows of the inner job of the trees count as rows too
    const plain = new Scatter({...grassOptions, under: undefined, avoid: undefined, species: {grass: 1}}).squareJob(0, 0, 30);
    let plainRows = 1;
    while (!plain.step(-Infinity)) plainRows++;
    expect(rows).toBeGreaterThan(plainRows);

    const job = grass.squareJob(0, 0, 30);
    const readsBefore = clock.reads;
    let k = -2;
    for (;;) {
      const deadline = clock.now + k;
      const start = clock.now;
      const done = job.step(deadline);
      const reads = clock.now - start;
      expect(reads).toBeGreaterThanOrEqual(1);
      if (done) break;
      expect(start + reads).toBeGreaterThanOrEqual(deadline);
      expect(start + reads - 1 < deadline || reads === 1).toBe(true);
      k = ((k + 4) % 9) - 2;
    }

    expect(clock.reads - readsBefore).toBe(rows);
    expect(job.places).toEqual(oneRowAtATime.places);
  });

  it('a job that threw in its inner job refuses later steps', () => {
    let calls = 0;
    const flakyTrees = new Scatter({
      seed: 4,
      density: {
        fn: () => {
          if (++calls === 40) throw new Error('flaky trees');
          return 1;
        },
      },
      spacing: [3, 3],
      species: {oak: 1},
    });
    const undergrowth = meadow({avoid: {scatter: flakyTrees, radius: 1}});
    const job = undergrowth.squareJob(0, 0, 30);

    expect(() => job.step(Infinity)).toThrow('flaky trees');
    expect(() => job.step(Infinity)).toThrow(
      'ScatterJob#step(): the job threw in an earlier step and cannot go on — start a new squareJob()',
    );
    expect(job.done).toBe(false);
    expect(job.places).toEqual([]);
  });

  it('times a square of the layered grass', () => {
    const start = performance.now();
    const places = grass.placesOfSquare(0, 0, 120);
    const ms = performance.now() - start;
    // biome-ignore lint/suspicious/noConsole: the timing is read off the spec's output, not asserted
    console.log(`placesOfSquare(0, 0, 120) of the layered grass: ${places.length} places in ${ms.toFixed(1)} ms`);

    expect(places.length).toBeGreaterThan(3000);
  });
});

// the grids of the jobs as they are made: a ScatterJob news a Float64Array by its global name
function trackGrids(): WeakRef<Float64Array>[] {
  const grids: WeakRef<Float64Array>[] = [];
  vi.stubGlobal(
    'Float64Array',
    class extends Float64Array {
      constructor(length: number) {
        super(length);
        grids.push(new WeakRef(this));
      }
    },
  );
  return grids;
}

describe('ScatterJob memory with layers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('allocates its grids and inner jobs on the first step and lets them go when done', async () => {
    const expected = grass.placesOfSquare(0, 0, 30);
    const grids = trackGrids();
    const job = grass.squareJob(0, 0, 30);

    expect(grids).toHaveLength(0);
    expect(job.step(-Infinity)).toBe(false);
    // its own grid and the grid of the inner job of the trees
    expect(grids).toHaveLength(8);
    expect(job.step(Infinity)).toBe(true);
    vi.unstubAllGlobals();

    const {gc} = globalThis as {gc?: () => void};
    expect(gc).toBeTypeOf('function');
    await new Promise((resolve) => setTimeout(resolve, 0));
    gc!();
    expect(grids.every((grid) => grid.deref() === undefined)).toBe(true);
    expect(job.places).toEqual(expected);
  });
});

describe('Scatter#findPlace with layers', () => {
  it('findPlace honours avoid and around', () => {
    const near = trees.placesWithin(-80, -80, 80, 80);
    const clear = meadow({avoid: {scatter: trees, radius: 0.8}});
    const free = meadow({});
    const tree = near.find(({x, z}) => Math.abs(x) < 70 && Math.abs(z) < 70)!;
    const answer = clear.findPlace(tree.x, tree.z, 3, () => true);

    // without avoid, the nearest candidate stands in the trunk
    expect(d2(free.findPlace(tree.x, tree.z, 3, () => true)!, tree)).toBeLessThan(0.8 * 0.8);
    expect(answer).toBeDefined();
    expect(nearest2(answer!, near)).toBeGreaterThanOrEqual(0.8 * 0.8);
    expect(clear.findPlace(tree.x, tree.z, 3, () => true)).toEqual(answer);

    const ring = meadow({density: {fn: () => 0}, around: {scatter: trees, from: 0.8, to: 2.5, weight: 1}});
    const inRing = ring.findPlace(tree.x, tree.z, 3, () => true);
    expect(inRing).toBeDefined();
    expect(near.some((other) => d2(inRing!, other) >= 0.8 * 0.8 && d2(inRing!, other) <= 2.5 * 2.5)).toBe(true);
    expect(ring.findPlace(tree.x, tree.z, 3, () => true)).toEqual(inRing);
    expect(ring.findPlace(-590, -190, 5, () => true)).toBeUndefined();
  });
});
