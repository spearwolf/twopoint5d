import {uniform} from 'three/tsl';
import {type Node, Vector4} from 'three/webgpu';
import {describe, expect, test} from 'vitest';

import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {defineMeshKind} from '../../meshes/defineMeshKind.js';
import {defineSprite, type SpriteOf} from '../defineSprite.js';
import {QuadBase} from '../SpriteBase.js';
import {ColorOrder} from '../SpriteFeature.js';
import {Dissolve} from './Dissolve.js';
import {FlatPlacement} from './FlatPlacement.js';
import {InstancePosition} from './InstancePosition.js';

describe('Dissolve', () => {
  test('starts a new sprite whole, whatever its slot held before', () => {
    const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, Dissolve]});
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    const sprite = pool.createVO()!;
    sprite.dissolve = 0.7;
    pool.freeVO(sprite);

    expect(pool.createVO()!.dissolve).toBe(0);
    pool.dispose();
  });

  test('declares its stage in the band Dissolve after Flash', () => {
    expect(Dissolve.name).toBe('dissolve');
    expect(Dissolve.attributes).toEqual({dissolve: {size: 1, usage: 'dynamic'}});
    expect(Dissolve.color!.order).toBe(ColorOrder.Dissolve);
    expect(ColorOrder.Dissolve).toBe(400);
    expect(ColorOrder.Dissolve).toBeGreaterThan(ColorOrder.Flash);
    expect(ColorOrder.Dissolve).toBeLessThan(ColorOrder.Pass);
    expect(Dissolve.textures).toBeUndefined();
  });

  test('runs on a sprite kind and a mesh kind', () => {
    const sprite = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, Dissolve]});
    const mesh = defineMeshKind({features: [InstancePosition, Dissolve]});

    expect(sprite.pipeline.color.map(({name}) => name)).toEqual(['dissolve']);
    expect(mesh.pipeline.color.map(({name}) => name)).toEqual(['dissolve']);
  });

  describe('the stage', () => {
    const run = (dissolve: number, position: [number, number, number], edge = 0.06) => {
      const ctx = stubShaderContext(undefined, {
        dissolve,
        position,
        dissolveScale: 4,
        dissolveEdge: edge,
        dissolveEdgeColor: [1, 0.6, 0.2],
      });
      const color = uniform(new Vector4(0.2, 0.4, 0.6, 0.8)) as unknown as Node<'vec4'>;
      return evaluateNode(Dissolve.color!.transform(color, ctx)) as number[];
    };

    test('leaves a whole object as it is, edge colour and all', () => {
      const [r, g, b, a] = run(0, [0.3, 0.2, 0.1]);
      expect([r, g, b, a].map((v) => Number(v!.toFixed(4)))).toEqual([0.2, 0.4, 0.6, 0.8]);
    });

    test('cuts everything at 1 and cuts only part of the points at 0.5', () => {
      const points: [number, number, number][] = Array.from({length: 40}, (_, i) => [i * 0.37, i * 0.11, i * 0.53]);
      const alphas = (dissolve: number) => points.map((point) => run(dissolve, point)[3]!);

      expect(alphas(1).every((a) => a === 0)).toBe(true);
      const kept = alphas(0.5).filter((a) => a > 0).length;
      expect(kept).toBeGreaterThan(0);
      expect(kept).toBeLessThan(points.length);
    });

    test('draws no rim at 0, though an edge as wide as the noise would cover every point', () => {
      const points: [number, number, number][] = Array.from({length: 40}, (_, i) => [i * 0.37, i * 0.11, i * 0.53]);
      const input = [0.2, 0.4, 0.6, 0.8];
      const differs = (rgba: number[]) => rgba.some((v, i) => Math.abs(v - input[i]!) > 1e-4);

      // the control: at 0.5 the same edge does colour points
      expect(points.some((point) => differs(run(0.5, point, 1)))).toBe(true);
      for (const point of points) expect(differs(run(0, point, 1))).toBe(false);
    });

    test('colours the points just above the cut towards the edge colour', () => {
      const edge = [1, 0.6, 0.2];
      const touched = Array.from({length: 40}, (_, i) => run(0.5, [i * 0.37, i * 0.11, i * 0.53])).filter(([, , , a]) => a! > 0);
      expect(touched.some(([r, g, b]) => [r, g, b].every((v, i) => Math.abs(v! - edge[i]!) < 1e-4))).toBe(true);
    });
  });
});
