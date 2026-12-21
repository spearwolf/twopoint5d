import {add, div, dot, length, log2, max, mul, sqrt, sub, vec3} from 'three/tsl';
import type {Node} from 'three/webgpu';
import {defineFeature, FrameOrder} from '../SpriteFeature.js';
import {flat, IMPOSTOR_UNIFORMS, impostorIn, NOTHING, turnedAboutY} from './impostorNodes.js';
import {type ImpostorPicture, impostorPictures, perPicture, planeLookup, rayOfFragment, sampleSheet} from './impostorPictures.js';

// the coverage the shared distance is divided by at least, so that a picture which hardly counts does not
// decide the distance alone
const LEAST_COVERAGE = 0.05;

// The surface is searched at the mip level that leaves a cell 2⁵ = 32 texels wide, or at that of the
// sprite where it is coarser. The ray meets the plane of a picture beside the place where that picture
// shows what the ray hits, the farther the more that stands out of the plane. At a fine level all three
// pictures miss the foot of a thin trunk
const SEARCH_CELL = 5;

// a picture whose surface lies this far over or under the point it is asked for, in radii, counts half
const TOLERANCE = 0.2;

// All three read a texel of the surface texture, `vec4((n.xy · 0.5 + 0.5) · a, depth · a, a)`, and answer
// what it says times its coverage `a`: the sums below weigh by the coverage anyway, and so nothing is
// divided by one that may be 0

const coveredHeight = (texel: Node<'vec4'>): Node<'float'> => sub(mul(texel.b, 2), texel.a);

const coveredDistance = ({height, slope}: ImpostorPicture, texel: Node<'vec4'>): Node<'float'> =>
  div(sub(coveredHeight(texel), mul(texel.a, height)), slope);

const coveredNormal = ({normal, right, up}: ImpostorPicture, texel: Node<'vec4'>): Node<'vec3'> => {
  const across = sub(mul(texel.rg, 2), texel.a);
  // it faces the picture, so its length of 1 gives the third component
  const towards = sqrt(max(sub(mul(texel.a, texel.a), dot(across, across)), 0));
  return add(mul(right, across.x), mul(up, across.y), mul(normal, towards));
};

// How far a picture is to be trusted at the point of the ray at `distance`: 1 where it sees its surface
// there or sees nothing, less the farther its surface lies from the point along its view. It shows another
// part of the object then. Never 0, so that no hole opens where all three cover the point in full and
// none is trusted
const trustIn = ({heightAt}: ImpostorPicture, texel: Node<'vec4'>, distance: Node<'float'>): Node<'float'> => {
  const apart = div(sub(coveredHeight(texel), mul(texel.a, heightAt(distance))), mul(max(texel.a, NOTHING), TOLERANCE));
  return div(1, add(1, mul(apart, apart)));
};

/**
 * Finds where the ray of the fragment meets the object, from the depth the sheet carries: every picture
 * says at which distance along the ray it sees the object, and all three are read at the one distance
 * they come to together. So they agree about what reaches out of their planes — the fronds of a palm,
 * which a blend without depth draws at three places and loses. Answers these lookups as `at`, how far
 * each picture is to be trusted there as `trust`, and the `normal`, for the stages of the color, and the
 * point of the ray at that distance as `surface`, where `LightPatches` reads its patch.
 *
 * Its nodes are for the fragment stage.
 */
export const ImpostorSurface = defineFeature({
  name: 'impostorSurface',
  uniforms: {impostorSheet: IMPOSTOR_UNIFORMS.impostorSheet},
  textures: {impostorSurface: {}},
  frameStage: {
    order: FrameOrder.Surface,
    transform: (frame, ctx) => {
      const impostor = impostorIn(frame, 'ImpostorSurface');
      const sheet = ctx.uniform<'vec4'>('impostorSheet');
      const pictures = impostorPictures(impostor, sheet.x);
      const level = flat(impostor.level);
      const searchLevel = max(level, sub(log2(sheet.y), SEARCH_CELL));

      const found = perPicture((k) => {
        const picture = pictures[k];
        const texel = sampleSheet(ctx, 'impostorSurface', planeLookup(picture), searchLevel);
        return {coverage: mul(picture.weight, texel.a), distance: mul(picture.weight, coveredDistance(picture, texel))};
      });
      const coverage = add(found[0].coverage, found[1].coverage, found[2].coverage);
      const distance = div(add(found[0].distance, found[1].distance, found[2].distance), max(coverage, LEAST_COVERAGE));

      const at = perPicture((k) => pictures[k].lookup(distance));
      const texels = perPicture((k) => sampleSheet(ctx, 'impostorSurface', at[k], level));
      const trust = perPicture((k) => trustIn(pictures[k], texels[k], distance));
      const normals = perPicture((k) => mul(coveredNormal(pictures[k], texels[k]), pictures[k].weight, trust[k]));
      const normal = add(normals[0], normals[1], normals[2]);
      const {point, ray} = rayOfFragment(impostor);

      return {
        ...frame,
        impostor: {
          ...impostor,
          at,
          trust: vec3(...trust),
          normal: turnedAboutY(div(normal, max(length(normal), NOTHING)), flat(impostor.turn)),
          surface: add(point, mul(ray, distance)),
        },
      };
    },
  },
});
