import {
  cameraPosition,
  cameraProjectionMatrix,
  float,
  modelViewMatrix,
  modelWorldMatrixInverse,
  screenSize,
  vec4,
} from 'three/tsl';
import {
  type Camera,
  type Matrix4,
  type Node,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  type UniformNode,
  type Vector2,
  Vector3,
  type VaryingNode,
} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';

import {evaluateNode, stubShaderContext} from '../../testing/spriteGraph.js';
import {cameraEyeLocal} from '../cameraNodes.js';
import type {ImpostorFrameNodes} from './impostorNodes.js';
import {flat, impostorFrame} from './impostorNodes.js';
import {triangleIndex, viewTriangle} from './octahedron.js';

// what three fills in while it renders, as uniforms a spec writes
vi.mock('three/tsl', async (importOriginal) => {
  const tsl = await importOriginal<typeof import('three/tsl')>();
  const three = await import('three/webgpu');
  return {
    ...tsl,
    cameraPosition: tsl.uniform(new three.Vector3()),
    cameraProjectionMatrix: tsl.uniform(new three.Matrix4()),
    modelViewMatrix: tsl.uniform(new three.Matrix4()),
    modelWorldMatrixInverse: tsl.uniform(new three.Matrix4()),
    screenSize: tsl.uniform(new three.Vector2()),
  };
});

const SCREEN_HEIGHT = 600;

const uniformValue = <T>(node: unknown) => (node as UniformNode<string, T>).value;

const lookThrough = (camera: Camera, mesh = new Object3D()) => {
  camera.updateMatrixWorld();
  mesh.updateMatrixWorld();
  uniformValue<Vector3>(cameraPosition).setFromMatrixPosition(camera.matrixWorld);
  uniformValue<Matrix4>(cameraProjectionMatrix).copy(camera.projectionMatrix);
  uniformValue<Matrix4>(modelViewMatrix).multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
  uniformValue<Matrix4>(modelWorldMatrixInverse).copy(mesh.matrixWorld).invert();
  uniformValue<Vector2>(screenSize).set(800, SCREEN_HEIGHT);
};

const perspectiveAt = (x: number, y: number, z: number, target = new Vector3()) => {
  const camera = new PerspectiveCamera(60, 800 / SCREEN_HEIGHT, 0.1, 1000);
  camera.position.set(x, y, z);
  camera.lookAt(target);
  return camera;
};

const orthographicAt = (x: number, y: number, z: number, height = 6) => {
  const camera = new OrthographicCamera((-height * 2) / 3, (height * 2) / 3, height / 2, -height / 2, 0.1, 100);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  return camera;
};

interface Sprite {
  position?: [number, number, number];
  yaw?: number;
  scale?: number;
  uv?: [number, number];
  center?: [number, number, number];
  radius?: number;
  views?: number;
  cellSize?: number;
}

const contextOf = ({
  position = [0, 0, 0],
  yaw = 0,
  scale = 1,
  uv = [0, 0],
  center = [0, 0, 0],
  radius = 1,
  views = 12,
  cellSize = 128,
}: Sprite) =>
  stubShaderContext(undefined, {
    instancePosition: position,
    yaw,
    scale,
    uv,
    impostorCenter: center,
    impostorSheet: [views, cellSize, radius, 0],
  });

const impostorOf = (sprite: Sprite, eye = cameraEyeLocal()) => impostorFrame(contextOf(sprite), eye).impostor!;

const read = (node: Node) => evaluateNode(node) as number[];
const vector = (node: Node<'vec3'>) => new Vector3().fromArray(read(node));

const expectNear = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i], `component ${i} of ${actual}`).toBeCloseTo(value, 5));
};

const valuesOf = (impostor: ImpostorFrameNodes): number[] =>
  [...impostor.cells, ...Object.values(impostor).filter((value) => !Array.isArray(value))].flatMap((node) =>
    evaluateNode(node as Node),
  );

beforeEach(() => lookThrough(perspectiveAt(0, 0, 10)));

describe('cameraEyeLocal()', () => {
  test('a perspective camera is a point, in the local space of the mesh', () => {
    const mesh = new Object3D();
    mesh.position.set(1, 0, 0);
    mesh.rotation.y = Math.PI / 2;
    mesh.scale.setScalar(2);
    lookThrough(perspectiveAt(1, 4, 6), mesh);

    expectNear(read(cameraEyeLocal()), [-3, 2, 0, 1]);
  });

  test('an orthographic camera is the direction towards it, and the position has no influence', () => {
    lookThrough(orthographicAt(0, 10, 10));

    expectNear(read(cameraEyeLocal()), [0, Math.SQRT1_2, Math.SQRT1_2, 0]);
    const here = impostorOf({});
    const there = impostorOf({position: [7, -2, 3], center: [0, 1, 0]});
    expect(read(there.eye)[3]).toBe(0);
    expectNear(read(there.eye), read(here.eye));
    expectNear(read(there.right), read(here.right));
  });
});

