import {uniform} from 'three/tsl';
import {type Node, type Texture, Vector2} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {evaluateNode, textureNodesOf} from '../testing/spriteGraph.js';
import {GUST_TEXELS} from './gustNoise.js';
import {Wind, WindInternals, type WindSettings} from './Wind.js';

const at = (x: number, z: number) => uniform(new Vector2(x, z)) as unknown as Node<'vec2'>;

const EIGHT = Array.from({length: 8}, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)] as const);

/** The mean of what `f` answers over places all over the land, further apart than a gust is long. */
const overTheLand = (f: (x: number, z: number) => number, count = 60) => {
  let sum = 0;
  for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) sum += f(i * 61.7 - 1800, j * 73.3 - 2100);
  return sum / count ** 2;
};

describe('new Wind()', () => {
  it('blows along +x at half strength by default', () => {
    const wind = new Wind();
    expect([wind.x, wind.z, wind.strength]).toEqual([1, 0, 0.5]);
  });

  it('takes a direction of any length and answers it at length 1', () => {
    for (const scale of [1e-200, 1, 1e200]) {
      const wind = new Wind({direction: [3 * scale, -4 * scale]});
      expect(wind.x).toBeCloseTo(0.6, 12);
      expect(wind.z).toBeCloseTo(-0.8, 12);
      expect(evaluateNode(wind.directionNode)).toEqual([wind.x, wind.z]);
    }
  });

  it.each<[string, unknown, string]>([
    ['options that are no object', 'storm', 'new Wind(): the options must be an object, got "storm"'],
    ['a direction that is no pair', {direction: [1]}, 'new Wind(): direction must be a pair [x, z] of numbers, got [1]'],
    ['a direction that is not finite', {direction: [1, NaN]}, 'new Wind(): direction[1] must be a finite number, got NaN'],
    ['a direction of length 0', {direction: [0, 0]}, 'new Wind(): direction must have a length above 0, got [0, 0]'],
    ['a strength above 1', {strength: 1.1}, 'new Wind(): strength must be a finite number from 0 to 1, got 1.1'],
    ['a strength that is no number', {strength: '1'}, 'new Wind(): strength must be a finite number from 0 to 1, got "1"'],
    ['a speed that is no pair', {speed: 4}, 'new Wind(): speed must be a pair [breeze, storm] of numbers, got 4'],
    ['a speed below 0', {speed: [4, -1]}, 'new Wind(): speed[1] must be a finite number of 0 or more, got -1'],
    ['a size of 0', {size: 0}, 'new Wind(): size must be a finite number above 0, got 0'],
  ])('refuses %s', (_, options, message) => {
    expect(() => new Wind(options as WindSettings)).toThrow(message);
  });
});

describe('Wind#strength', () => {
  it('refuses a value outside 0 to 1 and keeps the old one', () => {
    const wind = new Wind({strength: 0.3});
    for (const value of [-0.1, 1.01, NaN, Infinity]) {
      expect(() => (wind.strength = value)).toThrow('Wind: strength must be a finite number from 0 to 1');
    }
    expect(wind.strength).toBe(0.3);
  });

  it('is followed by its node', () => {
    const wind = new Wind();
    wind.strength = 0.8;
    expect(evaluateNode(wind.strengthNode)).toBe(0.8);
  });

  it('changed after an hour moves no gust', () => {
    // what the strength changes by a hair, the gust may change by a hair: a gust that had jumped would be
    // another one altogether
    const wind = new Wind({strength: 0.5});
    for (let i = 0; i < 3600; i++) wind.update(1);
    const before = overTheLand((x, z) => wind.gustAt(x, z));
    let largest = 0;
    const gusts = new Map<number, number>();
    for (let x = 0; x < 2000; x += 7) gusts.set(x, wind.gustAt(x, 31));
    wind.strength = 0.501;
    for (const [x, gust] of gusts) largest = Math.max(largest, Math.abs(wind.gustAt(x, 31) - gust));
    expect(before).toBeGreaterThan(0.1);
    expect(largest).toBeLessThan(0.01);
  });

  it('gives a stage at the origin its share of the gusts, whichever way it blows', () => {
    for (const direction of [
      [1, 0],
      [-1, 0],
      [0.85, 0.53],
    ] as const) {
      const wind = new Wind({direction, strength: 1, size: 12, speed: [3, 10]});
      let gusty = 0;
      const frames = 6000;
      for (let i = 0; i < frames; i++) {
        wind.update(0.05);
        if (wind.gustAt(0, 0) > 0.5) gusty++;
      }
      // a third of the land lies in gusts in a storm
      expect(gusty / frames).toBeGreaterThan(0.25);
      expect(gusty / frames).toBeLessThan(0.5);
    }
  });

  it('has more of the land in gusts the harder it blows', () => {
    const wind = new Wind();
    const shares = [0, 0.5, 1].map((strength) => {
      wind.strength = strength;
      return overTheLand((x, z) => (wind.gustAt(x, z) > 0.5 ? 1 : 0));
    });
    expect(shares[0]).toBeGreaterThan(0.04);
    expect(shares[1]).toBeGreaterThan(shares[0]! * 1.5);
    expect(shares[2]).toBeGreaterThan(shares[1]! * 1.3);
    expect(shares[2]).toBeLessThan(0.5);
  });
});

