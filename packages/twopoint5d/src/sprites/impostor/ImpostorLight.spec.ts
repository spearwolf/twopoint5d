import {add, vec3, vec4} from 'three/tsl';
import {type Node, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {impostorFixture} from '../../testing/impostorFixtures.js';
import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import type {SpriteFeature} from '../SpriteFeature.js';
import {ColorOrder} from '../SpriteFeature.js';
import {ImpostorLight, impostorLight} from './ImpostorLight.js';

type V3 = readonly [number, number, number];

const ALBEDO = [0.5, 0.8, 0.2] as const;
const SUN = [1, 0.9, 0.6] as const;
const SKY = [0.3, 0.4, 0.5] as const;
const GROUND = [0.2, 0.1, 0] as const;

const color = vec4(...ALBEDO, 0.75) as unknown as Node<'vec4'>;

const lit = (
  normal: V3,
  {
    sun = [0, 1, 0, 0],
    position = [0, 0, 0],
    feature = ImpostorLight,
  }: {sun?: number[]; position?: V3; feature?: SpriteFeature} = {},
) => {
  const {impostor, ...frame} = impostorFixture();
  const ctx = stubShaderContext(
    {...frame, impostor: {...impostor, normal: vec3(...normal) as unknown as Node<'vec3'>}},
    {
      instancePosition: position,
      impostorSun: sun,
      impostorSunColor: SUN,
      impostorSkyColor: SKY,
      impostorGroundColor: GROUND,
    },
  );
  return evaluateNode(feature.color!.transform(color, ctx)) as number[];
};

const expectNear = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i], `component ${i} of ${actual}, ${expected}`).toBeCloseTo(value, 5));
};

describe('impostorLight()', () => {
  test('is a color stage in the band Light, and impostorLight() answers the same feature', () => {
    expect(ImpostorLight.name).toBe('impostorLight');
    expect(ImpostorLight.color!.order).toBe(ColorOrder.Light);
    expect(impostorLight()).toBe(ImpostorLight);
    expect(impostorLight({})).toBe(ImpostorLight);
    expect(Object.isFrozen(ImpostorLight)).toBe(true);
  });

  test('the light of a normal towards the sun is sun plus ambient, away from it the ambient alone', () => {
    expectNear(lit([0, 1, 0]), [...ALBEDO.map((albedo, i) => albedo * (SUN[i]! + SKY[i]!)), 0.75]);
    expectNear(lit([0, -1, 0]), [...ALBEDO.map((albedo, i) => albedo * GROUND[i]!), 0.75]);
  });

  test('the sun fades with the angle, and the ambient turns from sky to ground', () => {
    expectNear(lit([0.6, 0.8, 0], {sun: [3, 0, 0, 0]}), [
      ...ALBEDO.map((albedo, i) => albedo * (0.6 * SUN[i]! + 0.9 * SKY[i]! + 0.1 * GROUND[i]!)),
      0.75,
    ]);
  });

  test('a point light is taken from the position of the sprite', () => {
    const towardsLamp = new Vector3(4, 3, 0).normalize();
    const point = lit(towardsLamp.toArray(), {sun: [14, 5, -3, 1], position: [10, 2, -3]});

    expectNear(point, lit(towardsLamp.toArray(), {sun: [4, 3, 0, 0]}));
    expectNear(lit([1, 0, 0], {sun: [4, 3, 0, 0], position: [10, 2, -3]}), lit([1, 0, 0], {sun: [4, 3, 0, 0]}));
  });

  test('shade takes its place', () => {
    const feature = impostorLight({shade: (albedo, normal, towardsSun) => add(albedo, normal, towardsSun)});

    expect(feature.name).toBe('impostorLight');
    expect(feature).not.toBe(ImpostorLight);
    expectNear(lit([0, 0, 1], {sun: [0, 5, 0, 0], feature}), [ALBEDO[0], ALBEDO[1] + 1, ALBEDO[2] + 1, 0.75]);
  });

  test('a sun of no direction, or a lamp on the sprite, leaves the ambient alone', () => {
    const ambient = [...ALBEDO.map((albedo, i) => albedo * SKY[i]!), 0.75];

    expectNear(lit([0, 1, 0], {sun: [0, 0, 0, 0]}), ambient);
    expectNear(lit([0, 1, 0], {sun: [10, 2, -3, 1], position: [10, 2, -3]}), ambient);
  });

  test('without a normal the colour stays unlit', () => {
    expect(ImpostorLight.color!.transform(color, stubShaderContext())).toBe(color);
    expect(ImpostorLight.color!.transform(color, stubShaderContext(impostorFixture()))).toBe(color);
  });

  test.each([
    [null, 'null'],
    [5, '5'],
    ['sun', '"sun"'],
    [[], '[]'],
  ])('refuses options of %o that are no object', (options, shown) => {
    expect(() => impostorLight(options as never)).toThrow(
      new TypeError(`impostorLight: the options must be an object, {shade?}, got ${shown}`),
    );
  });

  test.each([
    [null, 'null'],
    ['lambert', '"lambert"'],
  ])('refuses a shade of %o that is no function', (shade, shown) => {
    expect(() => impostorLight({shade: shade as never})).toThrow(
      new TypeError(`impostorLight: shade must be a function, got ${shown}`),
    );
  });
});
