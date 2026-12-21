import {
  add,
  cameraProjectionMatrix,
  clamp,
  cos,
  cross,
  div,
  length,
  log2,
  max,
  modelViewMatrix,
  mul,
  screenSize,
  select,
  sin,
  sub,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {cameraBackLocal, cameraPositionLocal} from '../cameraNodes.js';
import {matrixColumn} from '../matrixColumn.js';
import type {SpriteFrameContext, SpriteFrameNodes} from '../SpriteFeature.js';
import {viewRightNode, viewTriangleNode} from './octahedron.js';

/**
 * What a sprite that shows an object from every side — an impostor — hands from its frame slot to
 * the stages after it: the three pictures of its sheet that are blended, and the quad they are drawn
 * on. Every node but `quad`, `at`, `trust`, `normal` and `surface` has one value for the whole sprite.
 */
export interface ImpostorFrameNodes {
  /** The column and row of each of the three pictures in the sheet. */
  readonly cells: readonly [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>];
  /** How much each picture counts; they sum to 1. */
  readonly weights: Node<'vec3'>;
  /** The index of the triangle of neighbouring pictures the view falls into. */
  readonly record: Node<'float'>;
  /** The mip level the sheet is read at. */
  readonly level: Node<'float'>;
  /** The height of the uncut quad on the screen, in pixels. */
  readonly height: Node<'float'>;
  /**
   * The unit vector to the right of the quad, in the space of the object. The quad stands across the
   * direction to the eye; for an eye below the horizon it stands upright, as for one at the horizon.
   */
  readonly right: Node<'vec3'>;
  /** The unit vector to the top of the quad, in the space of the object; see `right`. */
  readonly up: Node<'vec3'>;
  /**
   * The eye the object is seen from, in the space of the object: from the centre of its bounding
   * sphere, in radii, below the horizon as well. With a `w` of 1 a point, with 0 a direction.
   */
  readonly eye: Node<'vec4'>;
  /** The cosine and the sine of the yaw, which turns the space of the object into that of the mesh. */
  readonly turn: Node<'vec2'>;
  /** Where the vertex lies on the uncut quad, in [−1, 1]², y up. */
  readonly quad: Node<'vec2'>;
  /** Where the sheet is read for each of the three pictures, as uv. */
  readonly at?: readonly [Node<'vec2'>, Node<'vec2'>, Node<'vec2'>];
  /**
   * How far each picture is to be trusted at `at`, above 0 and up to 1: less, the farther what it shows
   * there lies from the point the three are read at. Without it each is trusted.
   */
  readonly trust?: Node<'vec3'>;
  /** The normal of the object, in the space of the mesh. */
  readonly normal?: Node<'vec3'>;
  /**
   * Where the ray of the fragment meets the object, in the space of the object, as `eye` is: from the
   * centre of its bounding sphere, in radii, before the yaw `turn`. Without coverage, where the sheet
   * shows nothing, the point on the quad the ray starts from.
   */
  readonly surface?: Node<'vec3'>;
}

/**
 * The uniforms that describe the sheet: `impostorSheet` as `[views, cellSize, radius, 0]` and
 * `impostorCenter`, the centre of the bounding sphere from the origin of the object. Several features
 * read them, and each that does declares them.
 *
 * @internal
 */
export const IMPOSTOR_UNIFORMS = {
  impostorSheet: {value: [12, 128, 1, 0], shared: true},
  impostorCenter: {value: [0, 0, 0], shared: true},
} as const;

/**
 * What a length, a size, a depth and a coverage are kept from falling below before something is divided
 * by them: far below every size that shows, far above the smallest normal float.
 *
 * @internal
 */
export const NOTHING = 1e-20;

/** The share of a cell its picture fills, the rest is margin. @internal */
export const PICTURE_SHARE = 15 / 16;

// the smallest mip level leaves a cell 8 texels wide, as log2
const SMALLEST_CELL = 3;

/**
 * The pictures in a frame; `subject` is the feature that needs them.
 *
 * @throws an `Error` for a frame that holds none
 * @internal
 */
export const impostorIn = (frame: SpriteFrameNodes, subject: string): ImpostorFrameNodes => {
  if (frame.impostor === undefined) {
    throw new Error(`${subject}: the frame holds no impostor — the kind or the pass needs ImpostorView`);
  }
  return frame.impostor;
};

/** `v` turned about +Y, the turn given as cosine and sine. @internal */
export const turnedAboutY = (v: Node<'vec3'>, turn: Node<'vec2'>): Node<'vec3'> =>
  vec3(add(mul(turn.x, v.x), mul(turn.y, v.z)), v.y, sub(mul(turn.x, v.z), mul(turn.y, v.x)));

/**
 * The camera as an eye in the local space of the mesh: its position and a 1, or for an orthographic
 * camera the direction towards it and a 0.
 *
 * @internal
 */
export const cameraEyeLocal = (): Node<'vec4'> =>
  // the last element of a projection matrix is 1 for an orthographic camera and 0 for a perspective one
  select(matrixColumn(cameraProjectionMatrix, 3).w.lessThan(0.5), vec4(cameraPositionLocal(), 1), vec4(cameraBackLocal(), 0));

// the height, in pixels, of an upright edge of `size` at `center`, both in the local space of the mesh.
// A centre at or behind the camera counts as close to it, which gives a height without bounds
const heightOnScreen = (size: Node<'float'>, center: Node<'vec3'>): Node<'float'> => {
  const depth = mul(cameraProjectionMatrix, mul(modelViewMatrix, vec4(center, 1))).w;
  const inView = mul(size, length(matrixColumn(modelViewMatrix, 0).xyz));
  return div(mul(inView, matrixColumn(cameraProjectionMatrix, 1).y.abs(), screenSize.y, 0.5), max(depth, NOTHING));
};

/**
 * The frame of an impostor seen from `eyeLocal` — `[x, y, z, 1]` a point, `[x, y, z, 0]` a direction
 * towards it, in the local space of the mesh. The eye picks the pictures and turns the quad, both as
 * seen from the horizon when it lies below; `height` and `level` are always those of the camera, whose
 * pixels are drawn.
 *
 * @internal
 */
export const impostorFrame = (ctx: SpriteFrameContext, eyeLocal: Node<'vec4'>): SpriteFrameNodes => {
  const sheet = ctx.uniform<'vec4'>('impostorSheet');
  const yaw = ctx.attribute<'float'>('yaw');
  const scale = ctx.attribute<'float'>('scale');
  const uv = ctx.attribute<'vec2'>('uv');

  const turn = vec2(cos(yaw), sin(yaw));
  const center = add(
    ctx.attribute<'vec3'>('instancePosition'),
    turnedAboutY(mul(ctx.uniform<'vec3'>('impostorCenter'), scale), turn),
  );
  const radius = mul(sheet.z, scale);

  const towardsEye = turnedAboutY(sub(eyeLocal.xyz, mul(center, eyeLocal.w)), vec2(turn.x, turn.y.negate()));
  // the direction the pictures are picked for and the quad stands across. There are none from below the
  // horizon, so an eye down there is taken at the horizon, and the quad lies in the plane the pictures
  // were taken in. It comes from the vector before that is measured in radii: a radius of 0 has none
  const aboveHorizon = vec3(towardsEye.x, max(towardsEye.y, 0), towardsEye.z);
  const distance = length(aboveHorizon);
  const view = select(distance.lessThan(NOTHING), vec3(0, 1, 0), div(aboveHorizon, max(distance, NOTHING)));
  const right = viewRightNode(view);

  const height = heightOnScreen(mul(radius, 2), center);
  const level = clamp(log2(div(mul(sheet.y, PICTURE_SHARE), max(height, NOTHING))), 0, sub(log2(sheet.y), SMALLEST_CELL));

  return {
    texCoords: vec4(0, 0, 1, 1),
    impostor: {
      ...viewTriangleNode(sheet.x, view),
      level,
      height,
      right,
      up: cross(view, right),
      eye: vec4(div(towardsEye, max(radius, NOTHING)), eyeLocal.w),
      turn,
      quad: vec2(sub(mul(uv.x, 2), 1), sub(1, mul(uv.y, 2))),
    },
  };
};

const flats = new WeakMap<Node, Node>();

/**
 * Carries a node that has one value for the whole sprite from the vertex to the fragment stage
 * without interpolation. The same node answers the same varying, since a shader has few of them: hand
 * in the whole vector and take its components from the answer, as each `v.x` is a node of its own.
 *
 * @internal
 */
export const flat = <T extends string>(node: Node<T>): Node<T> => {
  let carried = flats.get(node) as Node<T> | undefined;
  if (carried === undefined) {
    // 'either' takes the value of any vertex: they are all the same
    carried = varying(node).setInterpolation('flat', 'either');
    flats.set(node, carried);
  }
  return carried;
};
