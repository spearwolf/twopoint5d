import {float, vec2, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {Vector2, Vector3} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {hemisphereDirections} from '../../testing/impostorFixtures.js';
import {evaluateNode} from '../../testing/spriteGraph.js';
import {
  cellDirection,
  decodeView,
  decodeViewNode,
  encodeView,
  encodeViewNode,
  triangleIndex,
  viewBasis,
  viewRightNode,
  viewTriangle,
  viewTriangleNode,
} from './octahedron.js';

const v3 = (v: Vector3) => vec3(v.x, v.y, v.z) as unknown as Node<'vec3'>;

describe('the hemi-octahedral map', () => {
  test('decode and encode are inverse', () => {
    const uv = new Vector2();
    const d = new Vector3();
    for (let a = 0; a <= 20; a++) {
      for (let b = 0; b <= 20; b++) {
        const u = a / 10 - 1;
        const v = b / 10 - 1;
        encodeView(decodeView(u, v, d), uv);
        expect(uv.x).toBeCloseTo(u, 6);
        expect(uv.y).toBeCloseTo(v, 6);
      }
    }
  });

  test('the border is the horizon and the middle the zenith', () => {
    expect(decodeView(1, 0.3, new Vector3()).y).toBeCloseTo(0, 12);
    expect(decodeView(0, 0, new Vector3()).toArray()).toEqual([0, 1, 0]);
  });

  test('a direction below the horizon is taken at the horizon', () => {
    expect(encodeView({x: 1, y: -1, z: 0}, new Vector2()).toArray()).toEqual(
      encodeView({x: 1, y: 0, z: 0}, new Vector2()).toArray(),
    );
  });

  test('no direction gives NaN, the zenith is the answer', () => {
    expect(encodeView({x: 0, y: 0, z: 0}, new Vector2()).toArray()).toEqual([0, 0]);
    expect(encodeView({x: 0, y: -1, z: 0}, new Vector2()).toArray()).toEqual([0, 0]);
    const right = new Vector3();
    const up = new Vector3();
    viewBasis(new Vector3(0, 0, 0), right, up);
    expect([...right.toArray(), ...up.toArray()]).toEqual([1, 0, 0, 0, 0, -1]);
    expect(viewTriangle(5, new Vector3(0, 0, 0)).weights.every(Number.isFinite)).toBe(true);
  });

  test('cellDirection is the direction of a cell of the sheet', () => {
    const d = cellDirection(5, 2, 2, new Vector3());
    expect(d.toArray()).toEqual([0, 1, 0]);
    const corner = cellDirection(5, 4, 2, new Vector3());
    expect(corner.x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(corner.y).toBeCloseTo(0, 12);
    expect(corner.z).toBeCloseTo(Math.SQRT1_2, 12);
  });

  test('the weights sum to 1, are never negative and rebuild the point', () => {
    const views = 12;
    const uv = new Vector2();
    for (const d of hemisphereDirections(1000, 1)) {
      const {cells, weights} = viewTriangle(views, d);
      expect(weights[0] + weights[1] + weights[2]).toBeCloseTo(1, 12);
      for (const w of weights) expect(w).toBeGreaterThanOrEqual(0);
      encodeView(d, uv);
      const g = [(uv.x * 0.5 + 0.5) * (views - 1), (uv.y * 0.5 + 0.5) * (views - 1)];
      for (const axis of [0, 1] as const) {
        const rebuilt = weights.reduce((sum, w, k) => sum + w * cells[k]![axis], 0);
        expect(rebuilt).toBeCloseTo(g[axis]!, 10);
      }
    }
  });

  test('the cells and the index of a triangle follow the order of the spec', () => {
    const views = 4;
    // g = (0.3, 0.4) * ... : f.x + f.y < 1 is the lower triangle, above 1 the upper one
    const lower = viewTriangle(views, decodeView(2 * (1.2 / 3) - 1, 2 * (1.3 / 3) - 1, new Vector3()));
    expect([lower.i, lower.j, lower.upper]).toEqual([1, 1, 0]);
    expect(lower.cells).toEqual([
      [1, 1],
      [2, 1],
      [1, 2],
    ]);
    const upper = viewTriangle(views, decodeView(2 * (1.8 / 3) - 1, 2 * (1.7 / 3) - 1, new Vector3()));
    expect([upper.i, upper.j, upper.upper]).toEqual([1, 1, 1]);
    expect(upper.cells).toEqual([
      [2, 2],
      [2, 1],
      [1, 2],
    ]);
    expect(triangleIndex(views, upper.i, upper.j, upper.upper)).toBe(2 * (1 * 3 + 1) + 1);
  });

  test('the weight that changes at a border is 0', () => {
    const views = 6;
    const eps = 1e-6;
    // the weight each cell has in the triangle that holds the point
    const weightsAt = (u: number, v: number) => {
      const t = viewTriangle(views, decodeView(u, v, new Vector3()));
      return new Map(t.cells.map((cell, k) => [`${cell}`, t.weights[k]!]));
    };
    const toUv = (g: number) => (g / (views - 1)) * 2 - 1;
    const cases: [number, number, number, number][] = [
      // across the diagonal f.x + f.y = 1 of cell (1, 2)
      [1.5 - eps, 2.5 - eps, 1.5 + eps, 2.5 + eps],
      // across a vertical and a horizontal border of the cells
      [2 - eps, 1.3, 2 + eps, 1.3],
      [1.3, 3 - eps, 1.3, 3 + eps],
    ];
    for (const [ax, ay, bx, by] of cases) {
      const a = weightsAt(toUv(ax), toUv(ay));
      const b = weightsAt(toUv(bx), toUv(by));
      for (const cell of new Set([...a.keys(), ...b.keys()])) {
        expect(a.get(cell) ?? 0, `cell ${cell}`).toBeCloseTo(b.get(cell) ?? 0, 5);
      }
    }
  });

  // on the two edges of the sheet that start at cell (0, 0), x / size + z / size rounds to less than −1 for some
  test('a direction at the horizon stays on the sheet, however its sum rounds', () => {
    const views = 12;
    const d = new Vector3();
    const uv = new Vector2();
    let beyond = 0;
    for (let k = 0; k < 360; k++) {
      d.set(Math.sin(k), 0, Math.cos(k));
      encodeView(d, uv);
      if (Math.min(uv.x, uv.y) < -1) beyond++;
      const {i, j, upper, weights} = viewTriangle(views, d);
      expect(Math.min(i, j, ...weights), `the cell and the weights at ${k}`).toBeGreaterThanOrEqual(0);
      const node = viewTriangleNode(float(views) as unknown as Node<'float'>, v3(d));
      expect(evaluateNode(node.record), `the record at ${k}`).toBe(triangleIndex(views, i, j, upper));
    }
    expect(beyond, 'directions the rounding takes off the sheet').toBeGreaterThan(0);
  });

  test('the basis is orthonormal and right-handed', () => {
    const right = new Vector3();
    const up = new Vector3();
    const cross = new Vector3();
    for (const d of [...hemisphereDirections(200, 2), new Vector3(0, 1, 0), new Vector3(1, 0, 0)]) {
      viewBasis(d, right, up);
      expect(right.length()).toBeCloseTo(1, 12);
      expect(up.length()).toBeCloseTo(1, 12);
      expect(right.dot(up)).toBeCloseTo(0, 12);
      expect(right.dot(d)).toBeCloseTo(0, 12);
      expect(up.dot(d)).toBeCloseTo(0, 12);
      // right × up = d
      expect(cross.crossVectors(right, up).distanceTo(d)).toBeCloseTo(0, 12);
    }
    viewBasis(new Vector3(0, 1, 0), right, up);
    expect(right.toArray()).toEqual([1, 0, 0]);
  });

  test('no direction is farther from a picture than the table of the spec says', () => {
    const views = 12;
    const cells: Vector3[] = [];
    for (let j = 0; j < views; j++) for (let i = 0; i < views; i++) cells.push(cellDirection(views, i, j, new Vector3()));
    let worst = 0;
    let sum = 0;
    const directions = hemisphereDirections(20000, 3);
    for (const d of directions) {
      let best = 0;
      for (const c of cells) best = Math.max(best, d.dot(c));
      const angle = (Math.acos(Math.min(1, best)) * 180) / Math.PI;
      worst = Math.max(worst, angle);
      sum += angle;
    }
    expect(worst).toBeLessThan(12.5);
    expect(sum / directions.length).toBeLessThan(6);
  });
});

describe('the nodes of the hemi-octahedral map', () => {
  const near = (actual: unknown, expected: number[]) => {
    const values = actual as number[];
    expected.forEach((value, i) => expect(values[i], `component ${i}`).toBeCloseTo(value, 5));
  };

  test('answer what the functions answer', () => {
    const views = 12;
    const uv = new Vector2();
    const back = new Vector3();
    const right = new Vector3();
    const up = new Vector3();
    for (const d of [...hemisphereDirections(50, 4), new Vector3(0, 1, 0), new Vector3(0, 0, 0)]) {
      encodeView(d, uv);
      near(evaluateNode(encodeViewNode(v3(d))), [uv.x, uv.y]);
      near(evaluateNode(decodeViewNode(vec2(uv.x, uv.y) as unknown as Node<'vec2'>)), decodeView(uv.x, uv.y, back).toArray());
      viewBasis(d, right, up);
      near(evaluateNode(viewRightNode(v3(d))), right.toArray());

      const t = viewTriangle(views, d);
      const node = viewTriangleNode(float(12) as unknown as Node<'float'>, v3(d));
      node.cells.forEach((cell, k) => near(evaluateNode(cell), t.cells[k]!));
      near(evaluateNode(node.weights), t.weights);
      near([evaluateNode(node.record) as number], [triangleIndex(views, t.i, t.j, t.upper)]);
    }
  });
});
