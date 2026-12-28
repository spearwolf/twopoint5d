import {modelWorldMatrix, modelWorldMatrixInverse, uniform, vec2, vec3, vec4} from 'three/tsl';
import {Matrix4, type Node, Vector2, Vector3} from 'three/webgpu';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {defineMeshKind} from '../meshes/defineMeshKind.js';
import {defineSprite} from '../sprites/defineSprite.js';
import {FlatPlacement} from '../sprites/features/FlatPlacement.js';
import {InstancePosition} from '../sprites/features/InstancePosition.js';
import {QuadSize} from '../sprites/features/QuadSize.js';
import {wave} from '../sprites/features/Wave.js';
import {QuadBase} from '../sprites/SpriteBase.js';
import {defineFeature, MeshOrder, type SpriteFeature} from '../sprites/SpriteFeature.js';
import {evaluateNode, stubShaderContext} from '../testing/spriteGraph.js';
import {type BendByWindOptions, bendByWind, windOf} from './bendByWind.js';
import {Wind} from './Wind.js';

// what three fills in while it renders, as uniforms a spec writes
vi.mock('three/tsl', async (importOriginal) => {
  const tsl = await importOriginal<typeof import('three/tsl')>();
  const three = await import('three/webgpu');
  return {
    ...tsl,
    modelWorldMatrix: tsl.uniform(new three.Matrix4()),
    modelWorldMatrixInverse: tsl.uniform(new three.Matrix4()),
  };
});

type Vec3 = readonly [number, number, number];

interface Values {
  readonly instancePosition?: Vec3;
  readonly uv?: readonly [number, number];
  readonly quadSize?: readonly [number, number];
  readonly windHeight?: number;
  readonly windBend?: readonly [number, number];
}

const matrixOf = (node: unknown) => (node as {value: Matrix4}).value;

/** Stands the mesh at `matrix`, as three does before it draws one. */
const standAt = (matrix: Matrix4) => {
  matrixOf(modelWorldMatrix).copy(matrix);
  matrixOf(modelWorldMatrixInverse).copy(matrix).invert();
};

const bent = (feature: SpriteFeature, position: Vec3, values: Values = {}, mirror?: readonly [number, number]): number[] => {
  const {instancePosition = [0, 0, 0], uv = [0.5, 0], quadSize = [1, 1], windHeight = 1} = values;
  const context = stubShaderContext({
    texCoords: vec4(0, 0, 1, 1) as unknown as Node<'vec4'>,
    ...(mirror != null && {mirror: vec2(...mirror) as unknown as Node<'vec2'>}),
  });
  const attributes: Record<string, unknown> = {
    instancePosition: uniform(new Vector3(...instancePosition)),
    uv: uniform(new Vector2(...uv)),
    quadSize: uniform(new Vector2(...quadSize)),
  };
  const uniforms: Record<string, unknown> = {
    windBend: uniform(new Vector2(...(values.windBend ?? (feature.uniforms!['windBend'] as [number, number])))),
    windHeight: uniform(windHeight),
  };
  return evaluateNode(
    feature.mesh!.transform(vec3(...position) as unknown as Node<'vec3'>, {
      ...context,
      attribute: <T extends string>(name: string) => attributes[name] as Node<T>,
      uniform: <T extends string>(name: string) => uniforms[name] as Node<T>,
    }),
  ) as number[];
};

/** A place that lies in the crest of a gust. */
const crestOf = (wind: Wind): [number, number] => {
  for (let x = 0; x < 5000; x += 3) if (wind.gustAt(x, 0) > 0.999) return [x, 0];
  throw new Error('no gust');
};

afterEach(() => standAt(new Matrix4()));