describe('impostorFrame()', () => {
  test('answers the whole texture for the tex coords', () => {
    expect(read(impostorFrame(contextOf({}), cameraEyeLocal()).texCoords)).toEqual([0, 0, 1, 1]);
  });

  test('the eye follows position, yaw and scale', () => {
    lookThrough(perspectiveAt(5, 2, 8));

    const {eye, turn} = impostorOf({position: [5, 0, 0], yaw: Math.PI / 2, scale: 2, center: [0, 1, 0]});

    expectNear(read(eye), [-4, 0, 0, 1]);
    expectNear(read(turn), [0, 1]);
  });

  test('the eye counts in radii, from a centre that turns along with the sprite', () => {
    // the centre (1, 0, 0) turned by 90° lies at (0, 0, -1), 4 in front of the eye
    const {eye} = impostorOf({yaw: Math.PI / 2, center: [1, 0, 0], radius: 2}, vec4(0, 0, 3, 1) as unknown as Node<'vec4'>);

    expectNear(read(eye), [-2, 0, 0, 1]);
  });

  test.each([
    ['in front and above', [3, 4, 5]],
    ['behind', [-2, 1, -6]],
    ['level', [5, 0, 1]],
  ] as [string, [number, number, number]][])('the quad stands across the direction to the eye: %s', (_, at) => {
    lookThrough(perspectiveAt(...at));
    const impostor = impostorOf({yaw: 0.7});
    const right = vector(impostor.right);
    const up = vector(impostor.up);
    const towardsEye = new Vector3().fromArray(read(impostor.eye)).normalize();

    expect(right.y).toBe(0);
    expect(up.y).toBeGreaterThan(0);
    expect(right.length()).toBeCloseTo(1, 5);
    expect(up.length()).toBeCloseTo(1, 5);
    expectNear(new Vector3().crossVectors(right, up).toArray(), towardsEye.toArray());
  });

  test('picks the cells, the weights and the record of the direction to the eye', () => {
    lookThrough(perspectiveAt(3, 4, 5));
    const expected = viewTriangle(8, new Vector3(3, 4, 5).normalize());

    const {cells, weights, record} = impostorOf({views: 8});

    cells.forEach((cell, k) => expectNear(read(cell), expected.cells[k]!));
    expectNear(read(weights), expected.weights);
    expect(evaluateNode(record)).toBe(triangleIndex(8, expected.i, expected.j, expected.upper));
  });

  test('an eye below the horizon picks the pictures of the horizon', () => {
    const {cells, weights} = impostorOf({}, vec4(3, -4, 5, 1) as unknown as Node<'vec4'>);
    const level = impostorOf({}, vec4(3, 0, 5, 1) as unknown as Node<'vec4'>);

    expect(cells.map((cell) => read(cell))).toEqual(level.cells.map((cell) => read(cell)));
    expectNear(read(weights), read(level.weights));
  });

  test('below the horizon the quad stands upright, facing the eye as from the horizon', () => {
    const impostor = impostorOf({}, vec4(3, -20, 4, 1) as unknown as Node<'vec4'>);

    expectNear(read(impostor.up), [0, 1, 0]);
    expectNear(read(impostor.right), [0.8, 0, -0.6]);
    expectNear(read(impostor.eye), [3, -20, 4, 1]);
  });

  test('the quad does not jump as the eye crosses the horizon', () => {
    const above = impostorOf({}, vec4(3, 1e-4, 4, 1) as unknown as Node<'vec4'>);
    const below = impostorOf({}, vec4(3, -1e-4, 4, 1) as unknown as Node<'vec4'>);

    expect(vector(above.right).distanceTo(vector(below.right))).toBeLessThan(1e-3);
    expect(vector(above.up).distanceTo(vector(below.up))).toBeLessThan(1e-3);
  });

  test('straight below the centre the quad lies as it does for an eye at the zenith', () => {
    const {right, up, eye} = impostorOf({}, vec4(0, -10, 0, 1) as unknown as Node<'vec4'>);

    expect(read(right)).toEqual([1, 0, 0]);
    expectNear(read(up), [0, 0, -1]);
    expectNear(read(eye), [0, -10, 0, 1]);
  });

  test('the quad is the uv over [-1, 1]², y up', () => {
    expect(read(impostorOf({uv: [0, 0]}).quad)).toEqual([-1, 1]);
    expect(read(impostorOf({uv: [1, 1]}).quad)).toEqual([1, -1]);
    expect(read(impostorOf({uv: [0.5, 0.25]}).quad)).toEqual([0, 0.5]);
  });

  test.each([
    ['perspective', perspectiveAt(1, 3, 12)],
    ['orthographic', orthographicAt(1, 3, 12)],
  ])('the height is the one the square has on the screen under a %s camera', (_, camera) => {
    const mesh = new Object3D();
    mesh.scale.setScalar(1.5);
    lookThrough(camera, mesh);
    const sprite = {position: [1, 2, 0], scale: 2, radius: 0.75, center: [0, 0.5, 0]} satisfies Sprite;

    // the square at the depth of the centre, its edge carried through the camera
    const centre = new Vector3(1, 3, 0).multiplyScalar(1.5).applyMatrix4(camera.matrixWorldInverse);
    const edge = 2 * 0.75 * 2 * 1.5;
    const top = centre.clone().setY(centre.y + edge / 2);
    const bottom = centre.clone().setY(centre.y - edge / 2);
    const onScreen = (v: Vector3) => (v.applyMatrix4(camera.projectionMatrix).y * SCREEN_HEIGHT) / 2;

    expect(evaluateNode(impostorOf(sprite).height)).toBeCloseTo(onScreen(top) - onScreen(bottom), 4);
  });

  test('the height and the level are those of the camera, whatever the eye', () => {
    const fromCamera = impostorOf({});
    const fromLight = impostorOf({}, vec4(0, 1, 0.5, 0) as unknown as Node<'vec4'>);

    expect(evaluateNode(fromLight.height)).toBe(evaluateNode(fromCamera.height));
    expect(evaluateNode(fromLight.level)).toBe(evaluateNode(fromCamera.level));
  });

  test('the level is that at which a texel is a pixel, from 0 to the last one', () => {
    // an orthographic camera as high as the screen: one unit is one pixel
    lookThrough(orthographicAt(0, 0, 10, SCREEN_HEIGHT));
    const levelAt = (height: number, cellSize = 128) => evaluateNode(impostorOf({radius: height / 2, cellSize}).level) as number;

    expect(levelAt(120)).toBeCloseTo(0, 5);
    expect(levelAt(60)).toBeCloseTo(1, 5);
    expect(levelAt(30)).toBeCloseTo(2, 5);
    expect(levelAt(500)).toBe(0);
    expect(levelAt(1)).toBe(4);
    expect(levelAt(1, 512)).toBe(6);
  });

  test.each([
    ['at the zenith', [0, 10, 0, 1]],
    ['at the centre', [0, 0, 0, 1]],
    ['straight below', [0, -10, 0, 1]],
    ['below the horizon', [4, -3, 2, 1]],
    ['inside the bounding sphere', [0.1, 0.2, 0.1, 1]],
    ['a light at the zenith', [0, 1, 0, 0]],
    ['a light without a direction', [0, 0, 0, 0]],
  ] as [string, [number, number, number, number]][])('an eye %s gives finite numbers', (_, eye) => {
    const impostor = impostorOf({}, vec4(...eye) as unknown as Node<'vec4'>);

    for (const value of valuesOf(impostor)) expect(Number.isFinite(value)).toBe(true);
    expect(vector(impostor.right).length()).toBeCloseTo(1, 5);
    expect(vector(impostor.up).length()).toBeCloseTo(1, 5);
  });

  test.each([
    ['a radius of 0', {radius: 0}],
    ['a scale of 0', {scale: 0}],
    ['a centre in the plane of the camera', {position: [3, 0, 10]}],
    ['a centre behind the camera', {position: [0, 0, 20]}],
  ] as [string, Sprite][])('%s gives finite numbers', (_, sprite) => {
    for (const value of valuesOf(impostorOf(sprite))) expect(Number.isFinite(value)).toBe(true);
  });

  test('a centre behind the camera reads level 0', () => {
    expect(evaluateNode(impostorOf({position: [0, 0, 20]}).level)).toBe(0);
  });
});

describe('flat()', () => {
  test('answers one varying per node, not interpolated', () => {
    const node = float(3) as unknown as Node<'float'>;
    const carried = flat(node);
    const varying = carried as unknown as VaryingNode<'float'>;

    expect(flat(node)).toBe(carried);
    expect(flat(float(3) as unknown as Node<'float'>)).not.toBe(carried);
    expect([varying.isVaryingNode, varying.interpolationType, varying.interpolationSampling]).toEqual([true, 'flat', 'either']);
    expect(evaluateNode(carried)).toBe(3);
  });
});