describe('Wind#update()', () => {
  it.each(EIGHT)('carries a gust downwind, along (%f, %f)', (x, z) => {
    const wind = new Wind({direction: [x, z], strength: 0.5, speed: [10, 10]});
    // a second at 10 units a second: the gust of a place stands 10 units downwind
    const places = Array.from({length: 3600}, (_, i) => [(i % 60) * 53.1, Math.floor(i / 60) * 47.9] as const);
    const before = places.map(([px, pz]) => wind.gustAt(px, pz));
    wind.update(1);
    const apart = (way: number) =>
      places.reduce((sum, [px, pz], i) => sum + Math.abs(wind.gustAt(px + x * way, pz + z * way) - before[i]!), 0) /
      places.length;
    // the ripples run ahead of the fronts, so the gust has changed a little on its way
    expect(apart(10)).toBeLessThan(apart(0) / 2);
    expect(apart(10)).toBeLessThan(apart(-10) / 2);
    expect(apart(10)).toBeLessThan(apart(20) / 2);
  });

  it('runs faster in a storm', () => {
    const runOf = (strength: number) => {
      const wind = new Wind({strength, speed: [2, 8], size: 100});
      wind.update(1);
      return wind;
    };
    // a wind of one speed that has come as far
    const as = (strength: number, way: number) => {
      const wind = new Wind({strength, speed: [way, way], size: 100});
      wind.update(1);
      return wind;
    };
    for (const [strength, way] of [
      [0, 2],
      [0.5, 5],
      [1, 8],
    ] as const) {
      expect(runOf(strength).gustAt(12, 34)).toBeCloseTo(as(strength, way).gustAt(12, 34), 12);
    }
  });

  it('by 0 seconds moves nothing', () => {
    const wind = new Wind();
    wind.update(3);
    const {gust, revision} = {gust: wind.gustAt(5, 6), revision: WindInternals.revision(wind)};
    wind.update(0);
    expect(wind.gustAt(5, 6)).toBe(gust);
    expect(WindInternals.revision(wind)).toBe(revision);
  });

  it('keeps the way short however long it blows', () => {
    const wind = new Wind({strength: 1});
    wind.update(1e6);
    const [fronts, ripples, sway] = evaluateNode((WindInternals.swayNode(wind) as unknown as {node: Node}).node) as number[];
    expect(fronts).toBeGreaterThanOrEqual(0);
    expect(fronts).toBeLessThan(1);
    expect(ripples).toBeLessThan(1);
    expect(sway).toBeLessThan(2 * Math.PI);
  });

  it('refuses seconds that are not finite or below 0', () => {
    const wind = new Wind();
    expect(() => wind.update(-1)).toThrow('Wind#update(): seconds must be a finite number of 0 or more, got -1');
    expect(() => wind.update(NaN)).toThrow('Wind#update(): seconds must be a finite number of 0 or more, got NaN');
  });
});

