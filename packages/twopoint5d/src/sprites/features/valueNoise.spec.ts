import {vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {evaluateNode, nodesOf} from '../../testing/spriteGraph.js';
import {cellHash, positionHash, valueNoise} from './valueNoise.js';

// pcg3d (Jarzynski & Olano 2020) written out in 32-bit integer arithmetic, independent of the node graph
const pcg3d = (x: number, y: number, z: number): number => {
  const v = [x, y, z].map((c) => (Math.imul(c | 0, 1664525) + 1013904223) >>> 0) as [number, number, number];
  const mix = () => {
    v[0] = (v[0] + Math.imul(v[1], v[2])) >>> 0;
    v[1] = (v[1] + Math.imul(v[2], v[0])) >>> 0;
    v[2] = (v[2] + Math.imul(v[0], v[1])) >>> 0;
  };
  mix();
  for (let i = 0; i < 3; i++) v[i] = (v[i]! ^ (v[i]! >>> 16)) >>> 0;
  mix();
  return (v[0] >>> 8) / 16777216;
};

describe('cellHash()', () => {
  test('is pcg3d of the integer bits of the corner, negative corners included', () => {
    const corners: [number, number, number][] = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [-1, -1, -1],
      [-7, 3, 12],
      [4095, 1023, 1],
      [123456, -98765, 4321],
    ];
    for (const [x, y, z] of corners) {
      expect(evaluateNode(cellHash(vec3(x, y, z))), `the corner (${x}, ${y}, ${z})`).toBe(pcg3d(x, y, z));
    }
  });

  test('answers a value in 0 … 1 spread over the range', () => {
    const tenths = new Array<number>(10).fill(0);
    for (let z = -4; z < 4; z++) {
      for (let y = -4; y < 4; y++) {
        for (let x = -4; x < 4; x++) {
          const value = evaluateNode(cellHash(vec3(x, y, z))) as number;
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThan(1);
          tenths[Math.floor(value * 10)]!++;
        }
      }
    }
    for (const count of tenths) expect(count / 512).toBeGreaterThan(0.04);
  });

  test('builds integer operations and no sin()', () => {
    const nodes = [...nodesOf(cellHash(vec3(1, 2, 3)))] as {method?: string; op?: string}[];

    expect(nodes.map((node) => node.method)).not.toContain('sin');
    expect(nodes.map((node) => node.op)).toEqual(expect.arrayContaining(['^', '>>']));
  });
});

describe('positionHash()', () => {
  const hash = (x: number, y: number, z: number) => evaluateNode(positionHash(vec3(x, y, z))) as number;

  test('tells positions apart that lie in one cell or on the two sides of zero', () => {
    expect(hash(0.2, 0, 0)).not.toBe(hash(0.7, 0, 0));
    expect(hash(-0.8, 0, 0)).not.toBe(hash(0.8, 0, 0));
    expect(hash(1.25, 3, -0.5)).not.toBe(hash(1.5, 3, -0.5));
  });

  test('answers a value in 0 … 1, the same for the same position', () => {
    for (const [x, y, z] of [
      [0, 0, 0],
      [-0.8, 4.5, 2],
      [123.456, -7, 0.001],
    ] as const) {
      expect(hash(x, y, z)).toBe(hash(x, y, z));
      expect(hash(x, y, z)).toBeGreaterThanOrEqual(0);
      expect(hash(x, y, z)).toBeLessThan(1);
    }
  });
});

describe('valueNoise()', () => {
  test('answers the hash of the corner at a corner of the grid', () => {
    expect(evaluateNode(valueNoise(vec3(3, -2, 5) as Node<'vec3'>))).toBeCloseTo(pcg3d(3, -2, 5), 12);
  });
});