describe('bendByWind()', () => {
  it('answers one frozen feature per wind and set of options', () => {
    const wind = new Wind();
    expect(bendByWind(wind)).toBe(bendByWind(wind, {weight: 'top', bend: [0.08, 0.5], sway: 0.15}));
    expect(bendByWind(wind)).not.toBe(bendByWind(wind, {weight: 'height'}));
    expect(bendByWind(wind)).not.toBe(bendByWind(wind, {sway: 0}));
    expect(bendByWind(wind)).not.toBe(bendByWind(new Wind()));
    expect(Object.isFrozen(bendByWind(wind))).toBe(true);
    expect(windOf(bendByWind(wind))).toBe(wind);
    expect(windOf(QuadSize)).toBeUndefined();
  });

  it('is a mesh stage at MeshOrder.Offset with the bend and the height as uniforms', () => {
    const wind = new Wind();
    const feature = bendByWind(wind, {weight: 'height', bend: [0.2, 1.4]});
    expect(feature.name).toBe('bendByWind');
    expect(feature.mesh!.order).toBe(MeshOrder.Offset);
    expect(feature.uniforms).toEqual({windBend: [0.2, 1.4], windHeight: 1});
    expect(bendByWind(wind).uniforms).toEqual({windBend: [0.08, 0.5]});
  });

  it.each<[string, () => unknown, string]>([
    ['what is no wind', () => bendByWind({} as Wind), 'bendByWind: the wind must be a Wind, got {}'],
    [
      'options that are no object',
      () => bendByWind(new Wind(), 'top' as never),
      'bendByWind: the options must be an object, got "top"',
    ],
    [
      'a weight it does not know',
      () => bendByWind(new Wind(), {weight: 'uniform'} as unknown as BendByWindOptions),
      `bendByWind: the weight "uniform" is none of 'top', 'height' or 'hang'`,
    ],
    [
      'a bend that is no pair',
      () => bendByWind(new Wind(), {bend: 1} as unknown as BendByWindOptions),
      'bendByWind: bend must be a pair [breeze, storm] of numbers, got 1',
    ],
    [
      'a bend that is not finite',
      () => bendByWind(new Wind(), {bend: [0, NaN]}),
      'bendByWind: bend[1] must be a finite number, got NaN',
    ],
    ['a sway that is not finite', () => bendByWind(new Wind(), {sway: NaN}), 'bendByWind: sway must be a finite number, got NaN'],
  ])('refuses %s', (_, call, message) => {
    expect(call).toThrow(message);
  });

  it('refuses a disposed wind', () => {
    const wind = new Wind();
    wind.dispose();
    expect(() => bendByWind(wind)).toThrow('bendByWind: the wind is disposed');
  });
});

describe('bendByWind() in a kind', () => {
  const wind = new Wind();
  const sprite =
    (...features: SpriteFeature[]) =>
    () =>
      defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, ...features]});

  it('takes a wave that moves the sprite whole beside it, in either order', () => {
    const scroller = wave({weight: 'uniform'});
    expect(sprite(QuadSize, scroller, bendByWind(wind))).not.toThrow();
    expect(sprite(QuadSize, bendByWind(wind), scroller)).not.toThrow();
  });

  it.each(['top', 'height'] as const)("refuses wave({weight: '%s'}) beside it, naming the one to take out", (weight) => {
    const message = `defineSprite: feature "bendByWind": wave({weight: '${weight}'}) sways the kind as well — take the wave out`;
    expect(sprite(QuadSize, wave({weight}), bendByWind(wind))).toThrow(message);
    expect(sprite(QuadSize, bendByWind(wind), wave({weight}))).toThrow(message);
  });

  it('refuses a second one', () => {
    expect(sprite(QuadSize, bendByWind(wind), bendByWind(wind, {weight: 'height'}))).toThrow(
      'a kind bends by one wind — list bendByWind() once',
    );
  });

  it("refuses 'top' beside bendByTracks(), which lays a plant flat, and takes 'height'", () => {
    const tracks = defineFeature({name: 'bendByTracks'});
    const message = "take bendByWind(wind, {weight: 'height'}) and set windHeight to the height of the plant";
    expect(sprite(QuadSize, tracks, bendByWind(wind))).toThrow(message);
    expect(sprite(QuadSize, bendByWind(wind), tracks)).toThrow(message);
    expect(sprite(QuadSize, tracks, bendByWind(wind, {weight: 'height'}))).not.toThrow();
  });

  it("refuses 'top' on a mesh kind and without QuadSize", () => {
    expect(() => defineMeshKind({features: [InstancePosition, bendByWind(wind)]})).toThrow(
      "take bendByWind(wind, {weight: 'height'})",
    );
    expect(sprite(bendByWind(wind))).toThrow("the weight 'top' reads the height of the sprite from QuadSize");
    expect(() => defineMeshKind({features: [InstancePosition, bendByWind(wind, {weight: 'hang'})]})).not.toThrow();
  });
});

