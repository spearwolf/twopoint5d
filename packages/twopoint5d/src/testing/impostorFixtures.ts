import {vec2, vec3, vec4} from 'three/tsl';
import {DataTexture, FloatType, type Node, RGBAFormat, type TextureNode, Vector2, Vector3} from 'three/webgpu';
import {type ImpostorFrameNodes, impostorFrame} from '../sprites/impostor/impostorNodes.js';
import {cellDirection, viewBasis} from '../sprites/impostor/octahedron.js';
import type {SpriteFrameNodes} from '../sprites/SpriteFeature.js';
import {evaluateNode, stubShaderContext, textureNodesOf} from './spriteGraph.js';

/** The pictures along each side of the sheets below, unless told otherwise. */
export const VIEWS = 4;

/** The uniforms of a sheet of `views` pictures a side around the origin, for `stubShaderContext()`. */
export const sheetUniforms = (views: number = VIEWS) => ({impostorSheet: [views, 128, 1, 0], impostorCenter: [0, 0, 0]}) as const;

/** {@link sheetUniforms} of {@link VIEWS} pictures a side. */
export const SHEET_UNIFORMS = sheetUniforms();

export interface ImpostorFixture {
  /** The eye, as `[x, y, z, 1]` a point, as `[x, y, z, 0]` a direction. */
  readonly eye?: readonly [number, number, number, number];
  /** Where the fragment lies on the quad. */
  readonly quad?: readonly [number, number];
  readonly weights?: readonly [number, number, number];
  readonly yaw?: number;
  readonly views?: number;
}

/** The frame of an impostor at the origin, of constants, as `impostorFrame()` builds it. */
export const impostorFixture = ({
  eye = [5, 3, 4, 1],
  quad = [0.3, -0.4],
  weights,
  yaw = 0,
  views = VIEWS,
}: ImpostorFixture = {}): SpriteFrameNodes & {readonly impostor: ImpostorFrameNodes} => {
  const ctx = stubShaderContext(undefined, {instancePosition: [0, 0, 0], yaw, scale: 1, uv: [0, 0], ...sheetUniforms(views)});
  const frame = impostorFrame(ctx, vec4(...eye) as unknown as Node<'vec4'>);
  return {
    ...frame,
    impostor: {
      ...frame.impostor!,
      quad: vec2(...quad) as unknown as Node<'vec2'>,
      ...(weights && {weights: vec3(...weights) as unknown as Node<'vec3'>}),
    },
  };
};

/** The three cells a frame is blended from. */
export const cellsOf = ({cells}: ImpostorFrameNodes): [number, number][] =>
  cells.map((cell) => evaluateNode(cell) as [number, number]);

/** The basis picture `(i, j)` was taken with. */
export const basisOf = (
  [i, j]: readonly [number, number],
  views: number = VIEWS,
): {normal: Vector3; right: Vector3; up: Vector3} => {
  const basis = {normal: cellDirection(views, i, j, new Vector3()), right: new Vector3(), up: new Vector3()};
  viewBasis(basis.normal, basis.right, basis.up);
  return basis;
};

/** A sheet of one texel per picture, `texel(cell)` its value. */
export const sheetOf = (texel: (cell: [number, number]) => readonly [number, number, number, number]): DataTexture => {
  const data = new Float32Array(VIEWS * VIEWS * 4);
  for (let j = 0; j < VIEWS; j++) for (let i = 0; i < VIEWS; i++) data.set(texel([i, j]), (j * VIEWS + i) * 4);
  return new DataTexture(data, VIEWS, VIEWS, RGBAFormat, FloatType);
};

/** The samples in the graph below `root`, without the nodes they were made from by `level()`. */
export const lookupsOf = (root: Node): TextureNode[] => {
  const nodes = textureNodesOf(root);
  const bases = new Set(nodes.map(({referenceNode}) => referenceNode));
  return nodes.filter((node) => !bases.has(node));
};

/** The ray of the fragment of a frame, worked out on the cpu: from the quad, away from the eye. */
export const rayOf = ({right, up, quad, eye}: ImpostorFrameNodes): {origin: Vector3; direction: Vector3} => {
  const read = (node: Node) => evaluateNode(node) as number[];
  const [x, y] = read(quad) as [number, number];
  const [ex, ey, ez, w] = read(eye) as [number, number, number, number];
  const origin = new Vector3()
    .addScaledVector(new Vector3().fromArray(read(right)), x)
    .addScaledVector(new Vector3().fromArray(read(up)), y);
  return {
    origin,
    direction: origin
      .clone()
      .multiplyScalar(w)
      .sub(new Vector3(ex, ey, ez))
      .normalize(),
  };
};

/** The uv at which a sheet holds `point` in the picture `cell`: 15/16 of a cell are the picture, y runs down. */
export const uvOf = (cell: readonly [number, number], point: Vector3, views: number = VIEWS): Vector2 => {
  const {right, up} = basisOf(cell, views);
  const hold = (x: number) => Math.min(Math.max(x, -33 / 32), 33 / 32);
  return new Vector2(
    (cell[0] + 0.5 + (hold(point.dot(right)) * 15) / 32) / views,
    (cell[1] + 0.5 - (hold(point.dot(up)) * 15) / 32) / views,
  );
};

/** Where the ray of a frame meets the plane across each of its three pictures, `height` along the normal from the centre. */
export const planeHitsOf = (impostor: ImpostorFrameNodes, height = 0): {t: number; uv: Vector2}[] => {
  const {origin, direction} = rayOf(impostor);
  return cellsOf(impostor).map((cell) => {
    const {normal} = basisOf(cell);
    const t = (height - origin.dot(normal)) / direction.dot(normal);
    return {t, uv: uvOf(cell, origin.clone().addScaledVector(direction, t))};
  });
};

/** mulberry32: a seeded generator, so that no run depends on Math.random(). */
export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Directions spread evenly over the upper hemisphere. */
export const hemisphereDirections = (count: number, seed: number): Vector3[] => {
  const random = seeded(seed);
  return Array.from({length: count}, () => {
    const y = random();
    const angle = random() * 2 * Math.PI;
    const r = Math.sqrt(1 - y * y);
    return new Vector3(r * Math.cos(angle), y, r * Math.sin(angle));
  });
};
