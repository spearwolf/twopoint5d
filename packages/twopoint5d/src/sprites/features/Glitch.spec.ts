import {float, modelViewMatrix, positionLocal, uniform, vec3} from 'three/tsl';
import {type Camera, type Matrix4, type Node, PerspectiveCamera, type UniformNode, Vector3, Vector4} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';

import {defineMeshKind} from '../../meshes/defineMeshKind.js';
import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {defineSprite, type SpriteOf} from '../defineSprite.js';
import {FeatureSpritesMaterial} from '../FeatureSprites/FeatureSpritesMaterial.js';
import {gridBase} from '../GridBase.js';
import {passFeatures} from '../passes/passFeatures.js';
import {ShadowPass} from '../passes/passPresets.js';
import {QuadBase} from '../SpriteBase.js';
import {ColorOrder, MeshOrder} from '../SpriteFeature.js';
import {buildSpritePipeline} from '../spritePipeline.js';
import {AnimatedFrames} from './AnimatedFrames.js';
import {Dissolve} from './Dissolve.js';
import {FlatPlacement} from './FlatPlacement.js';
import {Glitch, glitchCell, glitchRight} from './Glitch.js';
import {InstancePosition} from './InstancePosition.js';
import {TextureColor} from './TextureColor.js';
import {wave} from './Wave.js';

// what three fills in while it renders, as uniforms a spec writes
vi.mock('three/tsl', async (importOriginal) => {
  const tsl = await importOriginal<typeof import('three/tsl')>();
  const three = await import('three/webgpu');
  return {
    ...tsl,
    modelViewMatrix: tsl.uniform(new three.Matrix4()),
    positionLocal: tsl.uniform(new three.Vector3()),
  };
});

const lookThrough = (camera: Camera) => {
  camera.updateMatrixWorld();
  (modelViewMatrix as unknown as UniformNode<'mat4', Matrix4>).value.copy(camera.matrixWorldInverse);
};

const cameraAt = (x: number, y: number, z: number) => {
  const camera = new PerspectiveCamera(60, 4 / 3, 0.1, 1000);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  return camera;
};

interface Values {
  glitch?: number;
  instancePosition?: readonly [number, number, number];
  glitchBands?: number;
  glitchHeight?: number;
  glitchShift?: number;
  glitchRate?: number;
  time?: number;
}

const contextOf = (values: Values) =>
  stubShaderContext(undefined, {
    glitch: 1,
    instancePosition: [0, 0, 0],
    glitchBands: 8,
    glitchHeight: 1,
    glitchShift: 0.25,
    glitchRate: 12,
    glitchColorA: [0, 1, 1],
    glitchColorB: [1, 0, 1],
    time: 0,
    ...values,
  });

// the offset the mesh stage gives a vertex `height` above the foot and `along` units along x from it
const offsetOf = (height: number, values: Values = {}, along = 0): number[] => {
  const [x, y, z] = values.instancePosition ?? [0, 0, 0];
  const position = [x + along, y + height, z];
  const moved = evaluateNode(
    Glitch.mesh!.transform(vec3(...(position as [number, number, number])) as unknown as Node<'vec3'>, contextOf(values)),
  ) as number[];
  // + 0 turns a −0 into 0
  return moved.map((value, i) => value - position[i]! + 0);
};

const bandOf = (height: number, values: Values = {}) => {
  const [, y] = values.instancePosition ?? [0, 0, 0];
  return evaluateNode(glitchCell(float(y + height) as unknown as Node<'float'>, contextOf(values)).band) as number;
};

const INPUT = [0.2, 0.4, 0.6, 0.8];

