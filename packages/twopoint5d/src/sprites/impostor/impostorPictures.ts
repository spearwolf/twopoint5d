import {add, clamp, cross, div, dot, mul, normalize, sub, varying, vec2} from 'three/tsl';
import type {Node} from 'three/webgpu';
import type {SpriteFrameContext} from '../SpriteFeature.js';
import {asTextureNode} from '../typedNodes.js';
import {flat, type ImpostorFrameNodes, PICTURE_SHARE} from './impostorNodes.js';
import {decodeViewNode, viewRightNode} from './octahedron.js';

// how far from its middle a picture is read, in halves of its width: about half the margin past its edge, so
// that a point outside the picture never reads the neighbour
const FARTHEST = 33 / 32;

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
  /** How much the ray gains in that height per unit of distance; below 0, since it runs away from the eye. */
  readonly slope: Node<'float'>;
  /** Where the sheet shows the point of the ray at `distance` in this picture, as uv. */
  lookup(distance: Node<'float'>): Node<'vec2'>;
}

/** The three pictures of `impostor`, for the fragment stage. @internal */
export const impostorPictures = (impostor: ImpostorFrameNodes, views: Node<'float'>): PerPicture<ImpostorPicture> => {
  const {quad} = impostor;
  const point = varying(add(mul(impostor.right, quad.x), mul(impostor.up, quad.y)));
  const eye = flat(impostor.eye);
  const ray = normalize(sub(mul(point, eye.w), eye.xyz));
  const weights = flat(impostor.weights);

  return perPicture((k) => {
    const cell = flat(impostor.cells[k]);
    const normal = decodeViewNode(sub(mul(div(cell, sub(views, 1)), 2), 1));
    const right = viewRightNode(normal);
    const up = cross(normal, right);
    return {
      weight: [weights.x, weights.y, weights.z][k]!,
      normal,
      right,
      up,
      height: dot(point, normal),
      slope: dot(ray, normal),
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
 * Samples a texture of the sheet at the one mip level of the sprite, so that no lookup needs a
 * derivative. @internal
 */
export const sampleSheet = (ctx: SpriteFrameContext, name: string, at: Node<'vec2'>, {level}: ImpostorFrameNodes): Node<'vec4'> =>
  asTextureNode(ctx.sample(name, at)).level(flat(level)) as unknown as Node<'vec4'>;
