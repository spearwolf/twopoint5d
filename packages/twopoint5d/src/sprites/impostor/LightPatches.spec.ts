import {float, modelWorldMatrix, positionWorld, uniform, vec2, vec3, vec4} from 'three/tsl';
import {
  BoxGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Node,
  Quaternion,
  type UniformNode,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {describe, expect, expectTypeOf, test, vi} from 'vitest';

import {impostorFieldKinds} from '../../fields/impostorFieldKinds.js';
import {defineMeshKind} from '../../meshes/defineMeshKind.js';
import {FeatureMeshes} from '../../meshes/FeatureMeshes.js';
import {impostorFixture, rayOf} from '../../testing/impostorFixtures.js';
import {evaluateNode, nodesOf, stubShaderContext} from '../../testing/spriteGraph.js';
import {defineSprite} from '../defineSprite.js';
import {FeatureSprites} from '../FeatureSprites/FeatureSprites.js';
import {AnimatedFrames} from '../features/AnimatedFrames.js';
import {FlatPlacement} from '../features/FlatPlacement.js';
import {InstancePosition} from '../features/InstancePosition.js';
import {QuadSize} from '../features/QuadSize.js';
import {TextureColor} from '../features/TextureColor.js';
import {Tint} from '../features/Tint.js';
import {wave} from '../features/Wave.js';
import {QuadBase} from '../SpriteBase.js';
import {ColorOrder} from '../SpriteFeature.js';
import {LightPatches, type LightPatchesUniforms, lightPatchesAt, shadeByPatches} from './LightPatches.js';

// what three fills in while it renders, as uniforms a spec writes
vi.mock('three/tsl', async (importOriginal) => {
  const tsl = await importOriginal<typeof import('three/tsl')>();
  const three = await import('three/webgpu');
  return {
    ...tsl,
    modelWorldMatrix: tsl.uniform(new three.Matrix4()),
    positionWorld: tsl.uniform(new three.Vector3()),
  };
});

const uniformValue = <T>(node: unknown) => (node as UniformNode<string, T>).value;

interface Values {
  lightPatchesScale: number;
  lightPatchesShade: number;
  lightPatchesSpeed: number;
  windDirection: [number, number];
  time: number;
}

const DEFAULTS: Values = {lightPatchesScale: 30, lightPatchesShade: 0.65, lightPatchesSpeed: 2, windDirection: [1, 0], time: 0};

const uniformsOf = (values: Partial<Values> = {}): Record<string, Node> => {
  const v = {...DEFAULTS, ...values};
  return {
    lightPatchesScale: float(v.lightPatchesScale),
    lightPatchesShade: float(v.lightPatchesShade),
    lightPatchesSpeed: float(v.lightPatchesSpeed),
    windDirection: vec2(...v.windDirection),
    time: float(v.time),
  };
};

// one graph per set of values, read at any point by writing the position uniform: the integer hash is a
// graph of dozens of nodes, too many to build again for each of the 10 000 points of a lattice
const graphs = new Map<string, {at: UniformNode<'vec3', Vector3>; node: Node}>();

const light = (x: number, y: number, z: number, values: Partial<Values> = {}): number => {
  const key = JSON.stringify(values);
  let graph = graphs.get(key);
  if (!graph) {
    const v = {...DEFAULTS, ...values};
    const at = uniform(new Vector3());
    const node = lightPatchesAt(at, {
      lightPatchesScale: uniform(v.lightPatchesScale),
      lightPatchesShade: uniform(v.lightPatchesShade),
      lightPatchesSpeed: uniform(v.lightPatchesSpeed),
      windDirection: uniform(new Vector2(...v.windDirection)),
      time: uniform(v.time),
    });
    graph = {at, node};
    graphs.set(key, graph);
  }
  graph.at.value.set(x, y, z);
  return evaluateNode(graph.node) as number;
};

// 100 × 100 points over 10 · scale
const lattice = (scale = 30): [number, number][] => {
  const step = scale / 10;
  return Array.from({length: 10_000}, (_, i) => [(i % 100) * step, Math.floor(i / 100) * step]);
};
const line = (scale = 30): [number, number][] =>
  lattice(scale)
    .slice(0, 100)
    .map(([x], i) => [x!, i * (scale / 10) * 1.3]);

describe('lightPatchesAt()', () => {
  test('answers 1 everywhere at lightPatchesShade 1', () => {
    for (const [x, z] of lattice().filter((_, i) => i % 5 === 0))
      expect(light(x, 0, z, {lightPatchesShade: 1})).toBeCloseTo(1, 9);
  });

  // the integer hash of the patches is interpreted on the CPU at each of the 10 000 lattice points: ~3 s alone, more under coverage beside the other workers
  test('answers between lightPatchesShade and 1, and reaches both', () => {
    const values = lattice().map(([x, z]) => light(x, 0, z));
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0.65 - 1e-9);
      expect(value).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(values.filter((value) => Math.abs(value - 0.65) < 1e-6).length).toBeGreaterThanOrEqual(500);
    expect(values.filter((value) => Math.abs(value - 1) < 1e-6).length).toBeGreaterThanOrEqual(500);
  }, 20_000);

  test('is smooth', () => {
    for (const [x, z] of lattice().slice(0, 1000)) {
      expect(Math.abs(light(x, 0, z) - light(x + 0.03, 0, z))).toBeLessThan(0.01);
    }
  });

  test('ignores the height', () => {
    for (const [x, z] of line()) expect(light(x, -3, z)).toBe(light(x, 40, z));
  });

  test('drifts along windDirection by lightPatchesSpeed · time', () => {
    for (const [x, z] of line()) {
      expect(light(x, 0, z, {windDirection: [0.6, 0.8], time: 7.5})).toBeCloseTo(
        light(x - 0.6 * 15, 0, z - 0.8 * 15, {windDirection: [0.6, 0.8], time: 0}),
        9,
      );
    }
  });

  test('normalizes windDirection', () => {
    for (const [x, z] of line())
      expect(light(x, 0, z, {windDirection: [3, 0], time: 4})).toBeCloseTo(light(x, 0, z, {time: 4}), 9);
  });

  test('a zero windDirection holds the patches still', () => {
    for (const [x, z] of line()) {
      expect(light(x, 0, z, {windDirection: [0, 0], time: 1000})).toBe(light(x, 0, z, {windDirection: [0, 0], time: 0}));
    }
  });

  test('lightPatchesScale stretches the patches', () => {
    for (const [x, z] of line()) expect(light(2 * x, 0, 2 * z, {lightPatchesScale: 60})).toBeCloseTo(light(x, 0, z), 9);
  });

  test('a lightPatchesScale of 0 answers a finite light', () => {
    for (const scale of [0, -5]) {
      for (const [x, z] of line().slice(0, 20)) {
        const value = light(x, 0, z, {lightPatchesScale: scale});
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0.65 - 1e-9);
        expect(value).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  test('stays within lightPatchesShade and 1 far from the origin and after hours', () => {
    const near = [
      [10_000, -7_500],
      ...line()
        .slice(0, 20)
        .map(([x, z]) => [10_000 + x!, -7_500 + z!]),
    ] as [number, number][];
    for (const [x, z] of near) {
      for (const time of [0, 36_000]) {
        const value = light(x, 0, z, {time});
        expect(value).toBeGreaterThanOrEqual(0.65 - 1e-9);
        expect(value).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  test('answers fixed values for fixed inputs', () => {
    // pins the formula as the CPU evaluator works it out in double precision, not the picture a GPU draws
    const rows: [number, number, number, number][] = [
      [17.5, -9, 0, 0.6688304933145617],
      [60, 0, 10, 0.6571298963971324],
      [62, 3, 10, 0.9163666792230816],
      [58, 2, 8, 0.840787523354278],
      [3, 4, 0, 0.65],
      [-22, 61, 3.5, 1],
    ];
    for (const [x, z, time, expected] of rows) expect(light(x, 0, z, {time})).toBeCloseTo(expected, 12);
  });

  test('refuses a position that is no node', () => {
    expect(() => lightPatchesAt([1, 2, 3] as never, uniformsOf())).toThrow(
      new TypeError('lightPatchesAt: position must be a node of three/tsl, got [1, 2, 3]'),
    );
  });

  test.each([[undefined], [null], [5]])('refuses uniforms that are no object: %s', (value) => {
    expect(() => lightPatchesAt(vec3(0, 0, 0), value as never)).toThrow(TypeError);
    expect(() => lightPatchesAt(vec3(0, 0, 0), value as never)).toThrow(
      new RegExp(`^lightPatchesAt: uniforms must be an object of nodes by name.*got ${String(value)}$`),
    );
  });

  test.each(['lightPatchesScale', 'lightPatchesShade', 'lightPatchesSpeed', 'windDirection', 'time'])(
    'refuses a missing uniform, naming it: %s',
    (name) => {
      const message = `lightPatchesAt: uniforms holds no node "${name}" — hand in the uniforms of sprites or meshes with LightPatches, or a node of your own`;
      const {[name]: _gone, ...rest} = uniformsOf();
      expect(() => lightPatchesAt(vec3(0, 0, 0), rest)).toThrow(new TypeError(message));
      expect(() => lightPatchesAt(vec3(0, 0, 0), {...rest, [name]: 0 as never})).toThrow(new TypeError(message));
    },
  );

  test('reads a uniform node it is handed, so a later write reaches it', () => {
    const time = uniform(0);
    const node = lightPatchesAt(vec3(60, 0, 0), {...uniformsOf(), time});
    const before = evaluateNode(node);
    time.value = 10;
    expect(evaluateNode(node)).toBe(light(60, 0, 0, {time: 10}));
    expect(evaluateNode(node)).not.toBe(before);
  });
});

describe('LightPatches', () => {
  const swayKind = defineSprite({
    base: QuadBase,
    features: [
      InstancePosition,
      FlatPlacement,
      QuadSize,
      AnimatedFrames,
      TextureColor,
      wave({weight: 'height', axis: 'wind'}),
      LightPatches,
    ],
  });
  const swayMeshKind = defineMeshKind({features: [InstancePosition, wave({weight: 'height', axis: 'wind'}), LightPatches]});

  test('declares its uniforms, sharing windDirection and time', () => {
    expect(LightPatches.name).toBe('lightPatches');
    expect(LightPatches.uniforms).toEqual({
      lightPatchesScale: 30,
      lightPatchesShade: 0.65,
      lightPatchesSpeed: 2,
      windDirection: {value: [1, 0], shared: true},
      time: {value: 0, shared: true},
    });
    for (const slot of ['attributes', 'textures', 'requires', 'checkKind', 'mesh', 'emission', 'emissionSource'] as const) {
      expect(LightPatches[slot]).toBeUndefined();
    }
  });

  test('runs after the light and before the mask', () => {
    expect(LightPatches.color!.order).toBe(130);
    expect(LightPatches.color!.order).toBeGreaterThan(ColorOrder.Light);
    expect(LightPatches.color!.order).toBeLessThan(ColorOrder.Mask);
  });

  test('runs on a sprite kind and a mesh kind', () => {
    const sprite = defineSprite({base: QuadBase, features: [InstancePosition, FlatPlacement, Tint, LightPatches]});
    const mesh = defineMeshKind({features: [InstancePosition, LightPatches]});

    expect(sprite.pipeline.color.map(({name}) => name)).toEqual(['tint', 'lightPatches']);
    expect(mesh.pipeline.color.map(({name}) => name)).toEqual(['lightPatches']);
  });

  test('shares windDirection and time with wave() and AnimatedFrames', () => {
    const sprites = new FeatureSprites(swayKind, {capacity: 1});
    const meshes = new FeatureMeshes(swayMeshKind, {
      parts: new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()),
      capacity: 1,
    });
    for (const holder of [sprites, meshes]) {
      const names = Object.keys(holder.uniforms!);
      expect(names.filter((name) => name === 'windDirection')).toHaveLength(1);
      expect(names.filter((name) => name === 'time')).toHaveLength(1);
      holder.setUniform('windDirection', 0, 1);
      expect(holder.uniforms!['windDirection']!.value).toEqual({x: 0, y: 1});
      holder.dispose();
    }
  });

  test('the stage of the wave and the stage of the patches read the same windDirection and time nodes', () => {
    const ctx = stubShaderContext();
    const sway = nodesOf(wave({weight: 'height', axis: 'wind'}).mesh!.transform(vec3(0, 1, 0) as unknown as Node<'vec3'>, ctx));
    const patches = nodesOf(LightPatches.color!.transform(vec4(1, 1, 1, 1) as unknown as Node<'vec4'>, ctx));
    for (const name of ['windDirection', 'time']) {
      expect(sway.has(ctx.uniform(name))).toBe(true);
      expect(patches.has(ctx.uniform(name))).toBe(true);
    }
  });

  test('an impostor field runs it on the impostor and on the model', () => {
    const {spriteKind, meshKind, spriteKindUniforms, meshUniforms} = impostorFieldKinds([LightPatches], undefined);
    for (const kind of [spriteKind, meshKind]) expect(kind.pipeline.color.map(({name}) => name)).toContain('lightPatches');
    for (const uniforms of [spriteKindUniforms, meshUniforms]) {
      for (const name of ['lightPatchesScale', 'lightPatchesShade', 'lightPatchesSpeed']) expect(uniforms.has(name)).toBe(true);
    }
  });

  test('darkens rgb by the light and keeps alpha', () => {
    const values = {...DEFAULTS, windDirection: [1, 0], time: 3};
    const read = stubShaderContext(undefined, values).uniform;
    // the first 20 points of the line; the lattice is not tested here
    for (const [x, z] of line().slice(0, 20)) {
      const l = light(x, 0, z, {time: 3});
      const out = evaluateNode(
        shadeByPatches(vec4(0.8, 0.6, 0.4, 0.5) as unknown as Node<'vec4'>, vec3(x, 0, z) as unknown as Node<'vec3'>, read),
      ) as number[];
      expect(out[0]).toBeCloseTo(0.8 * l, 9);
      expect(out[1]).toBeCloseTo(0.6 * l, 9);
      expect(out[2]).toBeCloseTo(0.4 * l, 9);
      expect(out[3]).toBeCloseTo(0.5, 9);
    }
  });

  test('reads the world position of the fragment', () => {
    const color = vec4(1, 1, 1, 1) as unknown as Node<'vec4'>;
    const graph = LightPatches.color!.transform(color, stubShaderContext(undefined, {...DEFAULTS}));
    expect(nodesOf(graph).has(positionWorld as unknown as Node)).toBe(true);
  });

  describe('on an impostor', () => {
    // a sprite of scale 1.5 at (10, 0, −4), turned by 0.7, of a sheet of radius 2 whose centre stands 0.5 over
    // the origin of the object, in a mesh moved, turned and scaled by 3; patches of 0.8 units
    const YAW = 0.7;
    const SCALE = 1.5;
    const RADIUS = 2;
    const CENTER = new Vector3(0, 0.5, 0);
    const INSTANCE = new Vector3(10, 0, -4);
    const MESH = new Matrix4().compose(
      new Vector3(-3, 1, 7),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.4),
      new Vector3(3, 3, 3),
    );
    const values = {...DEFAULTS, lightPatchesScale: 0.8, time: 2};
    const SURFACE = new Vector3(0.2, 0.1, -0.6);

    // a point of the space of the object in the world, as ImpostorPlacement and the mesh carry the quad
    const placed = (point: Vector3) =>
      point
        .clone()
        .multiplyScalar(RADIUS * SCALE)
        .add(CENTER.clone().multiplyScalar(SCALE))
        .applyAxisAngle(new Vector3(0, 1, 0), YAW)
        .add(INSTANCE)
        .applyMatrix4(MESH);

    const shadeOn = (frame: ReturnType<typeof impostorFixture>) => {
      const ctx = stubShaderContext(frame, {
        ...values,
        impostorSheet: [4, 128, RADIUS, 0],
        impostorCenter: CENTER.toArray(),
        scale: SCALE,
        instancePosition: INSTANCE.toArray(),
        yaw: YAW,
      });
      return LightPatches.color!.transform(vec4(1, 1, 1, 1) as unknown as Node<'vec4'>, ctx);
    };

    const withSurface = () => {
      const frame = impostorFixture({yaw: YAW, quad: [0.6, -0.3]});
      const surface = vec3(...SURFACE.toArray()) as unknown as Node<'vec3'>;
      return {...frame, impostor: {...frame.impostor, surface}};
    };

    test('reads the patch where the ray meets the object, placed as the quad is, not at the quad', () => {
      const frame = withSurface();
      // the fragment as three places it: the point of the quad, carried into the world
      const quad = placed(rayOf(frame.impostor).origin);
      uniformValue<Vector3>(positionWorld).copy(quad);
      uniformValue<Matrix4>(modelWorldMatrix).copy(MESH);

      const there = placed(SURFACE);
      const expected = light(there.x, there.y, there.z, values);
      const [r, g, b, a] = evaluateNode(shadeOn(frame)) as number[];
      expect([r, g, b]).toEqual([expect.closeTo(expected, 9), expect.closeTo(expected, 9), expect.closeTo(expected, 9)]);
      expect(a).toBe(1);
      expect(Math.abs(expected - light(quad.x, quad.y, quad.z, values))).toBeGreaterThan(0.05);
    });

    test('keeps what the mesh stages moved the quad by, a sway of wave() among them', () => {
      const frame = withSurface();
      const sway = new Vector3(-0.25, 0, -0.75);
      const quad = placed(rayOf(frame.impostor).origin).add(sway);
      uniformValue<Vector3>(positionWorld).copy(quad);
      uniformValue<Matrix4>(modelWorldMatrix).copy(MESH);

      const there = placed(SURFACE).add(sway);
      const expected = light(there.x, there.y, there.z, values);
      expect((evaluateNode(shadeOn(frame)) as number[])[0]).toBeCloseTo(expected, 9);
      expect(Math.abs(expected - light(quad.x, quad.y, quad.z, values))).toBeGreaterThan(0.05);
      expect(Math.abs(expected - light(...(placed(SURFACE).toArray() as [number, number, number]), values))).toBeGreaterThan(
        0.05,
      );
    });

    test('reads the surface point of the frame', () => {
      const frame = withSurface();
      expect(nodesOf(shadeOn(frame)).has(frame.impostor.surface)).toBe(true);
    });

    test('an impostor frame without a surface point — no ImpostorSurface in the kind — reads the patch at the quad', () => {
      const frame = impostorFixture({yaw: YAW});
      uniformValue<Vector3>(positionWorld).set(3, 0, -1.5);
      uniformValue<Matrix4>(modelWorldMatrix).copy(MESH);

      const graph = shadeOn(frame);
      expect(nodesOf(graph).has(modelWorldMatrix as unknown as Node)).toBe(false);
      expect((evaluateNode(graph) as number[])[0]).toBeCloseTo(light(3, 0, -1.5, values), 9);
    });
  });

  test('builds on a model without reading the frame, which a model does not have', () => {
    const meshes = new FeatureMeshes(defineMeshKind({features: [InstancePosition, LightPatches]}), {
      parts: new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()),
      capacity: 1,
    });
    meshes.dispose();
  });

  test('takes the uniforms of a holder as LightPatchesUniforms', () => {
    const sprites = new FeatureSprites(swayKind, {capacity: 1});
    expectTypeOf(sprites.uniforms!).toExtend<LightPatchesUniforms>();
    sprites.dispose();
  });
});