// the colour the colour stage gives a fragment `height` above the foot and `along` units along x from it,
// under a glitchHeight of 4 unless named: the fragment's place is the varying positionLocal
const colorOf = (height: number, values: Values = {}, along = 0): number[] => {
  const [x, y, z] = values.instancePosition ?? [0, 0, 0];
  (positionLocal as unknown as UniformNode<'vec3', Vector3>).value.set(x + along, y + height, z);
  const color = uniform(new Vector4(...INPUT)) as unknown as Node<'vec4'>;
  return evaluateNode(Glitch.color!.transform(color, contextOf({glitchHeight: 4, ...values}))) as number[];
};

// the alphas of a 20 × 20 lattice of fragments over the 4 units of height and 10 along x
const latticeAlphas = (values: Values) =>
  Array.from({length: 400}, (_, i) => colorOf((Math.floor(i / 20) + 0.5) * 0.2, values, -5 + ((i % 20) + 0.5) * 0.5)[3]!);

const keptShareOf = (values: Values) => latticeAlphas(values).filter((a) => a > 0).length / 400;

// one height in the middle of each of the 8 bands of a glitchHeight of 1
const BAND_MIDDLES = Array.from({length: 8}, (_, band) => (band + 0.5) / 8);

beforeEach(() => lookThrough(cameraAt(10, 6, 10)));