describe('the bend', () => {
  const STILL = {sway: 0} as const;

  it('leans three tenths of the bend in a calm and all of it at the crest of a gust', () => {
    const wind = new Wind({strength: 1});
    const feature = bendByWind(wind, {...STILL, weight: 'height', bend: [0, 0.5]});
    const [x, z] = crestOf(wind);
    const [topX] = bent(feature, [x, 10, z], {instancePosition: [x, 0, z], windHeight: 10});
    expect(topX! - x).toBeCloseTo(0.5, 3);

    let calm = 0;
    while (wind.gustAt(calm, 0) > 0) calm += 3;
    const [calmX] = bent(feature, [calm, 10, 0], {instancePosition: [calm, 0, 0], windHeight: 10});
    expect(calmX! - calm).toBeCloseTo(0.15, 3);
  });

  it('goes from the breeze to the storm with the strength', () => {
    const wind = new Wind();
    const feature = bendByWind(wind, {...STILL, weight: 'height', bend: [0.2, 1]});
    for (const strength of [0, 0.5, 1]) {
      wind.strength = strength;
      const [x] = bent(feature, [0, 100, 0], {windHeight: 100});
      expect(x).toBeCloseTo((0.2 + 0.8 * strength) * (0.3 + 0.7 * wind.gustAt(0, 0)), 1);
    }
  });

  it('follows the direction of the wind', () => {
    const wind = new Wind({direction: [-3, 4], strength: 1});
    const [x, , z] = bent(bendByWind(wind, {...STILL, weight: 'height'}), [0, 1, 0]);
    expect(z! / x!).toBeCloseTo(4 / -3, 6);
    expect(z).toBeGreaterThan(0);
  });

  it('blows in the world: a mesh that is turned, scaled and moved bends the same way', () => {
    const wind = new Wind({direction: [1, 0], strength: 1, size: 5});
    const feature = bendByWind(wind, {...STILL, weight: 'height'});
    const matrix = new Matrix4()
      .makeRotationY(Math.PI / 2)
      .scale(new Vector3(2, 2, 2))
      .setPosition(40, 0, 7);
    standAt(matrix);
    const moved = new Vector3(...(bent(feature, [3, 1, 0], {instancePosition: [3, 0, 0]}) as [number, number, number]));
    const from = new Vector3(3, 1, 0).applyMatrix4(matrix);
    const way = moved.applyMatrix4(matrix).sub(from);
    expect(way.x).toBeGreaterThan(0.1);
    expect(way.z).toBeCloseTo(0, 6);
  });

  it('keeps the foot where it is and what lies below it', () => {
    const feature = bendByWind(new Wind({strength: 1}), {weight: 'height'});
    expect(bent(feature, [4, 2, 5], {instancePosition: [4, 2, 5]})).toEqual([4, 2, 5]);
    expect(bent(feature, [4, 1.5, 5], {instancePosition: [4, 2, 5]})).toEqual([4, 1.5, 5]);
  });

  // the length of the stem as the polyline through many of its points
  const stemLength = (point: (share: number) => number[]) => {
    let length = 0;
    let last = point(0);
    for (let i = 1; i <= 200; i++) {
      const next = point(i / 200);
      length += Math.hypot(next[0]! - last[0]!, next[1]! - last[1]!, next[2]! - last[2]!);
      last = next;
    }
    return length;
  };

  it.each([0.05, 0.5, 1, 3, 1000])('keeps a stem of 2 units as long, bent by up to %f units', (bend) => {
    const wind = new Wind({strength: 1});
    const [x, z] = crestOf(wind);
    const instancePosition = [x, 0, z] as const;
    const height = bendByWind(wind, {weight: 'height', bend: [0, bend]});
    const top = bendByWind(wind, {weight: 'top', bend: [0, bend]});
    const hang = bendByWind(wind, {weight: 'hang', bend: [0, bend]});
    const stems = {
      height: (share: number) => bent(height, [x, 2 * share, z], {instancePosition, windHeight: 2}),
      top: (share: number) => bent(top, [x, 2 * share, z], {instancePosition, uv: [0.5, 1 - share], quadSize: [1, 2]}),
      hang: (share: number) => bent(hang, [x, -2 * share, z], {instancePosition, windHeight: 2}),
    };
    for (const [name, stem] of Object.entries(stems)) expect(stemLength(stem), name).toBeCloseTo(2, 2);
    // no farther than a quarter turn: the top never dips below the foot
    expect(stems.height(1)[1]).toBeGreaterThan(1);
    expect(stems.height(1)[0]! - x).toBeLessThan(1.25);
  });

  it("'hang' swings the lower end of what hangs from its instance position, and lifts it", () => {
    const wind = new Wind({strength: 1});
    const [x, z] = crestOf(wind);
    const feature = bendByWind(wind, {...STILL, weight: 'hang', bend: [0, 1]});
    const at = (y: number) => bent(feature, [x, y, z], {instancePosition: [x, 5, z], windHeight: 2});
    expect(at(5)).toEqual([x, 5, z]);
    expect(at(6)).toEqual([x, 6, z]);
    expect(at(3)[0]! - x).toBeGreaterThan(0.9);
    expect(at(3)[1]).toBeGreaterThan(3);
  });

  it("'top' bends the top of the image, upside down the end that hangs", () => {
    const wind = new Wind({strength: 1});
    const [x, z] = crestOf(wind);
    const feature = bendByWind(wind, STILL);
    const at = (v: number, mirror?: readonly [number, number]) =>
      bent(feature, [x, 0, z], {instancePosition: [x, 0, z], uv: [0.5, v]}, mirror);
    expect(at(1)).toEqual([x, 0, z]);
    expect(at(0)[0]! - x).toBeCloseTo(0.49, 1);
    expect(at(0)[1]).toBeLessThan(-0.1);
    expect(at(0, [0, 1])[0]).toBe(x);
    expect(at(1, [0, 1])[0]! - x).toBeCloseTo(0.49, 1);
    expect(at(1, [0, 1])[1]).toBeGreaterThan(0.1);
    // a mirror left for right changes nothing
    expect(at(0, [1, 0])).toEqual(at(0));
  });

  it('sways about its lean, out of step with its neighbour', () => {
    const wind = new Wind({strength: 0, speed: [0, 0]});
    const feature = bendByWind(wind, {weight: 'height', bend: [1, 1], sway: 0.2});
    const at = (x: number) => bent(feature, [x, 100, 0], {instancePosition: [x, 0, 0], windHeight: 100})[0]! - x;
    const [here, there] = [[], []] as [number[], number[]];
    for (let i = 0; i < 100; i++) {
      here.push(at(0));
      there.push(at(1));
      wind.update(0.05);
    }
    const span = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(span(here)).toBeCloseTo(0.4, 1);
    expect(span(there)).toBeCloseTo(0.4, 1);
    expect(here.indexOf(Math.max(...here))).not.toBe(there.indexOf(Math.max(...there)));
  });

  it('moves by a hair when the strength does, after an hour of wind', () => {
    const wind = new Wind({strength: 0.5});
    for (let i = 0; i < 3600; i++) wind.update(1);
    const feature = bendByWind(wind, {weight: 'height', bend: [1, 1], sway: 0.5});
    const tops = () => {
      const xs = Array.from({length: 40}, (_, i) => i * 13);
      return xs.map((x) => bent(feature, [x, 10, 0], {instancePosition: [x, 0, 0], windHeight: 10})[0]! - x);
    };
    const before = tops();
    wind.strength = 0.501;
    tops().forEach((top, i) => expect(Math.abs(top - before[i]!)).toBeLessThan(0.01));
  });

  it('follows windBend, and stands still at a windHeight or a size of 0', () => {
    const wind = new Wind({strength: 1});
    const height = bendByWind(wind, {...STILL, weight: 'height'});
    expect(bent(height, [0, 1, 0], {windBend: [0, 0]})).toEqual([0, 1, 0]);
    for (const value of [
      ...bent(height, [0, 1, 0], {windHeight: 0}),
      ...bent(bendByWind(wind, STILL), [0, 1, 0], {quadSize: [0, 0]}),
    ]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});
