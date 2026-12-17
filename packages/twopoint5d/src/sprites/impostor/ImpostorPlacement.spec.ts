import {vec3, vec4} from 'three/tsl';
import {type Node, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {ImpostorPlacement} from './ImpostorPlacement.js';
import {ImpostorScale} from './ImpostorScale.js';
import {impostorFrame} from './impostorNodes.js';

type V3 = [number, number, number];

const EYE: V3 = [6, 5, 9];

// the base vertex through the local stage and the placement, as a material runs them
const place = (vertex: V3, {radius = 1, scale = 2}: {radius?: number; scale?: number} = {}) => {
  const values = {
    instancePosition: [5, 0, 0],
    yaw: Math.PI / 2,
    scale,
    impostorCenter: [1, 1, 0],
    impostorSheet: [12, 128, radius, 0],
  };
  const frame = impostorFrame(stubShaderContext(undefined, values), vec4(...EYE, 1) as unknown as Node<'vec4'>);
  const ctx = stubShaderContext(frame, values);
  const local = ImpostorScale.local!.transform(vec3(...vertex) as unknown as Node<'vec3'>, ctx);
  return new Vector3().fromArray(evaluateNode(ImpostorPlacement.placement!(local, ctx)) as number[]);
};

// the centre (1, 1, 0), twice as large and turned by 90° about +Y, from the position
const CENTRE = new Vector3(5, 2, -2);

const expectNear = (actual: Vector3, expected: Vector3) =>
  expect(actual.distanceTo(expected), `${actual.toArray()} is ${expected.toArray()}`).toBeLessThan(1e-5);

describe('ImpostorPlacement', () => {
  test('reads position, yaw and scale, and the features that hold them have to be in the kind', () => {
    expect(ImpostorPlacement.name).toBe('impostorPlacement');
    expect(ImpostorPlacement.requires).toEqual(['instancePosition', 'yaw', 'impostorScale']);
  });

  test('the placement of the centre is the centre', () => {
    expectNear(place([0, 0, 0]), CENTRE);
  });

  test('the quad faces the eye, its right level and its top up, as wide and high as the sphere', () => {
    const right = place([0.5, 0, 0]).sub(CENTRE);
    const up = place([0, 0.5, 0]).sub(CENTRE);
    const towardsEye = new Vector3(...EYE).sub(CENTRE).normalize();

    expect(right.length()).toBeCloseTo(2, 5);
    expect(up.length()).toBeCloseTo(2, 5);
    expect(right.y).toBeCloseTo(0, 5);
    expect(up.y).toBeGreaterThan(0);
    expectNear(new Vector3().crossVectors(right, up).normalize(), towardsEye);
  });

  test('a radius of 0 collapses the sprite onto one point, and so does a scale of 0', () => {
    for (const corner of [
      [-0.5, 0.5, 0],
      [0.5, 0.5, 0],
      [0.5, -0.5, 0],
    ] as V3[]) {
      expectNear(place(corner, {radius: 0}), CENTRE);
      expectNear(place(corner, {scale: 0}), new Vector3(5, 0, 0));
    }
  });

  test('refuses a frame without the pictures of an impostor', () => {
    expect(() => ImpostorPlacement.placement!(vec3(0, 0, 0) as unknown as Node<'vec3'>, stubShaderContext())).toThrow(
      new Error('ImpostorPlacement: the frame holds no impostor — the kind or the pass needs ImpostorView'),
    );
  });
});