describe('Glitch', () => {
  test('starts a new sprite whole, whatever its slot held before', () => {
    const kind = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, Glitch]});
    const pool = new VertexObjectPool<SpriteOf<typeof kind>>(kind.description, 1);
    const sprite = pool.createVO()!;
    sprite.glitch = 0.7;
    pool.freeVO(sprite);

    expect(pool.createVO()!.glitch).toBe(0);
    pool.dispose();
  });

  test('declares its attribute, its uniforms and its mesh stage between wave and the projection', () => {
    expect(Glitch.name).toBe('glitch');
    expect(Glitch.requires).toEqual(['instancePosition']);
    expect(Glitch.attributes).toEqual({glitch: {size: 1, usage: 'dynamic'}});
    expect(Glitch.uniforms).toEqual({
      glitchBands: 8,
      glitchHeight: 1,
      glitchShift: 0.25,
      glitchRate: 12,
      glitchColorA: [0, 1, 1],
      glitchColorB: [1, 0, 1],
      time: {value: 0, shared: true},
    });
    expect(Glitch.mesh!.order).toBe(150);
    expect(Glitch.mesh!.order).toBeGreaterThan(MeshOrder.Offset);
    expect(Glitch.mesh!.order).toBeLessThan(MeshOrder.Project);
    expect(Glitch.textures).toBeUndefined();
  });

  test('declares its colour stage after Dissolve and before the passes', () => {
    expect(Glitch.color!.order).toBe(450);
    expect(Glitch.color!.order).toBeGreaterThan(ColorOrder.Dissolve);
    expect(Glitch.color!.order).toBeLessThan(ColorOrder.Pass);
  });

  test('requires InstancePosition', () => {
    expect(() => defineSprite({base: QuadBase, features: [Glitch, FlatPlacement]})).toThrow(
      'feature "glitch" requires feature "instancePosition"',
    );
  });

  test('adds its attribute and its stages to a sprite kind and to a mesh kind', () => {
    const sprite = defineSprite({base: gridBase({columns: 1, rows: 8}), features: [InstancePosition, FlatPlacement, Glitch]});
    const mesh = defineMeshKind({features: [InstancePosition, Glitch]});

    for (const kind of [sprite, mesh]) {
      expect(kind.pipeline.mesh.map(({name}) => name)).toEqual(['glitch']);
      expect(kind.pipeline.color.map(({name}) => name)).toEqual(['glitch']);
      expect(kind.description.attributes['glitch']).toMatchObject({size: 1, usage: 'dynamic'});
    }
  });

  test('runs after wave and Dissolve and before the shadow pass', () => {
    const kind = defineSprite({
      base: QuadBase,
      features: [InstancePosition, FlatPlacement, wave({weight: 'height'}), Dissolve, Glitch],
    });
    const pipeline = buildSpritePipeline(passFeatures(kind, ShadowPass, 'spec'), 'spec');

    expect(pipeline.mesh.map(({name}) => name)).toEqual(['wave', 'glitch', 'planarShadow']);
    expect(pipeline.color.map(({name}) => name)).toEqual(['dissolve', 'glitch', 'shadowMask']);
  });

  test('shares time with wave and AnimatedFrames', () => {
    const waving = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, wave({weight: 'height'}), Glitch]});
    const animated = defineSprite({
      base: QuadBase,
      features: [InstancePosition, FlatPlacement, AnimatedFrames, TextureColor, Glitch],
    });

    for (const kind of [waving, animated]) {
      const material = new FeatureSpritesMaterial(kind);
      material.setUniform('time', 2.5);
      expect(material.uniforms['time']!.value).toBe(2.5);
      material.dispose();
    }
  });

  describe('the mesh stage', () => {
    test('leaves every vertex where it is at glitch 0', () => {
      for (let i = 0; i < 40; i++) {
        expect(offsetOf(-1 + (i * 6) / 39, {glitch: 0, time: i * 0.37})).toEqual([0, 0, 0]);
      }
    });

    test('moves a vertex along the right of the camera only, its height kept', () => {
      const right = new Vector3().fromArray(evaluateNode(glitchRight()) as number[]);
      // the camera at (10, 6, 10) looks at the origin: its right, flattened, is (1, 0, −1) / √2
      right.toArray().forEach((value, i) => expect(value).toBeCloseTo([Math.SQRT1_2, 0, -Math.SQRT1_2][i]!, 9));
      const moved = BAND_MIDDLES.map((height) => new Vector3().fromArray(offsetOf(height)));

      expect(moved.some((offset) => offset.length() > 0.01)).toBe(true);
      for (const offset of moved) {
        expect(offset.y).toBe(0);
        expect(offset.clone().cross(right).length()).toBeLessThan(1e-6);
      }
    });

    test('moves the vertices of one band alike and draws anew each step', () => {
      expect(offsetOf(0.3, {}, -0.4)).toEqual(offsetOf(0.3, {}, 0.4));

      const offsetsAt = (time: number) => BAND_MIDDLES.map((height) => offsetOf(height, {time}));
      const steps = Array.from({length: 10}, (_, k) => offsetsAt(k / 12));
      expect(steps.slice(1).some((offsets) => JSON.stringify(offsets) !== JSON.stringify(steps[0]))).toBe(true);
      expect(offsetsAt(0.07)).toEqual(offsetsAt(0.01));
    });

    test('moves no farther than glitchShift times glitch, and farther with glitch', () => {
      for (const g of [0.25, 0.5, 1]) {
        for (let step = 0; step < 20; step++) {
          for (const height of BAND_MIDDLES) {
            expect(new Vector3().fromArray(offsetOf(height, {glitch: g, time: step / 12 + 0.01})).length()).toBeLessThanOrEqual(
              0.25 * g + 1e-6,
            );
          }
        }
      }
      for (const height of BAND_MIDDLES) {
        const half = offsetOf(height, {glitch: 0.5});
        offsetOf(height, {glitch: 1}).forEach((value, i) => expect(value).toBeCloseTo(2 * half[i]!, 9));
      }
    });

    test('two instances glitch apart', () => {
      const offsets = (instancePosition: readonly [number, number, number]) =>
        BAND_MIDDLES.map((height) => offsetOf(height, {instancePosition}));

      expect(offsets([0, 0, 0])).not.toEqual(offsets([7, 0, -3]));
    });

    test('a right of the camera pointing straight up moves nothing and makes no NaN', () => {
      // the view of a camera at (0, 0, 10) looking at the origin, rolled 90° about its axis, written out:
      // its right is world +y, without the float residue of a rotation by π / 2
      (modelViewMatrix as unknown as UniformNode<'mat4', Matrix4>).value.set(0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, -10, 0, 0, 0, 1);

      for (const height of BAND_MIDDLES) expect(offsetOf(height)).toEqual([0, 0, 0]);
    });
  });

  describe('glitchCell()', () => {
    test('two instances 0.5 apart, or at ±0.8, get different step seeds', () => {
      const seedOf = (instancePosition: [number, number, number]) =>
        evaluateNode(glitchCell(float(0) as unknown as Node<'float'>, contextOf({instancePosition})).stepSeed) as number;

      expect(seedOf([0.2, 0, 0])).not.toBe(seedOf([0.7, 0, 0]));
      expect(seedOf([-0.8, 0, 0])).not.toBe(seedOf([0.8, 0, 0]));
    });

    test('a vertex on a band border belongs to the band above', () => {
      const values: Values = {glitchHeight: 4, glitchBands: 8, instancePosition: [0, 5, 0]};

      expect(bandOf(0.5, values)).toBe(1);
      expect(bandOf(0.49, values)).toBe(0);
    });

    test('heights below the foot and above glitchHeight fall into the end bands', () => {
      expect(bandOf(-2)).toBe(0);
      expect(bandOf(9)).toBe(7);
    });

    test('glitchBands counts whole bands, at least one', () => {
      expect([0, -3, 2.7].map((glitchBands) => bandOf(0.99, {glitchBands}))).toEqual([0, 0, 1]);
      for (const glitchBands of [0, -3, 2.7]) {
        expect(offsetOf(0.5, {glitchBands}).every(Number.isFinite)).toBe(true);
      }
    });

    test('a glitchHeight of 0 puts all above the foot into the top band', () => {
      expect(bandOf(0.3, {glitchHeight: 0})).toBe(7);
      expect(offsetOf(0.3, {glitchHeight: 0}).every(Number.isFinite)).toBe(true);
    });
  });

  describe('the colour stage', () => {
    test('leaves the colour as it is at glitch 0', () => {
      // heights −1 … 4.9 in tenths, the band borders of a glitchHeight of 4 among them
      for (let i = 0; i < 60; i++) {
        expect(colorOf((i - 10) / 10, {glitch: 0, time: i * 0.37}, -2 + (i % 9) / 2)).toEqual(INPUT);
      }
    });

    test('drops every fragment at glitch 1', () => {
      expect(latticeAlphas({glitch: 1}).every((a) => a === 0)).toBe(true);
    });

    test('drops part of the blocks at 0.5', () => {
      const alphas = latticeAlphas({glitch: 0.5});
      const share = alphas.filter((a) => a > 0).length / alphas.length;

      expect(share).toBeGreaterThanOrEqual(0.3);
      expect(share).toBeLessThanOrEqual(0.7);
      for (const a of alphas) expect([0, 0.8]).toContain(a);
    });

    test('draws a line in a glitch colour at each band border', () => {
      const seen = new Set<string>();
      for (let band = 0; band < 8; band++) {
        for (let step = 0; step < 10; step++) {
          // 0.02 above the border, inside the bottom 0.15 of a band 0.5 high
          const [r, g, b, a] = colorOf(band * 0.5 + 0.02, {glitch: 0.5, time: step / 12 + 0.01});
          if (a === 0) continue;
          expect([
            [0, 1, 1],
            [1, 0, 1],
          ]).toContainEqual([r, g, b]);
          seen.add(JSON.stringify([r, g, b]));
        }
      }
      expect(seen).toEqual(new Set(['[0,1,1]', '[1,0,1]']));
    });

    test('tints, flickers and darkens scanlines only while glitching', () => {
      const rgbOf = (height: number, along = 0) => colorOf(height, {glitch: 0.5}, along).slice(0, 3);

      for (let band = 0; band < 8; band++) {
        const rgb = rgbOf((band + 0.5) * 0.5);
        expect(rgb.some((value, i) => Math.abs(value - INPUT[i]!) > 1e-6)).toBe(true);
      }
      // band 2 lies over 1 … 1.5: 1.2 and 1.325 lie in the light part of a scanline, 1.35 in its dark quarter
      expect(rgbOf(1.325, 1.5)).toEqual(rgbOf(1.2, -1));
      rgbOf(1.35).forEach((value, i) => expect(value).toBeLessThan(rgbOf(1.2)[i]!));
    });

    test('the brightness jumps from step to step', () => {
      // band 2 over 1 … 1.5, at 1.2 in the light part of a scanline. The fringe line at 1.02 shows which
      // fringe colour a step draws for the band (the same tint), so the steps are grouped by it; within a
      // group only the flicker is left to tell the rgb apart
      const rgbs = new Map<string, string[]>();
      for (let step = 0; step < 20; step++) {
        const values = {glitch: 0.5, time: step / 12 + 0.01};
        const fringe = JSON.stringify(colorOf(1.02, values).slice(0, 3));
        rgbs.set(fringe, [...(rgbs.get(fringe) ?? []), JSON.stringify(colorOf(1.2, values).slice(0, 3))]);
      }
      const groups = [...rgbs.values()].filter((group) => group.length > 1);

      expect(groups.length).toBeGreaterThan(0);
      for (const group of groups) expect(new Set(group).size).toBeGreaterThan(1);
    });

    test('turns no fragment below the foot nor at it into solid fringe colour', () => {
      const fringes = [
        [0, 1, 1],
        [1, 0, 1],
      ];
      // −0.3 mirrors the middle of band 0; −0.5 would mirror the border at 0.5, whose line a reflection carries
      for (let step = 0; step < 10; step++) {
        for (const height of [-0.3, 0]) {
          const rgb = colorOf(height, {glitch: 0.5, time: step / 12 + 0.01}).slice(0, 3);
          expect(fringes).not.toContainEqual(rgb);
        }
      }
    });

    test('a fragment mirrored below the foot glitches as the one above it', () => {
      // band borders of a glitchHeight of 4 lie every 0.5; the same step, the same instance
      for (const height of [0.02, 0.3, 0.48, 0.5, 0.52, 1.35, 2, 3.9]) {
        expect(colorOf(-height, {glitch: 0.5}, 0.7)).toEqual(colorOf(height, {glitch: 0.5}, 0.7));
      }
    });

    test('a glitchHeight of 0 keeps the colour finite', () => {
      for (const height of [-1, 0, 0.3, 2]) {
        expect(colorOf(height, {glitch: 0.5, glitchHeight: 0}, 0.7).every(Number.isFinite)).toBe(true);
      }
    });

    test('a glitch after a day of time still slips and drops blocks', () => {
      const share = keptShareOf({glitch: 0.5, time: 86400});
      expect(share).toBeGreaterThanOrEqual(0.3);
      expect(share).toBeLessThanOrEqual(0.7);

      const lengths = BAND_MIDDLES.map((height) =>
        new Vector3().fromArray(offsetOf(height, {glitch: 0.5, time: 86400})).length(),
      );
      expect(lengths.some((length) => length > 0)).toBe(true);
      for (const length of lengths) expect(length).toBeLessThanOrEqual(0.125 + 1e-6);
    });
  });

  test('glitch beyond its ends acts as its ends', () => {
    for (let i = 0; i < 20; i++) {
      const height = (i % 10) * 0.45 - 0.2;
      const time = i * 0.29;
      const along = -1 + i * 0.1;
      expect(colorOf(height, {glitch: 1.2, time}, along)).toEqual(colorOf(height, {glitch: 1, time}, along));
      expect(colorOf(height, {glitch: -0.1, time}, along)).toEqual(colorOf(height, {glitch: 0, time}, along));
      expect(offsetOf(height / 4, {glitch: 1.2, time}, along)).toEqual(offsetOf(height / 4, {glitch: 1, time}, along));
      expect(offsetOf(height / 4, {glitch: -0.1, time}, along)).toEqual([0, 0, 0]);
    }
  });
});
