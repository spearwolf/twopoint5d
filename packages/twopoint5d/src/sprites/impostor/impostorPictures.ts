import {add, clamp, cross, div, dot, min, mul, normalize, sub, varying, vec2} from 'three/tsl';
import type {Node} from 'three/webgpu';
import type {SpriteFrameContext} from '../SpriteFeature.js';
import {asTextureNode} from '../typedNodes.js';
import {flat, type ImpostorFrameNodes, PICTURE_SHARE} from './impostorNodes.js';
import {decodeViewNode, viewRightNode} from './octahedron.js';

// how far from its middle a picture is read, in halves of its width: about half the margin past its edge, so
// that a point outside the picture reads the margin, 17/1024 of a cell short of the neighbour. The linear filter
// reaches half a texel further, which stays in the cell while a cell is 32 texels or more; at the two smallest
// mip levels, cells of 16 and 8 texels, a lookup at the limit takes 0.23 and 0.37 of its value from the neighbour
const FARTHEST = 33 / 32;

// The ray falls towards the plane of a picture at this rate at least. It runs away from the eye, not from
// the direction of the picture: with few pictures and a near eye, or an eye almost straight below, the two
// lie up to a right angle apart and more, the ray meets the plane far off or behind it, and that distance
// would carry off the one all three pictures share. With 12 pictures a side and an eye above the horizon,
// 6 radii off or more, the rate stays above 0.78
const LEAST_SLOPE = 0.1;

/** One value for each of the three pictures a sprite is blended from. @internal */
export type PerPicture<T> = readonly [T, T, T];

/** Asks `of` for each of the three pictures. @internal */
export const perPicture = <T>(of: (k: 0 | 1 | 2) => T): PerPicture<T> => [of(0), of(1), of(2)];

/**
 * One of the three pictures as a fragment sees it, along its ray from the eye through the quad. The
 * distance on the ray counts from the quad, away from the eye; lengths are in radii of the object.
 *
 * @internal
 */
export interface ImpostorPicture {
  /** How much the picture counts. */
  readonly weight: Node<'float'>;
  /** The direction the picture was taken from, and the right and up it was taken with. */
  readonly normal: Node<'vec3'>;
  readonly right: Node<'vec3'>;
  readonly up: Node<'vec3'>;
  /** The height of the fragment over the plane of the picture, which runs through the centre of the object. */
  readonly height: Node<'float'>;
  /**
   * How much the ray gains in that height per unit of distance. Below 0, as the ray falls towards the
   * object; held to −0.1 or less where it runs along the plane or rises from it.
   */
  readonly slope: Node<'float'>;
  /** The height over the plane of the picture of the point of the ray at `distance`. */
  heightAt(distance: Node<'float'>): Node<'float'>;
  /** Where the sheet shows the point of the ray at `distance` in this picture, as uv. */
  lookup(distance: Node<'float'>): Node<'vec2'>;
}

const rays = new WeakMap<Node, {readonly point: Node<'vec3'>; readonly ray: Node<'vec3'>}>();

/**
 * The ray of the fragment, in the space of the object: from `point`, where the fragment lies on the
 * quad, along the unit vector `ray`, away from the eye. The same quad answers the same nodes — a frame
 * holds one quad, and the stages that read the ray share its varying.
 *
 * @internal
 */
export const rayOfFragment = (impostor: ImpostorFrameNodes): {readonly point: Node<'vec3'>; readonly ray: Node<'vec3'>} => {
  let found = rays.get(impostor.quad);
  if (found === undefined) {
    const {quad} = impostor;
    const point = varying(add(mul(impostor.right, quad.x), mul(impostor.up, quad.y)));
    const eye = flat(impostor.eye);
    found = {point, ray: normalize(sub(mul(point, eye.w), eye.xyz))};
    rays.set(quad, found);
  }
  return found;
};

/** The three pictures of `impostor`, for the fragment stage. @internal */
export const impostorPictures = (impostor: ImpostorFrameNodes, views: Node<'float'>): PerPicture<ImpostorPicture> => {
  const {point, ray} = rayOfFragment(impostor);
  const weights = flat(impostor.weights);

  return perPicture((k) => {
    const cell = flat(impostor.cells[k]);
    const normal = decodeViewNode(sub(mul(div(cell, sub(views, 1)), 2), 1));
    const right = viewRightNode(normal);
    const up = cross(normal, right);
    const height = dot(point, normal);
    const slope = dot(ray, normal);
    return {
      weight: [weights.x, weights.y, weights.z][k]!,
      normal,
      right,
      up,
      height,
      slope: min(slope, -LEAST_SLOPE),
      heightAt: (distance) => add(height, mul(slope, distance)),
      lookup: (distance) => {
        const seen = add(point, mul(ray, distance));
        // the rows of the sheet run down
        const offset = clamp(vec2(dot(seen, right), dot(seen, up).negate()), -FARTHEST, FARTHEST);
        return div(add(cell, 0.5, mul(offset, 0.5 * PICTURE_SHARE)), views);
      },
    };
  });
};

/** Where the ray of the fragment meets the plane of `picture`, as uv of the sheet. @internal */
export const planeLookup = ({height, slope, lookup}: ImpostorPicture): Node<'vec2'> => lookup(div(height, slope).negate());

/**
 * Samples a texture of the sheet at `level`, a node of the fragment stage that has one value for the
 * whole sprite, so that no lookup needs a derivative. @internal
 */
export const sampleSheet = (ctx: SpriteFrameContext, name: string, at: Node<'vec2'>, level: Node<'float'>): Node<'vec4'> =>
  asTextureNode(ctx.sample(name, at)).level(level) as unknown as Node<'vec4'>;