describe('Wind#drift', () => {
  it('is the way the gusts have come, whatever the strength was on it', () => {
    const wind = new Wind({direction: [3, 4], strength: 0, speed: [2, 8], size: 100});
    expect(wind.drift).toBe(0);
    wind.update(3);
    expect(wind.drift).toBeCloseTo(6, 12);
    wind.strength = 1;
    expect(wind.drift).toBeCloseTo(6, 12);
    wind.update(0.5);
    expect(wind.drift).toBeCloseTo(10, 12);

    // as far in one go at one speed: the same gusts
    const straight = new Wind({direction: [3, 4], strength: 1, speed: [10, 10], size: 100});
    straight.update(1);
    for (let i = 0; i < 50; i++) expect(wind.gustAt(i * 31, i * 17)).toBeCloseTo(straight.gustAt(i * 31, i * 17), 10);
  });

  it('goes on where the noise begins anew', () => {
    // the fronts repeat after eight times the size
    const wind = new Wind({speed: [10, 10], size: 10});
    wind.update(20);
    expect(wind.drift).toBeCloseTo(200, 10);
    wind.dispose();
    wind.update(1);
    expect(wind.drift).toBeCloseTo(210, 10);
  });
});

describe('Wind#gustAt()', () => {
  it('answers 0 to 1, smoothly, across the seam of the noise too', () => {
    const wind = new Wind({size: 10, strength: 1});
    // the fronts repeat after 80 units, the ripples after 18.4
    let previous = wind.gustAt(-200, 3);
    let highest = 0;
    let steepest = 0;
    for (let x = -200; x < 200; x += 0.01) {
      const gust = wind.gustAt(x, 3);
      steepest = Math.max(steepest, Math.abs(gust - previous));
      highest = Math.max(highest, gust);
      expect(gust).toBeGreaterThanOrEqual(0);
      previous = gust;
    }
    expect(highest).toBeGreaterThan(0.8);
    expect(highest).toBeLessThanOrEqual(1);
    expect(steepest).toBeLessThan(0.02);
  });

  it('refuses a place that is not finite', () => {
    const wind = new Wind();
    expect(() => wind.gustAt(NaN, 0)).toThrow('Wind#gustAt(): x must be a finite number, got NaN');
    expect(() => wind.gustAt(0, Infinity)).toThrow('Wind#gustAt(): z must be a finite number, got Infinity');
  });
});

describe('Wind#gustNode()', () => {
  it('answers what gustAt() answers', () => {
    // the evaluator reads the nearest texel, gustAt() between them: the browser tests hold the two to 0.02
    const size = 32;
    const wind = new Wind({direction: [0, 1], strength: 0.7, size});
    for (let i = 0; i < 200; i++) {
      const x = i * 37.7;
      const z = i * 19.3;
      expect(Math.abs((evaluateNode(wind.gustNode(at(x, z))) as number) - wind.gustAt(x, z))).toBeLessThan(0.25);
    }
  });

  it('reads one small repeating texture at its finest level', () => {
    const wind = new Wind();
    const nodes = textureNodesOf(wind.gustNode(at(0, 0)));
    const textures = new Set(nodes.map(({value}) => value as Texture));
    expect(textures.size).toBe(1);
    const [{image}] = [...textures] as unknown as [{image: {width: number; data: Uint8Array}}];
    expect(image.width).toBe(GUST_TEXELS);
    expect(image.data).toHaveLength(GUST_TEXELS ** 2 * 2);
  });

  it('refuses what is no node, and any place once disposed', () => {
    const wind = new Wind();
    expect(() => wind.gustNode([1, 2] as unknown as Node<'vec2'>)).toThrow('Wind#gustNode(): xz must be a TSL node, got [1, 2]');
    wind.dispose();
    expect(() => wind.gustNode(at(0, 0))).toThrow('Wind#gustNode(): the wind is disposed');
  });
});

describe('Wind#dispose()', () => {
  it('releases the texture once and leaves the numbers readable', () => {
    const wind = new Wind();
    const [node] = textureNodesOf(wind.gustNode(at(0, 0)));
    const released = vi.fn();
    (node!.value as Texture).addEventListener('dispose', released);
    wind.dispose();
    wind.dispose();
    expect(released).toHaveBeenCalledTimes(1);
    wind.strength = 1;
    wind.update(1);
    expect(wind.gustAt(1, 2)).toBeGreaterThanOrEqual(0);
  });
});
