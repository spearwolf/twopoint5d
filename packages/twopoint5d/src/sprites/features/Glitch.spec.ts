import {float, modelViewMatrix, vec3} from 'three/tsl';
import {type Camera, type Matrix4, type Node, PerspectiveCamera, type UniformNode, Vector3} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';

import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {VertexObjectPool} from '../../vertex-objects/VertexObjectPool.js';
import {defineSprite, type SpriteOf} from '../defineSprite.js';
import {FeatureSpritesMaterial} from '../FeatureSprites/FeatureSpritesMaterial.js';
import {QuadBase} from '../SpriteBase.js';
import {MeshOrder} from '../SpriteFeature.js';
import {AnimatedFrames} from './AnimatedFrames.js';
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

  test('requires InstancePosition', () => {
    expect(() => defineSprite({base: QuadBase, features: [FlatPlacement, Glitch]})).toThrow(/"instancePosition"/);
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
      expect(Object.keys(material.uniforms).filter((name) => name === 'time')).toHaveLength(1);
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
});
